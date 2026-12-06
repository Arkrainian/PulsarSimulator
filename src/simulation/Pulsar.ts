import { computeNeutronStarMetrics, type NeutronStarMetrics } from "./NeutronStar";
import { computeRotationMetrics, type RotationMetrics } from "./RotationModel";
import { computeMagneticFieldMetrics, type MagneticFieldMetrics } from "./MagneticField";
import {
  computePhaseFoldedProfile,
  computePulseMetrics,
  type PhaseFoldedProfile,
  type PulseMetrics,
  type TimeSeriesSample,
} from "./PulseProfile";
import type { BeamProfileParams, WavelengthMode } from "./EmissionModel";

export interface PulsarInputParams {
  massKg: number;
  radiusM: number;
  surfaceTempK: number;
  periodS: number;
  equatorialSurfaceFieldT: number;
  magneticInclinationRad: number;
  observerZetaRad: number;
  observerPhiObsRad: number;
  observerDistanceM: number;
  beam: BeamProfileParams;
  observedPeriodDerivative?: number | null;
}

export interface PulsarDerivedSnapshot {
  star: NeutronStarMetrics;
  rotation: RotationMetrics;
  magnetic: MagneticFieldMetrics;
  profile: PhaseFoldedProfile;
  pulseMetrics: PulseMetrics;
}

const TIME_SERIES_CAPACITY = 4096;
const MAX_SUBSTEPS_PER_FRAME = 512;

/**
 * Deterministic single-shot hash PRNG (mulberry32-style mix) mapping an
 * integer seed to a value in [0, 1). Used so a given rotation index always
 * produces the same stochastic amplitude factor, regardless of frame rate
 * or how step() happens to be chunked.
 */
function seededRandom(seed: number): number {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * Unified, headless simulation orchestrator. Holds the physical input
 * parameters, the live rotational state (sim time, phase), and the derived
 * physics snapshots recomputed whenever parameters change. `step()`
 * advances rotational phase using sub-stepping so the waveform never
 * aliases when dtRealS * timeScale is large relative to the spin period.
 */
export class Pulsar {
  params: PulsarInputParams;

  tSimS = 0;
  phiRad = 0;
  timeScale = 1;
  paused = false;
  stochasticEnabled = false;
  stochasticJitter = 0.25;
  stochasticNullProb = 0.05;
  relativityEnabled = true;
  wavelengthMode: WavelengthMode = "radio";

  star!: NeutronStarMetrics;
  rotation!: RotationMetrics;
  magnetic!: MagneticFieldMetrics;
  profile!: PhaseFoldedProfile;
  pulseMetrics!: PulseMetrics;

  readonly timeSeries: TimeSeriesSample[] = [];

  constructor(params: PulsarInputParams) {
    this.params = params;
    this.recompute();
  }

  /** Recomputes all derived physics snapshots from current params + relativityEnabled. Call after changing params. */
  recompute(): void {
    const { massKg, radiusM, surfaceTempK, periodS, equatorialSurfaceFieldT, magneticInclinationRad } =
      this.params;

    this.star = computeNeutronStarMetrics({ massKg, radiusM, surfaceTempK });
    this.rotation = computeRotationMetrics({ periodS }, this.star);
    this.magnetic = computeMagneticFieldMetrics({
      equatorialSurfaceFieldT,
      radiusM,
      magneticInclinationRad,
      angularVelocityRadS: this.rotation.angularVelocityRadS,
      momentOfInertiaKgM2: this.star.momentOfInertiaGR,
      observedPeriodDerivative: this.params.observedPeriodDerivative,
      periodS,
      lightCylinderRadiusM: this.rotation.lightCylinderRadiusM,
    });
    this.profile = computePhaseFoldedProfile({
      alphaRad: magneticInclinationRad,
      zetaRad: this.params.observerZetaRad,
      phiObsRad: this.params.observerPhiObsRad,
      beam: this.params.beam,
      relativityEnabled: this.relativityEnabled,
      compactness: this.star.compactness,
    });
    this.pulseMetrics = computePulseMetrics(this.profile, periodS);
  }

  /** Reads the phase-folded relative intensity at an arbitrary rotational phase via linear interpolation. */
  intensityAtPhase(phiRad: number): number {
    const n = this.profile.intensities.length;
    const wrapped = ((phiRad % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const binFloat = (wrapped / (2 * Math.PI)) * n;
    const i0 = Math.floor(binFloat) % n;
    const i1 = (i0 + 1) % n;
    const frac = binFloat - Math.floor(binFloat);
    const v0 = this.profile.intensities[i0] ?? 0;
    const v1 = this.profile.intensities[i1] ?? 0;
    return v0 + (v1 - v0) * frac;
  }

  /**
   * Deterministic per-rotation stochastic amplitude factor: a seeded draw
   * keyed only by the integer rotation index, so a given rotation always
   * gets the same factor (and disabling stochasticity yields an exact 1.0
   * for bit-identical periodicity).
   */
  private stochasticFactorForRotation(rotationIndex: number): number {
    if (!this.stochasticEnabled) return 1;
    const nullDraw = seededRandom(rotationIndex * 2 + 1);
    if (nullDraw < this.stochasticNullProb) return 0;
    const jitterDraw = seededRandom(rotationIndex * 2 + 2);
    return Math.max(0, 1 + this.stochasticJitter * (2 * jitterDraw - 1));
  }

  /**
   * Advances the simulation by `dtRealS` wall-clock seconds, applying
   * `timeScale`. Internally sub-steps so that no single integration step
   * advances phase by more than a small fraction of a full rotation,
   * preventing waveform aliasing when dtRealS * timeScale is large
   * relative to the spin period.
   */
  step(dtRealS: number): void {
    if (this.paused) return;

    const dtSim = dtRealS * this.timeScale;
    const omega = this.rotation.angularVelocityRadS;
    const maxSubstepS = this.params.periodS / 48;
    const steps = Math.min(
      MAX_SUBSTEPS_PER_FRAME,
      Math.max(1, Math.ceil(Math.abs(dtSim) / maxSubstepS)),
    );
    const subDt = dtSim / steps;

    for (let i = 0; i < steps; i++) {
      this.phiRad = (((this.phiRad + omega * subDt) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      this.tSimS += subDt;

      const rotationIndex = Math.floor(this.tSimS / this.params.periodS);
      const stochasticFactor = this.stochasticFactorForRotation(rotationIndex);
      const intensity = this.intensityAtPhase(this.phiRad) * stochasticFactor;
      this.timeSeries.push({ tS: this.tSimS, intensity });
      if (this.timeSeries.length > TIME_SERIES_CAPACITY) {
        this.timeSeries.shift();
      }
    }
  }
}

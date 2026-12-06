import { computeMagneticAxis } from "./MagneticField";
import { observerDirectionVector, mapObserverAngleToEmission } from "./ObserverModel";
import { beamIntensity, type BeamProfileParams } from "./EmissionModel";
import { dot } from "../utils/constants";

export interface PulseProfileParams {
  alphaRad: number;
  zetaRad: number;
  phiObsRad?: number;
  beam: BeamProfileParams;
  relativityEnabled: boolean;
  compactness: number;
  binCount?: number;
}

export interface PhaseFoldedProfile {
  /** Rotational phase of each bin, radians in [0, 2*pi). */
  phasesRad: number[];
  /** Normalized relative intensity at each phase bin (sum of both magnetic poles). */
  intensities: number[];
}

/**
 * Computes the exact phase-folded pulse profile I(Phi) over `binCount`
 * rotational phase bins, summing contributions from both magnetic poles
 * (+ and -) so interpulses emerge naturally from geometry rather than
 * being special-cased.
 */
export function computePhaseFoldedProfile(params: PulseProfileParams): PhaseFoldedProfile {
  const binCount = params.binCount ?? 360;
  const phiObsRad = params.phiObsRad ?? 0;
  const observerDirection = observerDirectionVector(params.zetaRad, phiObsRad);

  const phasesRad: number[] = [];
  const intensities: number[] = [];

  for (let i = 0; i < binCount; i++) {
    const phase = (2 * Math.PI * i) / binCount;
    phasesRad.push(phase);

    const axisPlus = computeMagneticAxis(params.alphaRad, phase);
    const axisMinus = { x: -axisPlus.x, y: -axisPlus.y, z: -axisPlus.z };

    const cosPsiPlus = Math.min(1, Math.max(-1, dot(axisPlus, observerDirection)));
    const cosPsiMinus = Math.min(1, Math.max(-1, dot(axisMinus, observerDirection)));

    const psiPlus = Math.acos(cosPsiPlus);
    const psiMinus = Math.acos(cosPsiMinus);

    const emissionPlus = mapObserverAngleToEmission(psiPlus, params.compactness, params.relativityEnabled);
    const emissionMinus = mapObserverAngleToEmission(psiMinus, params.compactness, params.relativityEnabled);

    const iPlus = emissionPlus.visible ? beamIntensity(emissionPlus.thetaEmitRad, params.beam) : 0;
    const iMinus = emissionMinus.visible ? beamIntensity(emissionMinus.thetaEmitRad, params.beam) : 0;

    intensities.push(iPlus + iMinus);
  }

  return { phasesRad, intensities };
}

export interface PulseMetrics {
  w50DegreesPhase: number;
  w50Seconds: number;
  w10DegreesPhase: number;
  w10Seconds: number;
  dutyCycle: number;
  peakAmplitude: number;
  mainPulsePhaseRad: number;
  hasInterpulse: boolean;
  interpulseAmplitude: number;
}

function circularWidthAtFraction(
  intensities: number[],
  peakIdx: number,
  peakVal: number,
  fraction: number,
): number {
  const n = intensities.length;
  const threshold = peakVal * fraction;
  const binDeg = 360 / n;

  const at = (idx: number): number => intensities[((idx % n) + n) % n] ?? 0;

  // Walk right (increasing index) from the peak until intensity drops below threshold.
  let right = peakIdx;
  while (at(right + 1) >= threshold && right - peakIdx < n) right++;
  const rightVal0 = at(right);
  const rightVal1 = at(right + 1);
  const rightFrac =
    rightVal0 === rightVal1 ? 0 : (rightVal0 - threshold) / (rightVal0 - rightVal1);
  const rightEdge = right + Math.min(1, Math.max(0, rightFrac));

  // Walk left (decreasing index) from the peak until intensity drops below threshold.
  let left = peakIdx;
  while (at(left - 1) >= threshold && peakIdx - left < n) left--;
  const leftVal0 = at(left);
  const leftVal1 = at(left - 1);
  const leftFrac = leftVal0 === leftVal1 ? 0 : (leftVal0 - threshold) / (leftVal0 - leftVal1);
  const leftEdge = left - Math.min(1, Math.max(0, leftFrac));

  return (rightEdge - leftEdge) * binDeg;
}

/**
 * Computes standard pulsar profile metrics (W50, W10, duty cycle, main
 * pulse location, interpulse detection) from a phase-folded intensity
 * profile.
 */
export function computePulseMetrics(profile: PhaseFoldedProfile, periodS: number): PulseMetrics {
  const { intensities } = profile;
  const n = intensities.length;

  let peakIdx = 0;
  let peakAmplitude = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = intensities[i] ?? 0;
    if (v > peakAmplitude) {
      peakAmplitude = v;
      peakIdx = i;
    }
  }

  const w50DegreesPhase = circularWidthAtFraction(intensities, peakIdx, peakAmplitude, 0.5);
  const w10DegreesPhase = circularWidthAtFraction(intensities, peakIdx, peakAmplitude, 0.1);

  const w50Seconds = (w50DegreesPhase / 360) * periodS;
  const w10Seconds = (w10DegreesPhase / 360) * periodS;
  const dutyCycle = w50DegreesPhase / 360;

  const mainPulsePhaseRad = profile.phasesRad[peakIdx] ?? 0;

  // Search for a secondary peak at least a quarter-period away from the main pulse.
  const minSeparation = Math.floor(n / 4);
  let interpulseAmplitude = 0;
  for (let i = 0; i < n; i++) {
    let dist = Math.abs(i - peakIdx);
    dist = Math.min(dist, n - dist);
    if (dist >= minSeparation) {
      const v = intensities[i] ?? 0;
      if (v > interpulseAmplitude) interpulseAmplitude = v;
    }
  }
  const hasInterpulse = interpulseAmplitude > 0.05 * peakAmplitude;

  return {
    w50DegreesPhase,
    w50Seconds,
    w10DegreesPhase,
    w10Seconds,
    dutyCycle,
    peakAmplitude,
    mainPulsePhaseRad,
    hasInterpulse,
    interpulseAmplitude,
  };
}

/** Deterministic seeded PRNG (mulberry32) for reproducible stochastic variation. */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return function (): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randNormal(rng: () => number): number {
  // Box-Muller transform.
  const u1 = Math.max(rng(), 1e-12);
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export interface TimeSeriesOptions {
  seed: number;
  /** Std dev of per-pulse jitter, as a fraction of the period. Phenomenological approximation. */
  jitterStdDev?: number;
  /** Probability [0,1] that a given rotation's pulse is "nulled" (phenomenological approximation). */
  nullingProbability?: number;
}

export interface TimeSeriesSample {
  tS: number;
  intensity: number;
}

/**
 * Generates a time-series of pulse intensity samples for a live
 * oscilloscope-style display, evaluating the phase-folded profile at each
 * sample time with optional stochastic pulse-to-pulse jitter and nulling.
 * This stochastic layer is a phenomenological approximation, not a
 * physical pulsar-noise model.
 */
export function generatePulseTimeSeries(
  profile: PhaseFoldedProfile,
  periodS: number,
  durationS: number,
  sampleRateHz: number,
  options: TimeSeriesOptions,
): TimeSeriesSample[] {
  const rng = createSeededRng(options.seed);
  const jitterStdDev = options.jitterStdDev ?? 0;
  const nullingProbability = options.nullingProbability ?? 0;

  const n = profile.intensities.length;
  const dt = 1 / sampleRateHz;
  const sampleCount = Math.floor(durationS / dt);

  const samples: TimeSeriesSample[] = [];
  let currentPulseIndex = -1;
  let pulseJitterS = 0;
  let pulseNulled = false;

  for (let i = 0; i < sampleCount; i++) {
    const tS = i * dt;
    const pulseIndex = Math.floor(tS / periodS);

    if (pulseIndex !== currentPulseIndex) {
      currentPulseIndex = pulseIndex;
      pulseJitterS = jitterStdDev > 0 ? randNormal(rng) * jitterStdDev * periodS : 0;
      pulseNulled = nullingProbability > 0 && rng() < nullingProbability;
    }

    const effectiveT = tS - pulseJitterS;
    const phase = ((effectiveT % periodS) / periodS) * 2 * Math.PI;
    const binIdx = Math.floor((((phase % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI)) * n) % n;

    const intensity = pulseNulled ? 0 : profile.intensities[binIdx] ?? 0;
    samples.push({ tS, intensity });
  }

  return samples;
}

# Phase 4 Post-Fix Verification Review — Project PULSAR Physics Core

Verify that ALL critical and major findings from our prior Phase 4 audit were properly fixed in these updated files, and confirm no regressions or remaining critical physics bugs exist:
1. Haensel et al. (2009) Keplerian frequency in RotationModel.ts
2. Morsink et al. (2007) oblateness estimate in RotationModel.ts
3. Schwarzschild flyby initial derivative & surface geodesic asymptotic u->0 interpolation + maxSteps capture fallback in Relativity.ts
4. Polar cap radius R*sin(theta_pc) in MagneticField.ts
5. Substepping and deterministic stochastic variation in Pulsar.ts

## FILE: src/simulation/RotationModel.ts
\\	s
import { C, G, M_SUN } from "../utils/constants";
import type { NeutronStarMetrics, ValidationMessage } from "./NeutronStar";

export interface RotationParams {
  periodS: number;
}

export interface RotationMetrics {
  periodS: number;
  frequencyHz: number;
  angularVelocityRadS: number;

  equatorialVelocityMS: number;
  equatorialBeta: number;
  equatorialLorentzGamma: number;

  lightCylinderRadiusM: number;
  lightCylinderInStellarRadii: number;

  keplerianFreqNewtonianHz: number;
  keplerianFreqHaenselHz: number;

  rotationalKineticEnergyJ: number;

  dimensionlessKerrSpin: number;
  oblatenessEstimate: number;
}

/**
 * Computes rotational dynamics for a neutron star given its spin period and
 * previously-derived structural metrics. The Kerr spin parameter and
 * oblateness estimate are explicitly Schwarzschild-approximation
 * disclosures: this model does not solve the Kerr metric, it only reports
 * dimensionless indicators of how large rotational corrections would be.
 */
export function computeRotationMetrics(
  params: RotationParams,
  star: NeutronStarMetrics,
): RotationMetrics {
  const { periodS: P } = params;
  const { massKg: M, radiusM: R, momentOfInertiaGR: I } = star;

  const frequencyHz = 1 / P;
  const angularVelocityRadS = (2 * Math.PI) / P;

  const equatorialVelocityMS = angularVelocityRadS * R;
  const equatorialBeta = equatorialVelocityMS / C;
  const equatorialLorentzGamma =
    equatorialBeta < 1 ? 1 / Math.sqrt(1 - equatorialBeta ** 2) : Infinity;

  const lightCylinderRadiusM = C / angularVelocityRadS;
  const lightCylinderInStellarRadii = lightCylinderRadiusM / R;

  const keplerianFreqNewtonianHz = (1 / (2 * Math.PI)) * Math.sqrt((G * M) / R ** 3);

  const massSun = M / M_SUN;
  const radiusKm = R / 1000;
  const keplerianFreqHaenselHz = 1080 * Math.sqrt(massSun) * (10 / radiusKm) ** 1.5;

  const rotationalKineticEnergyJ = 0.5 * I * angularVelocityRadS ** 2;

  const dimensionlessKerrSpin = (C * I * angularVelocityRadS) / (G * M ** 2);
  // Morsink et al. (2007) order-of-magnitude oblateness estimate, including
  // the compactness factor (R/r_s) via the GM in the denominator.
  const oblatenessEstimate = (0.65 * (angularVelocityRadS ** 2 * R ** 3)) / (G * M);

  return {
    periodS: P,
    frequencyHz,
    angularVelocityRadS,
    equatorialVelocityMS,
    equatorialBeta,
    equatorialLorentzGamma,
    lightCylinderRadiusM,
    lightCylinderInStellarRadii,
    keplerianFreqNewtonianHz,
    keplerianFreqHaenselHz,
    rotationalKineticEnergyJ,
    dimensionlessKerrSpin,
    oblatenessEstimate,
  };
}

/**
 * Validates rotational parameters: equatorial velocity must stay below c,
 * spin frequency must stay below the Haensel et al. (2009) mass-shedding
 * (Keplerian break-up) limit, and high-beta configurations warrant a
 * relativistic-correction warning.
 */
export function validateRotation(rotation: RotationMetrics): ValidationMessage[] {
  const messages: ValidationMessage[] = [];

  if (rotation.equatorialBeta >= 1) {
    messages.push({
      severity: "error",
      code: "SUPERLUMINAL_EQUATOR",
      message: `Equatorial velocity (${(rotation.equatorialBeta * 100).toFixed(2)}% c) is at or exceeds the speed of light; this configuration is unphysical.`,
    });
  } else if (rotation.equatorialBeta > 0.1) {
    messages.push({
      severity: "warning",
      code: "HIGH_BETA_RELATIVISTIC",
      message: `Equatorial velocity is ${(rotation.equatorialBeta * 100).toFixed(2)}% c; relativistic corrections (oblateness, frame-dragging) become significant.`,
    });
  }

  if (rotation.frequencyHz >= rotation.keplerianFreqHaenselHz) {
    messages.push({
      severity: "error",
      code: "EXCEEDS_KEPLERIAN_BREAKUP",
      message: `Spin frequency (${rotation.frequencyHz.toFixed(2)} Hz) exceeds the Haensel et al. (2009) mass-shedding limit (${rotation.keplerianFreqHaenselHz.toFixed(2)} Hz): the star would shed mass at its equator.`,
    });
  }

  return messages;
}

\\n
## FILE: src/simulation/Relativity.ts
\\	s
/**
 * Schwarzschild (non-rotating) spacetime baseline for gravitational light
 * bending around a neutron star. This module is an explicit approximation:
 * it ignores frame-dragging and quadrupole effects from stellar rotation
 * (see RotationModel.dimensionlessKerrSpin / oblatenessEstimate for
 * quantitative disclosure of how large those omitted corrections are).
 */

export interface Point2D {
  x: number;
  y: number;
}

/** Critical impact parameter for photon capture: b_crit = (3*sqrt(3)/2) * r_s. */
export function criticalImpactParameterM(rSchwarzschildM: number): number {
  return ((3 * Math.sqrt(3)) / 2) * rSchwarzschildM;
}

/** Impact parameter of a photon emitted from the stellar surface at local angle thetaEmit. */
export function surfaceImpactParameterM(
  radiusM: number,
  rSchwarzschildM: number,
  thetaEmitRad: number,
): number {
  return (radiusM / Math.sqrt(1 - rSchwarzschildM / radiusM)) * Math.sin(thetaEmitRad);
}

export interface BeloborodovResult {
  cosThetaEmit: number;
  visible: boolean;
}

/**
 * Beloborodov (2002, ApJ 566, L85) approximate light-bending relation,
 * mapping the observer's viewing angle psi (measured from the star's
 * center) to the local photon emission angle theta_emit at the surface:
 * 1 - cos(theta_emit) = (1 - cos(psi)) * (1 - C), where C is the stellar
 * compactness r_s/R.
 */
export function beloborodovEmissionCos(cosPsi: number, compactness: number): BeloborodovResult {
  const cosThetaEmit = 1 - (1 - cosPsi) * (1 - compactness);
  return { cosThetaEmit, visible: cosThetaEmit >= 0 };
}

/**
 * Maximum observer angle psi (from the star's center) at which any part of
 * the surface is still visible due to light bending. For C >= 0.5, light
 * bending is strong enough that more than half the star is visible and
 * the formula saturates at pi (the entire surface is visible).
 */
export function beloborodovMaxVisibleAngleRad(compactness: number): number {
  if (compactness >= 0.5) return Math.PI;
  return Math.acos(-compactness / (1 - compactness));
}

/** Flamm's paraboloid embedding height z(r) for the Schwarzschild spatial slice. */
export function flammParaboloidZ(r: number, rSchwarzschildM: number): number {
  if (r < rSchwarzschildM) return NaN;
  return 2 * Math.sqrt(rSchwarzschildM * (r - rSchwarzschildM));
}

type GeodesicState = [u: number, du: number];

function geodesicDerivative(state: GeodesicState, Mg: number): GeodesicState {
  const [u, du] = state;
  return [du, -u + 3 * Mg * u * u];
}

function rk4Step(state: GeodesicState, dphi: number, Mg: number): GeodesicState {
  const k1 = geodesicDerivative(state, Mg);
  const s2: GeodesicState = [state[0] + (dphi / 2) * k1[0], state[1] + (dphi / 2) * k1[1]];
  const k2 = geodesicDerivative(s2, Mg);
  const s3: GeodesicState = [state[0] + (dphi / 2) * k2[0], state[1] + (dphi / 2) * k2[1]];
  const k3 = geodesicDerivative(s3, Mg);
  const s4: GeodesicState = [state[0] + dphi * k3[0], state[1] + dphi * k3[1]];
  const k4 = geodesicDerivative(s4, Mg);
  return [
    state[0] + (dphi / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
    state[1] + (dphi / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
  ];
}

export interface SurfaceGeodesicResult {
  points: Point2D[];
  psiInfRad: number;
  deflectionAngleRad: number;
  escaped: boolean;
}

/**
 * RK4 integration of the Schwarzschild null-geodesic equation for a photon
 * emitted from the stellar surface (r=R, local angle thetaEmitRad from the
 * outward radial normal). Uses u=1/r and the equation
 * d^2u/dphi^2 + u = 3*M_g*u^2 with M_g = r_s/2.
 */
export function integrateSchwarzschildNullGeodesicSurface(
  radiusM: number,
  rSchwarzschildM: number,
  thetaEmitRad: number,
  maxR: number,
  stepPhi: number,
): SurfaceGeodesicResult {
  // Radial ray: no deflection, handled analytically to avoid tan(0) division.
  if (thetaEmitRad < 1e-4) {
    return {
      points: [
        { x: radiusM, y: 0 },
        { x: maxR, y: 0 },
      ],
      psiInfRad: 0,
      deflectionAngleRad: 0,
      escaped: true,
    };
  }

  const Mg = rSchwarzschildM / 2;
  const u0 = 1 / radiusM;
  const nearTangent = Math.abs(thetaEmitRad - Math.PI / 2) < 1e-6;
  const du0 = nearTangent
    ? 0
    : -Math.sqrt(1 - rSchwarzschildM / radiusM) / (radiusM * Math.tan(thetaEmitRad));

  let state: GeodesicState = [u0, du0];
  let phi = 0;
  const uEscape = 1 / maxR;
  const uCapture = 1 / rSchwarzschildM;
  const maxSteps = 2_000_000;

  const points: Point2D[] = [{ x: radiusM, y: 0 }];

  let escaped = false;
  let psiInfRad = phi;
  let resolved = false;
  for (let i = 0; i < maxSteps; i++) {
    const uPrev = state[0];
    const phiPrev = phi;
    state = rk4Step(state, stepPhi, Mg);
    phi += stepPhi;
    const [u] = state;

    if (u >= uCapture) {
      escaped = false;
      psiInfRad = phi;
      resolved = true;
      break;
    }

    // Exact asymptotic infinity is u -> 0, not a finite-distance escape
    // radius; interpolate to the precise crossing to avoid truncation bias.
    if (!Number.isFinite(u) || u <= 0) {
      const frac = Number.isFinite(u) ? uPrev / (uPrev - u) : 1;
      psiInfRad = phiPrev + frac * (phi - phiPrev);
      escaped = true;
      resolved = true;
      break;
    }

    // Only record points within the visual display radius; integration
    // continues past maxR until the true u -> 0 asymptote is reached.
    if (u >= uEscape) {
      const r = 1 / u;
      points.push({ x: r * Math.cos(phi), y: r * Math.sin(phi) });
    }

    psiInfRad = phi;
  }

  // If maxSteps was exhausted without ever reaching a clean escape (u <= 0)
  // or capture (u >= uCapture), the orbit is winding indefinitely near the
  // photon sphere: treat it as captured rather than silently mislabeling an
  // indeterminate orbit as a clean escape with a truncated psiInfRad.
  if (!resolved) {
    escaped = false;
  }

  return {
    points,
    psiInfRad,
    deflectionAngleRad: psiInfRad - thetaEmitRad,
    escaped,
  };
}

export interface FlybyRayResult {
  points: Point2D[];
  deflectionAngleRad: number;
  escaped: boolean;
}

/**
 * RK4 integration of an incoming photon from far away (impact parameter
 * b > b_crit), returning the total gravitational deflection angle for
 * comparison against the Einstein weak-field formula 4GM/(b*c^2) = 2*r_s/b.
 */
export function integrateSchwarzschildFlybyRay(
  b: number,
  rSchwarzschildM: number,
  startR: number,
  maxSteps: number,
  stepPhi: number,
): FlybyRayResult {
  const Mg = rSchwarzschildM / 2;

  const u0 = 1 / startR;
  const phi0 = Math.asin(Math.min(1, b / startR));
  // Exact Schwarzschild first integral (1/b)^2 = (du/dphi)^2 + u^2(1 - r_s*u)
  // for the initial derivative, rather than the flat-space approximation.
  // On the incoming leg r is decreasing so u is increasing: du/dphi > 0.
  const du0 = Math.sqrt(Math.max(0, 1 / (b * b) - u0 * u0 * (1 - rSchwarzschildM * u0)));
  let state: GeodesicState = [u0, du0];
  let phi = phi0;

  const points: Point2D[] = [];
  const pushPoint = () => {
    const r = 1 / state[0];
    points.push({ x: r * Math.cos(phi), y: r * Math.sin(phi) });
  };
  pushPoint();

  let passedPeriapsis = false;
  let escaped = false;
  // Exact (interpolated) phi at which u returns to u0 after periapsis, used for the
  // deflection angle so the result is not biased by the discrete RK4 step size at exit.
  let exactExitPhi = phi;

  for (let i = 0; i < maxSteps; i++) {
    const uPrev = state[0];
    const phiPrev = phi;
    state = rk4Step(state, stepPhi, Mg);
    phi += stepPhi;
    const [u, du] = state;

    if (!Number.isFinite(u) || u <= 0) {
      escaped = true;
      exactExitPhi = phi;
      break;
    }
    if (u >= 1 / rSchwarzschildM) {
      escaped = false;
      exactExitPhi = phi;
      break;
    }

    pushPoint();

    if (!passedPeriapsis && du < 0) {
      passedPeriapsis = true;
    }
    if (passedPeriapsis && u <= u0) {
      // Linear interpolation between (uPrev, phiPrev) and (u, phi) for the exact
      // crossing point u = u0, avoiding O(stepPhi) bias from discrete step overshoot.
      const frac = (uPrev - u0) / (uPrev - u);
      exactExitPhi = phiPrev + frac * (phi - phiPrev);
      escaped = true;
      break;
    }
  }

  const deflectionAngleRad = exactExitPhi + phi0 - Math.PI;

  return { points, deflectionAngleRad, escaped };
}

export interface LensingRay {
  thetaEmitRad: number;
  result: SurfaceGeodesicResult;
}

/**
 * Generates a fan of bent photon trajectories from the stellar surface for
 * 3D rendering of gravitational lensing, spanning emission angles from a
 * radial ray out to the Beloborodov maximum visible angle.
 */
export function computeGravitationalLensingRays(
  radiusM: number,
  rSchwarzschildM: number,
  rayCount: number,
): LensingRay[] {
  const maxR = 30 * rSchwarzschildM;
  const stepPhi = 0.001;
  const maxTheta = Math.PI / 2 - 1e-3;

  const rays: LensingRay[] = [];
  for (let i = 0; i < rayCount; i++) {
    const thetaEmitRad = (maxTheta * i) / Math.max(1, rayCount - 1);
    const result = integrateSchwarzschildNullGeodesicSurface(
      radiusM,
      rSchwarzschildM,
      thetaEmitRad,
      maxR,
      stepPhi,
    );
    rays.push({ thetaEmitRad, result });
  }
  return rays;
}

\\n
## FILE: src/simulation/MagneticField.ts
\\	s
import { C, MU_0, type Vec3, dot, norm, normalize, scale, sub } from "../utils/constants";

export interface MagneticFieldParams {
  equatorialSurfaceFieldT: number;
  radiusM: number;
  magneticInclinationRad: number;
  angularVelocityRadS: number;
  momentOfInertiaKgM2: number;
  /** Observed period derivative dP/dt (dimensionless), if measured. */
  observedPeriodDerivative?: number | null;
  periodS: number;
  lightCylinderRadiusM: number;
}

export interface MagneticFieldMetrics {
  equatorialSurfaceFieldT: number;
  polarSurfaceFieldT: number;
  dipoleMomentAm2: number;
  polarCapHalfAngleRad: number;
  polarCapRadiusM: number;
  vacuumSpinDownLuminosityW: number;
  forceFreeSpinDownLuminosityW: number;
  dipolePeriodDerivative: number;
  characteristicAgeSeconds: number;
}

export function computeMagneticAxis(alphaRad: number, phaseRad: number): Vec3 {
  return {
    x: Math.sin(alphaRad) * Math.cos(phaseRad),
    y: Math.sin(alphaRad) * Math.sin(phaseRad),
    z: Math.cos(alphaRad),
  };
}

/**
 * Evaluates the magnetic field of an ideal point dipole at `positionM`
 * (relative to the star's center), given the dipole moment vector
 * `dipoleMomentVec` (A*m^2). Returns B in Tesla.
 */
export function evaluateDipoleField(positionM: Vec3, dipoleMomentVec: Vec3): Vec3 {
  const r = norm(positionM);
  if (r === 0) return { x: 0, y: 0, z: 0 };
  const rHat = normalize(positionM);
  const mDotR = dot(dipoleMomentVec, rHat);
  const term = sub(scale(rHat, 3 * mDotR), dipoleMomentVec);
  return scale(term, MU_0 / (4 * Math.PI * r ** 3));
}

/**
 * Computes the full set of derived magnetic-field and spin-down quantities.
 * B_eq follows the ATNF `BSURF` convention (equatorial surface field);
 * B_polar = 2 B_eq for an ideal centered dipole.
 */
export function computeMagneticFieldMetrics(params: MagneticFieldParams): MagneticFieldMetrics {
  const {
    equatorialSurfaceFieldT: Beq,
    radiusM: R,
    magneticInclinationRad: alpha,
    angularVelocityRadS: omega,
    momentOfInertiaKgM2: I,
    observedPeriodDerivative,
    periodS: P,
    lightCylinderRadiusM: R_LC,
  } = params;

  const polarSurfaceFieldT = 2 * Beq;
  const dipoleMomentAm2 = ((4 * Math.PI) / MU_0) * Beq * R ** 3;

  const polarCapHalfAngleRad = Math.asin(Math.sqrt(Math.min(1, R / R_LC)));
  // Exact cylindrical polar-cap radius R*sin(theta_pc) = R*sqrt(R/R_LC),
  // not the small-angle approximation R*theta_pc.
  const polarCapRadiusM = R * Math.sin(polarCapHalfAngleRad);

  const vacuumSpinDownLuminosityW =
    ((8 * Math.PI) / (3 * MU_0 * C ** 3)) * Beq ** 2 * R ** 6 * omega ** 4 * Math.sin(alpha) ** 2;

  const forceFreeSpinDownLuminosityW =
    ((4 * Math.PI) / (MU_0 * C ** 3)) * Beq ** 2 * R ** 6 * omega ** 4 * (1 + Math.sin(alpha) ** 2);

  const dipolePeriodDerivative = (P ** 3 * vacuumSpinDownLuminosityW) / (4 * Math.PI ** 2 * I);

  const Pdot = observedPeriodDerivative ?? dipolePeriodDerivative;
  const characteristicAgeSeconds = P / (2 * Pdot);

  return {
    equatorialSurfaceFieldT: Beq,
    polarSurfaceFieldT,
    dipoleMomentAm2,
    polarCapHalfAngleRad,
    polarCapRadiusM,
    vacuumSpinDownLuminosityW,
    forceFreeSpinDownLuminosityW,
    dipolePeriodDerivative,
    characteristicAgeSeconds,
  };
}

export type DipoleFieldLineClass = "closed" | "open";

export interface DipoleFieldLine {
  points: Vec3[];
  rMaxM: number;
  classification: DipoleFieldLineClass;
  azimuthRad: number;
}

/**
 * Generates a family of 3D dipole field-line curves in the magnetic-pole
 * frame (+Z = magnetic axis), following r = r_max * sin^2(theta_m). Lines
 * with r_max <= light-cylinder radius are closed; others are classified
 * 'open' and clipped to a display radius (here, the light cylinder radius)
 * since real open field lines extend to infinity along the magnetic axis.
 */
export function generateDipoleFieldLines(
  radiusM: number,
  lightCylinderM: number,
  shells: number,
  azimuthCount: number,
  pointsPerLine = 64,
): DipoleFieldLine[] {
  const lines: DipoleFieldLine[] = [];
  const displayRadius = lightCylinderM;

  for (let s = 1; s <= shells; s++) {
    const rMax = radiusM * (1 + (s / shells) * 4);
    const classification: DipoleFieldLineClass = rMax <= lightCylinderM ? "closed" : "open";

    for (let a = 0; a < azimuthCount; a++) {
      const azimuthRad = (2 * Math.PI * a) / azimuthCount;
      const points: Vec3[] = [];

      for (let i = 0; i <= pointsPerLine; i++) {
        const theta = (Math.PI * i) / pointsPerLine;
        const r = rMax * Math.sin(theta) ** 2;
        if (r < radiusM || r > displayRadius) continue;

        const sinTheta = Math.sin(theta);
        const cosTheta = Math.cos(theta);
        points.push({
          x: r * sinTheta * Math.cos(azimuthRad),
          y: r * sinTheta * Math.sin(azimuthRad),
          z: r * cosTheta,
        });
      }

      if (points.length >= 2) {
        lines.push({ points, rMaxM: rMax, classification, azimuthRad });
      }
    }
  }

  return lines;
}

\\n
## FILE: src/simulation/Pulsar.ts
\\	s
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

\\n
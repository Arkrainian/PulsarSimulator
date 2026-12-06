# Phase 4 Independent Code Audit — Project PULSAR Core Physics Engine

Audit the actual TypeScript implementation of Project PULSAR headless SI physics modules below.
Focus on:
1. Mathematical & physical accuracy (SI units, sign conventions, edge cases, limiting cases).
2. Numerical stability and accuracy of the RK4 Schwarzschild geodesic integrators (surface-emitted & flyby rays, initial conditions, termination criteria, asymptotic angle accuracy).
3. Consistency between Beloborodov (2002) light-bending, observer pulse profiles, and stochastic time-series stepping in Pulsar.ts.
4. Dipole field line generation (open vs closed field lines across slow pulsars P~1.3s and fast MSPs P~1.4ms).
5. Any subtle bugs, NaN risks, or missing physical validity checks.

Return structured findings (Issue, Explanation, Severity, Equations/References, Recommended Correction, Verification Procedure).

## FILE: src/utils/constants.ts
\\	s
/**
 * CODATA 2018/2022 & IAU 2015 SI physical constants used throughout the
 * physics engine. All values are exact to the precision shown by the
 * respective standard (G, h, k_B, sigma_SB are CODATA 2018; c, mu_0 are
 * exact by SI definition since the 2019 redefinition).
 */

/** Newtonian gravitational constant, m^3 kg^-1 s^-2 (CODATA 2018) */
export const G = 6.6743e-11;

/** Speed of light in vacuum, m/s (exact, SI definition) */
export const C = 299792458;

/** Vacuum magnetic permeability, N/A^2 (exact pre-2019 value, still standard reference) */
export const MU_0 = 4 * Math.PI * 1e-7;

/** Planck constant, J*s (exact, SI definition) */
export const H_PLANCK = 6.62607015e-34;

/** Boltzmann constant, J/K (exact, SI definition) */
export const K_BOLTZMANN = 1.380649e-23;

/** Stefan-Boltzmann constant, W m^-2 K^-4 (CODATA 2018) */
export const SIGMA_SB = 5.670374419e-8;

/** Wien's displacement law constant b, m*K (CODATA 2018) */
export const WIEN_B = 2.897771955e-3;

/** Solar mass, kg (IAU 2015 nominal value) */
export const M_SUN = 1.98847e30;

/** Nuclear saturation density, kg/m^3 */
export const RHO_NUCLEAR = 2.8e17;

/** Parsec, m (IAU exact definition) */
export const PARSEC = 3.085677581491367e16;

/** Julian light year, m */
export const LIGHT_YEAR = 9.4607304725808e15;

/** Tesla to Gauss conversion factor */
export const TESLA_TO_GAUSS = 1e4;

/** Degrees to radians conversion factor */
export const DEG_TO_RAD = Math.PI / 180;

/** Radians to degrees conversion factor */
export const RAD_TO_DEG = 180 / Math.PI;

/** Plain 3-component vector in SI physics coordinates (right-handed, +Z = spin axis by convention). */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function vec3(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function norm(a: Vec3): number {
  return Math.sqrt(dot(a, a));
}

export function normalize(a: Vec3): Vec3 {
  const n = norm(a);
  if (n === 0) return { x: 0, y: 0, z: 0 };
  return scale(a, 1 / n);
}

/**
 * Maps physics SI coordinates (right-handed, +Z = spin/rotation axis) to the
 * Three.js scene coordinate convention (right-handed, +Y = "up"). This
 * mapping (x, z, -y) has determinant +1, so it preserves handedness and
 * does not mirror the scene.
 */
export function physicsToThreeJS(v: Vec3): [number, number, number] {
  return [v.x, v.z, -v.y || 0];
}

\\n
## FILE: src/simulation/NeutronStar.ts
\\	s
import { C, G, M_SUN, RHO_NUCLEAR, SIGMA_SB, WIEN_B } from "../utils/constants";

export interface NeutronStarParams {
  massKg: number;
  radiusM: number;
  surfaceTempK: number;
}

export type ValidationSeverity = "error" | "warning" | "info";

export interface ValidationMessage {
  severity: ValidationSeverity;
  code: string;
  message: string;
}

export interface NeutronStarMetrics {
  massKg: number;
  radiusM: number;
  surfaceTempK: number;

  volumeM3: number;
  meanDensityKgM3: number;
  nuclearDensityRatio: number;

  schwarzschildRadiusM: number;
  compactness: number;
  dimensionlessGMoverRc2: number;
  buchdahlLimitM: number;
  photonSphereM: number;

  surfaceGravityNewtonian: number;
  surfaceGravityGR: number;
  escapeVelocityMS: number;
  escapeBeta: number;

  gravitationalRedshiftOnePlusZ: number;
  gravitationalRedshiftZ: number;

  momentOfInertiaRigid: number;
  momentOfInertiaGR: number;

  thermalLuminosityLocalW: number;
  surfaceTempInfinityK: number;
  thermalLuminosityInfinityW: number;

  wienPeakLocalM: number;
  wienPeakInfinityM: number;
  thermalBandLabel: string;
}

function wienBandLabel(peakM: number): string {
  // peak wavelength bands, approximate boundaries for labeling purposes only
  if (peakM < 1e-11) return "gamma-ray";
  if (peakM < 1e-8) return "x-ray";
  if (peakM < 4e-7) return "ultraviolet";
  if (peakM < 7e-7) return "visible";
  if (peakM < 1e-3) return "infrared";
  return "radio/microwave";
}

/**
 * Computes the full set of derived structural, gravitational, and thermal
 * metrics for a neutron star from its mass, radius, and surface temperature.
 * All calculations are in SI units. GR corrections use the Schwarzschild
 * (non-rotating) approximation unless otherwise noted.
 */
export function computeNeutronStarMetrics(params: NeutronStarParams): NeutronStarMetrics {
  const { massKg: M, radiusM: R, surfaceTempK: T } = params;

  const volumeM3 = (4 / 3) * Math.PI * R ** 3;
  const meanDensityKgM3 = M / volumeM3;
  const nuclearDensityRatio = meanDensityKgM3 / RHO_NUCLEAR;

  const schwarzschildRadiusM = (2 * G * M) / C ** 2;
  const compactness = schwarzschildRadiusM / R;
  const dimensionlessGMoverRc2 = compactness / 2;
  const buchdahlLimitM = (9 / 8) * schwarzschildRadiusM;
  const photonSphereM = 1.5 * schwarzschildRadiusM;

  const surfaceGravityNewtonian = (G * M) / R ** 2;
  const surfaceGravityGR = surfaceGravityNewtonian / Math.sqrt(Math.max(0, 1 - compactness));

  const escapeVelocityMS = Math.sqrt((2 * G * M) / R);
  const escapeBeta = escapeVelocityMS / C;

  const gravitationalRedshiftOnePlusZ = 1 / Math.sqrt(Math.max(0, 1 - compactness));
  const gravitationalRedshiftZ = gravitationalRedshiftOnePlusZ - 1;

  const momentOfInertiaRigid = 0.4 * M * R ** 2;
  const beta = dimensionlessGMoverRc2;
  const momentOfInertiaGR = 0.237 * M * R ** 2 * (1 + 2.84 * beta + 18.9 * beta ** 4);

  const thermalLuminosityLocalW = 4 * Math.PI * R ** 2 * SIGMA_SB * T ** 4;
  const surfaceTempInfinityK = T * Math.sqrt(Math.max(0, 1 - compactness));
  const thermalLuminosityInfinityW = thermalLuminosityLocalW * (1 - compactness);

  const wienPeakLocalM = WIEN_B / T;
  const wienPeakInfinityM = wienPeakLocalM * gravitationalRedshiftOnePlusZ;
  const thermalBandLabel = wienBandLabel(wienPeakInfinityM);

  return {
    massKg: M,
    radiusM: R,
    surfaceTempK: T,
    volumeM3,
    meanDensityKgM3,
    nuclearDensityRatio,
    schwarzschildRadiusM,
    compactness,
    dimensionlessGMoverRc2,
    buchdahlLimitM,
    photonSphereM,
    surfaceGravityNewtonian,
    surfaceGravityGR,
    escapeVelocityMS,
    escapeBeta,
    gravitationalRedshiftOnePlusZ,
    gravitationalRedshiftZ,
    momentOfInertiaRigid,
    momentOfInertiaGR,
    thermalLuminosityLocalW,
    surfaceTempInfinityK,
    thermalLuminosityInfinityW,
    wienPeakLocalM,
    wienPeakInfinityM,
    thermalBandLabel,
  };
}

/** Buchdahl compactness limit, C = r_s/R >= 8/9 is unphysical for any static fluid star. */
export const BUCHDAHL_COMPACTNESS_LIMIT = 8 / 9;

/**
 * Validates a neutron star's structural parameters against known physical
 * limits and typical observed ranges, returning structured warnings/errors
 * rather than throwing, so the UI can surface them without halting the sim.
 */
export function validateNeutronStarStructure(metrics: NeutronStarMetrics): ValidationMessage[] {
  const messages: ValidationMessage[] = [];
  const { compactness, radiusM, schwarzschildRadiusM, photonSphereM, massKg } = metrics;
  const massSun = massKg / M_SUN;

  if (radiusM <= schwarzschildRadiusM) {
    messages.push({
      severity: "error",
      code: "BLACK_HOLE_COLLAPSE",
      message: `Radius (${radiusM.toExponential(3)} m) is at or below the Schwarzschild radius (${schwarzschildRadiusM.toExponential(3)} m): this configuration has collapsed to a black hole, not a neutron star.`,
    });
  } else if (compactness >= BUCHDAHL_COMPACTNESS_LIMIT) {
    messages.push({
      severity: "error",
      code: "BUCHDAHL_VIOLATION",
      message: `Compactness C=${compactness.toFixed(4)} violates the Buchdahl limit (C < 8/9 ≈ 0.8889) for any static, physical fluid star.`,
    });
  } else if (radiusM < photonSphereM) {
    messages.push({
      severity: "warning",
      code: "ULTRA_COMPACT_PHOTON_SPHERE",
      message: `Radius is inside the photon sphere (1.5 r_s = ${photonSphereM.toExponential(3)} m): this is an ultra-compact star with trapped light orbits.`,
    });
  }

  if (massSun < 1.1 || massSun > 2.2) {
    messages.push({
      severity: "warning",
      code: "MASS_OUT_OF_TYPICAL_RANGE",
      message: `Mass (${massSun.toFixed(3)} M_sun) is outside the typical observed neutron star range of 1.1-2.2 M_sun.`,
    });
  }

  return messages;
}

\\n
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
  const keplerianFreqHaenselHz = 1080 * Math.sqrt(massSun) * (10000 / radiusKm) ** 1.5;

  const rotationalKineticEnergyJ = 0.5 * I * angularVelocityRadS ** 2;

  const dimensionlessKerrSpin = (C * I * angularVelocityRadS) / (G * M ** 2);
  const oblatenessEstimate = equatorialBeta ** 2;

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
  const polarCapRadiusM = R * polarCapHalfAngleRad;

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
  for (let i = 0; i < maxSteps; i++) {
    state = rk4Step(state, stepPhi, Mg);
    phi += stepPhi;
    const [u] = state;

    if (!Number.isFinite(u) || u <= uEscape) {
      escaped = true;
      break;
    }
    if (u >= uCapture) {
      escaped = false;
      break;
    }

    const r = 1 / u;
    points.push({ x: r * Math.cos(phi), y: r * Math.sin(phi) });

    // Photon sphere capture guard: if it circles indefinitely without
    // escaping or plunging, bail out as captured rather than looping forever.
    if (phi > 100 * Math.PI) {
      escaped = false;
      break;
    }
  }

  return {
    points,
    psiInfRad: phi,
    deflectionAngleRad: phi - thetaEmitRad,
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
  let state: GeodesicState = [Math.sin(phi0) / b, Math.cos(phi0) / b];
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
## FILE: src/simulation/EmissionModel.ts
\\	s
export type WavelengthMode = "radio" | "xray" | "thermal" | "composite";
export type BeamProfileType = "gaussian" | "core-cone";

export interface BeamProfileParams {
  type: BeamProfileType;
  /** Half-width at half-maximum (HWHM) of the beam, in radians. */
  hwhmRad: number;
  /** Fraction of total intensity attributed to the core component (core-cone only). Default 0.6. */
  coreWeight?: number;
  /** Width of the conal ring relative to the core sigma (core-cone only). Default 0.3. */
  coneWidthFactor?: number;
}

function gaussianIntensity(psiRad: number, sigmaRad: number): number {
  return Math.exp(-(psiRad * psiRad) / (2 * sigmaRad * sigmaRad));
}

/**
 * Converts a Gaussian beam's HWHM (half-width at half-maximum) to the
 * standard deviation sigma, following I(psi) = exp(-psi^2 / (2 sigma^2)):
 * at psi = HWHM, I = 0.5, giving sigma = HWHM / sqrt(2 ln 2).
 */
export function hwhmToSigma(hwhmRad: number): number {
  return hwhmRad / Math.sqrt(2 * Math.LN2);
}

/**
 * Evaluates the normalized (peak = 1) beam intensity at angular offset
 * `psiRad` from the beam center. The 'gaussian' type is a single Gaussian
 * with the strict HWHM convention above. The 'core-cone' type blends a
 * core Gaussian with a conal ring at rho_cone = 0.85 * HWHM to model
 * double-peaked (interpulse-like) radio profiles.
 */
export function beamIntensity(psiRad: number, params: BeamProfileParams): number {
  const sigma = hwhmToSigma(params.hwhmRad);

  if (params.type === "gaussian") {
    return gaussianIntensity(psiRad, sigma);
  }

  const coreWeight = params.coreWeight ?? 0.6;
  const coneRho = 0.85 * params.hwhmRad;
  const coneSigma = sigma * (params.coneWidthFactor ?? 0.3);

  const core = gaussianIntensity(psiRad, sigma);
  const cone = gaussianIntensity(Math.abs(psiRad) - coneRho, coneSigma);

  return coreWeight * core + (1 - coreWeight) * cone;
}

\\n
## FILE: src/simulation/ObserverModel.ts
\\	s
import { type Vec3, dot } from "../utils/constants";
import { beloborodovEmissionCos } from "./Relativity";

export interface ObserverParams {
  /** Observer inclination from the spin axis, radians. */
  zetaRad: number;
  /** Observer azimuthal phase, radians. */
  phiObsRad: number;
  distanceM: number;
}

export interface ObserverGeometry {
  observerDirection: Vec3;
  cosPsiPlus: number;
  cosPsiMinus: number;
  psiPlusRad: number;
  psiMinusRad: number;
  /** beta = zeta - alpha, the rotating-vector-model impact angle for the main pulse. */
  impactParameterRad: number;
  /** beta_inter = pi - zeta - alpha, the impact angle for the antipodal interpulse. */
  interpulseImpactParameterRad: number;
}

function clampCos(x: number): number {
  return Math.min(1, Math.max(-1, x));
}

export function observerDirectionVector(zetaRad: number, phiObsRad: number): Vec3 {
  return {
    x: Math.sin(zetaRad) * Math.cos(phiObsRad),
    y: Math.sin(zetaRad) * Math.sin(phiObsRad),
    z: Math.cos(zetaRad),
  };
}

/**
 * Computes the exact geometric angles between the observer line of sight
 * and the two magnetic poles (+/-), plus the classic rotating-vector-model
 * impact parameters for the main pulse and antipodal interpulse.
 */
export function computeObserverGeometry(
  params: ObserverParams,
  alphaRad: number,
  magneticAxisPlus: Vec3,
): ObserverGeometry {
  const observerDirection = observerDirectionVector(params.zetaRad, params.phiObsRad);

  const cosPsiPlus = clampCos(dot(magneticAxisPlus, observerDirection));
  const cosPsiMinus = clampCos(-cosPsiPlus);

  return {
    observerDirection,
    cosPsiPlus,
    cosPsiMinus,
    psiPlusRad: Math.acos(cosPsiPlus),
    psiMinusRad: Math.acos(cosPsiMinus),
    impactParameterRad: params.zetaRad - alphaRad,
    interpulseImpactParameterRad: Math.PI - params.zetaRad - alphaRad,
  };
}

export interface EmissionAngleResult {
  /** Local emission angle (theta_emit) used for beam-intensity lookup, radians. */
  thetaEmitRad: number;
  visible: boolean;
}

/**
 * Maps the observer-frame viewing angle psi to the local emission angle
 * theta_emit. When relativity is disabled this is the identity (flat
 * space, no light bending). When enabled, applies the Beloborodov (2002)
 * approximation, which softens/extends polar-cap visibility past 90 deg.
 */
export function mapObserverAngleToEmission(
  psiRad: number,
  compactness: number,
  relativityEnabled: boolean,
): EmissionAngleResult {
  if (!relativityEnabled) {
    return { thetaEmitRad: psiRad, visible: psiRad <= Math.PI / 2 };
  }
  const { cosThetaEmit, visible } = beloborodovEmissionCos(Math.cos(psiRad), compactness);
  return { thetaEmitRad: Math.acos(clampCos(cosThetaEmit)), visible };
}

/**
 * Physical flux scaling proxy: intrinsic (uncalibrated) radio luminosity
 * units scaled by inverse-square distance falloff. The absolute
 * normalization is not calibrated to real Jy flux units; only relative
 * comparisons across distance/geometry are meaningful.
 */
export function distanceScaledFlux(relativeIntensity: number, distanceM: number): number {
  return relativeIntensity / distanceM ** 2;
}

/**
 * Applies gravitational redshift to a local thermal flux, consistent with
 * NeutronStar.thermalLuminosityInfinityW = thermalLuminosityLocalW * (1 - C).
 */
export function redshiftThermalFlux(localFlux: number, compactness: number): number {
  return localFlux * (1 - compactness);
}

\\n
## FILE: src/simulation/PulseProfile.ts
\\	s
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
    const maxSubstepS = this.params.periodS / 10;
    const steps = Math.max(1, Math.ceil(Math.abs(dtSim) / maxSubstepS));
    const subDt = dtSim / steps;

    for (let i = 0; i < steps; i++) {
      this.phiRad = (((this.phiRad + omega * subDt) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      this.tSimS += subDt;

      const intensity = this.intensityAtPhase(this.phiRad);
      this.timeSeries.push({ tS: this.tSimS, intensity });
      if (this.timeSeries.length > TIME_SERIES_CAPACITY) {
        this.timeSeries.shift();
      }
    }
  }
}

\\n
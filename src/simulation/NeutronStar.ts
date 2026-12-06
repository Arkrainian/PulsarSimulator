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
  // Lattimer & Schutz (2005, ApJ 629, 979) universal fit for the moment of
  // inertia of a slowly rotating neutron star in terms of compactness
  // beta = GM/(Rc^2); accurate to within ~3-5% across realistic EOS choices.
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

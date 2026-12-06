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

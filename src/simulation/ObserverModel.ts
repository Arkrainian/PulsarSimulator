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

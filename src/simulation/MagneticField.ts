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

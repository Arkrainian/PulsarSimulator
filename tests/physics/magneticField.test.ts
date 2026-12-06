import { describe, expect, it } from "vitest";
import { MU_0 } from "../../src/utils/constants";
import {
  computeMagneticAxis,
  computeMagneticFieldMetrics,
  evaluateDipoleField,
  generateDipoleFieldLines,
} from "../../src/simulation/MagneticField";

const baseParams = {
  equatorialSurfaceFieldT: 1e8,
  radiusM: 12000,
  magneticInclinationRad: Math.PI / 4,
  angularVelocityRadS: 4.6,
  momentOfInertiaKgM2: 1.4e38,
  periodS: 1.5,
  lightCylinderRadiusM: 299792458 / 4.6,
  observedPeriodDerivative: null,
};

describe("MagneticField dipole metrics", () => {
  it("polar field is exactly 2x the equatorial field", () => {
    const m = computeMagneticFieldMetrics(baseParams);
    expect(m.polarSurfaceFieldT).toBeCloseTo(2 * baseParams.equatorialSurfaceFieldT, 10);
  });

  it("dipole field decays as 1/r^3 along the axis", () => {
    const m = computeMagneticFieldMetrics(baseParams);
    const dipoleMoment = { x: 0, y: 0, z: m.dipoleMomentAm2 };

    const r1 = evaluateDipoleField({ x: 0, y: 0, z: baseParams.radiusM }, dipoleMoment);
    const r2 = evaluateDipoleField({ x: 0, y: 0, z: 2 * baseParams.radiusM }, dipoleMoment);

    const mag1 = Math.sqrt(r1.x ** 2 + r1.y ** 2 + r1.z ** 2);
    const mag2 = Math.sqrt(r2.x ** 2 + r2.y ** 2 + r2.z ** 2);

    expect(mag1 / mag2).toBeCloseTo(8, 6); // (2r)^3 / r^3 = 8
  });

  it("on-axis field magnitude matches B_polar at the surface", () => {
    const m = computeMagneticFieldMetrics(baseParams);
    const dipoleMoment = { x: 0, y: 0, z: m.dipoleMomentAm2 };
    const bAtPole = evaluateDipoleField({ x: 0, y: 0, z: baseParams.radiusM }, dipoleMoment);
    const mag = Math.sqrt(bAtPole.x ** 2 + bAtPole.y ** 2 + bAtPole.z ** 2);
    expect(mag).toBeCloseTo(m.polarSurfaceFieldT, 6);
  });

  it("evaluateDipoleField is symmetric under azimuthal rotation about the dipole axis", () => {
    const dipoleMoment = { x: 0, y: 0, z: 1e30 };
    const r = 20000;
    const theta = Math.PI / 3;

    const p1 = { x: r * Math.sin(theta), y: 0, z: r * Math.cos(theta) };
    const p2 = { x: 0, y: r * Math.sin(theta), z: r * Math.cos(theta) };

    const b1 = evaluateDipoleField(p1, dipoleMoment);
    const b2 = evaluateDipoleField(p2, dipoleMoment);

    const mag1 = Math.sqrt(b1.x ** 2 + b1.y ** 2 + b1.z ** 2);
    const mag2 = Math.sqrt(b2.x ** 2 + b2.y ** 2 + b2.z ** 2);
    expect(mag1).toBeCloseTo(mag2, 8);
  });

  it("computeMagneticAxis returns a unit vector at the given inclination", () => {
    const axis = computeMagneticAxis(Math.PI / 3, Math.PI / 6);
    const mag = Math.sqrt(axis.x ** 2 + axis.y ** 2 + axis.z ** 2);
    expect(mag).toBeCloseTo(1, 10);
    expect(axis.z).toBeCloseTo(Math.cos(Math.PI / 3), 10);
  });

  it("Spitkovsky (2006) force-free/vacuum spin-down ratios: 1.5 at alpha=0, 3.0 at alpha=90deg", () => {
    const orthogonalVacuum = computeMagneticFieldMetrics({ ...baseParams, magneticInclinationRad: Math.PI / 2 });
    const aligned = computeMagneticFieldMetrics({ ...baseParams, magneticInclinationRad: 0 });
    const orthogonal = computeMagneticFieldMetrics({ ...baseParams, magneticInclinationRad: Math.PI / 2 });

    const vacRefL = orthogonalVacuum.vacuumSpinDownLuminosityW;

    expect(aligned.forceFreeSpinDownLuminosityW / vacRefL).toBeCloseTo(1.5, 6);
    expect(orthogonal.forceFreeSpinDownLuminosityW / vacRefL).toBeCloseTo(3.0, 6);
  });

  it("polar cap radius is the exact cylindrical R*sin(theta_pc), not R*theta_pc", () => {
    const m = computeMagneticFieldMetrics(baseParams);
    const expected = baseParams.radiusM * Math.sin(m.polarCapHalfAngleRad);
    expect(m.polarCapRadiusM).toBeCloseTo(expected, 10);
    // sin(theta) < theta for theta > 0, so the exact radius must be smaller
    // than the small-angle approximation it replaces.
    expect(m.polarCapRadiusM).toBeLessThan(baseParams.radiusM * m.polarCapHalfAngleRad);
  });

  it("dipole period derivative is positive and scales with P^3 * L_sd", () => {
    const m = computeMagneticFieldMetrics(baseParams);
    expect(m.dipolePeriodDerivative).toBeGreaterThan(0);
    expect(m.characteristicAgeSeconds).toBeCloseTo(baseParams.periodS / (2 * m.dipolePeriodDerivative), 6);
  });

  it("characteristic age uses observed Pdot when provided", () => {
    const observedPdot = 1e-15;
    const m = computeMagneticFieldMetrics({ ...baseParams, observedPeriodDerivative: observedPdot });
    expect(m.characteristicAgeSeconds).toBeCloseTo(baseParams.periodS / (2 * observedPdot), 10);
  });
});

describe("Dipole moment and field line generation", () => {
  it("dipole moment follows m = (4*pi/mu_0) * B_eq * R^3", () => {
    const m = computeMagneticFieldMetrics(baseParams);
    const expected = ((4 * Math.PI) / MU_0) * baseParams.equatorialSurfaceFieldT * baseParams.radiusM ** 3;
    expect(m.dipoleMomentAm2).toBeCloseTo(expected, 6);
  });

  it("classifies field lines as closed (r_max <= R_LC) or open (r_max > R_LC)", () => {
    // Use a light-cylinder radius comparable to the shell range (radiusM*1..5) so both
    // closed and open classifications actually occur among the generated shells.
    const lightCylinderM = baseParams.radiusM * 3;
    const lines = generateDipoleFieldLines(baseParams.radiusM, lightCylinderM, 6, 4);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.some((l) => l.classification === "closed")).toBe(true);
    expect(lines.some((l) => l.classification === "open")).toBe(true);

    for (const line of lines) {
      if (line.rMaxM <= lightCylinderM) {
        expect(line.classification).toBe("closed");
      } else {
        expect(line.classification).toBe("open");
      }
      for (const p of line.points) {
        const r = Math.sqrt(p.x ** 2 + p.y ** 2 + p.z ** 2);
        expect(r).toBeLessThanOrEqual(lightCylinderM + 1e-6);
        expect(r).toBeGreaterThanOrEqual(baseParams.radiusM - 1e-6);
      }
    }
  });
});

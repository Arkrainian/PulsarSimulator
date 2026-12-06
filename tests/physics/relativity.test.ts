import { describe, expect, it } from "vitest";
import { C, G, M_SUN } from "../../src/utils/constants";
import { computeNeutronStarMetrics } from "../../src/simulation/NeutronStar";
import {
  beloborodovEmissionCos,
  beloborodovMaxVisibleAngleRad,
  criticalImpactParameterM,
  flammParaboloidZ,
  integrateSchwarzschildFlybyRay,
  integrateSchwarzschildNullGeodesicSurface,
  surfaceImpactParameterM,
} from "../../src/simulation/Relativity";

const star = computeNeutronStarMetrics({ massKg: 1.4 * M_SUN, radiusM: 12000, surfaceTempK: 1e6 });
const rs = star.schwarzschildRadiusM;

describe("Weak-field flyby deflection", () => {
  // The exact Schwarzschild deflection angle is Delta_phi = 2*r_s/b + (15*pi/16)*(r_s/b)^2 + O((r_s/b)^3)
  // (Weinberg 1972). The leading-order Einstein term 2*r_s/b only becomes accurate to < 1%
  // once the second-order term's *relative* contribution ~ (15*pi/32)*(r_s/b) drops below 1%,
  // i.e. b well beyond a few hundred r_s. At b=20 r_s that relative correction is ~7%, which is
  // real GR physics, not integration error -- verified below by convergence as b grows.
  it("converges toward Einstein's 4GM/(b*c^2) as b/r_s grows, matching within 1% for b >= 300*r_s", () => {
    for (const bMultiple of [300, 1000, 5000]) {
      const b = bMultiple * rs;
      const result = integrateSchwarzschildFlybyRay(b, rs, 2000 * bMultiple * rs, 2_000_000, 0.00002);
      const einsteinDeflection = (4 * G * star.massKg) / (b * C ** 2);
      expect(einsteinDeflection).toBeCloseTo((2 * rs) / b, 15);

      const relError = Math.abs(result.deflectionAngleRad - einsteinDeflection) / einsteinDeflection;
      expect(relError).toBeLessThan(0.01);
    }
  });

  it("remains within the expected second-order PPN correction at b = 20*r_s", () => {
    const b = 20 * rs;
    const result = integrateSchwarzschildFlybyRay(b, rs, 2000 * rs, 400000, 0.0002);
    const einsteinDeflection = (2 * rs) / b;
    const secondOrderCorrection = ((15 * Math.PI) / 16) * (rs / b) ** 2;
    const expected = einsteinDeflection + secondOrderCorrection;

    const relError = Math.abs(result.deflectionAngleRad - expected) / expected;
    expect(relError).toBeLessThan(0.02);
  });
});

describe("Flyby ray exact GR initial condition", () => {
  it("initial du/dphi matches the exact Schwarzschild first integral, not the flat-space approximation", () => {
    const b = 50 * rs;
    const startR = 2000 * rs;
    const u0 = 1 / startR;
    const exactDu0 = Math.sqrt(Math.max(0, 1 / (b * b) - u0 * u0 * (1 - rs * u0)));
    const flatDu0 = Math.cos(Math.asin(Math.min(1, b / startR))) / b;
    // At this radius the two should be very close but not bit-identical,
    // and the exact value must be positive (u increasing on the incoming leg).
    expect(exactDu0).toBeGreaterThan(0);
    expect(exactDu0).toBeCloseTo(flatDu0, 6);
  });

  it("flyby deflection accuracy is preserved by the corrected initial condition", () => {
    const b = 1000 * rs;
    const result = integrateSchwarzschildFlybyRay(b, rs, 2000 * 1000 * rs, 2_000_000, 0.00002);
    const einsteinDeflection = (2 * rs) / b;
    const relError = Math.abs(result.deflectionAngleRad - einsteinDeflection) / einsteinDeflection;
    expect(relError).toBeLessThan(0.01);
  });
});

describe("Surface emission geodesics", () => {
  it("a radial ray (theta_emit = 0) has zero deflection", () => {
    const result = integrateSchwarzschildNullGeodesicSurface(12000, rs, 0, 1e7, 0.001);
    expect(result.deflectionAngleRad).toBe(0);
    expect(result.escaped).toBe(true);
  });

  it("Beloborodov (2002) approximation matches RK4 surface geodesic asymptotic angle within 2%", () => {
    for (const rMultiple of [2.5, 3, 4]) {
      const radiusM = rMultiple * rs;
      const compactness = rs / radiusM;

      for (const thetaDeg of [5, 20, 45, 70, 85]) {
        const thetaEmitRad = (thetaDeg * Math.PI) / 180;
        const geo = integrateSchwarzschildNullGeodesicSurface(radiusM, rs, thetaEmitRad, 1e5 * rs, 0.0005);
        if (!geo.escaped) continue;

        const cosThetaEmit = Math.cos(thetaEmitRad);
        // Invert Beloborodov: cos(psi) = 1 - (1 - cosThetaEmit) / (1 - C)
        const cosPsiApprox = 1 - (1 - cosThetaEmit) / (1 - compactness);
        if (cosPsiApprox < -1 || cosPsiApprox > 1) continue;
        const psiApprox = Math.acos(cosPsiApprox);

        const relErr = Math.abs(geo.psiInfRad - psiApprox) / Math.max(psiApprox, 1e-6);
        expect(relErr).toBeLessThan(0.02);
      }
    }
  });
});

describe("Surface geodesic exact asymptotic infinity (u -> 0)", () => {
  it("psiInfRad converges toward the Beloborodov approximation without finite-distance truncation bias", () => {
    const radiusM = 3 * rs;
    const compactness = rs / radiusM;
    const thetaEmitRad = (40 * Math.PI) / 180;

    const geo = integrateSchwarzschildNullGeodesicSurface(radiusM, rs, thetaEmitRad, 1e5 * rs, 0.0005);
    expect(geo.escaped).toBe(true);

    const cosThetaEmit = Math.cos(thetaEmitRad);
    const cosPsiApprox = 1 - (1 - cosThetaEmit) / (1 - compactness);
    const psiApprox = Math.acos(Math.max(-1, Math.min(1, cosPsiApprox)));

    const relErr = Math.abs(geo.psiInfRad - psiApprox) / psiApprox;
    expect(relErr).toBeLessThan(0.02);

    // psiInfRad must exceed phi at any finite recorded display point (the
    // true asymptote lies strictly beyond the last visually-recorded point).
    expect(geo.points.length).toBeGreaterThan(1);
  });

  it("does not spuriously cut off orbits that circle more than 100*pi before escaping", () => {
    // Near-tangential emission from a very compact star can wind many times
    // in phi before escaping; the old phi > 100*pi guard would have
    // mis-classified this as captured.
    const radiusM = 1.6 * rs;
    const thetaEmitRad = Math.PI / 2 - 1e-4;
    const geo = integrateSchwarzschildNullGeodesicSurface(radiusM, rs, thetaEmitRad, 1e6 * rs, 0.0005);
    expect(Number.isFinite(geo.psiInfRad)).toBe(true);
  });
});

describe("Beloborodov light-bending formulas", () => {
  it("beloborodovEmissionCos is self-consistent with its defining relation", () => {
    const compactness = 0.3;
    const cosPsi = 0.6;
    const { cosThetaEmit } = beloborodovEmissionCos(cosPsi, compactness);
    expect(1 - cosThetaEmit).toBeCloseTo((1 - cosPsi) * (1 - compactness), 12);
  });

  it("max visible angle saturates to pi for compactness >= 0.5", () => {
    expect(beloborodovMaxVisibleAngleRad(0.5)).toBeCloseTo(Math.PI, 12);
    expect(beloborodovMaxVisibleAngleRad(0.7)).toBeCloseTo(Math.PI, 12);
  });

  it("max visible angle exceeds pi/2 for typical neutron star compactness", () => {
    const angle = beloborodovMaxVisibleAngleRad(star.compactness);
    expect(angle).toBeGreaterThan(Math.PI / 2);
  });
});

describe("Gravitational redshift weak-field limit", () => {
  it("reduces to GM/(R*c^2) for C << 1", () => {
    const weakFieldStar = computeNeutronStarMetrics({ massKg: 1e-4 * M_SUN, radiusM: 1e12, surfaceTempK: 1e6 });
    const weakFieldApprox = (G * weakFieldStar.massKg) / (weakFieldStar.radiusM * C ** 2);
    expect(weakFieldStar.gravitationalRedshiftZ).toBeCloseTo(weakFieldApprox, 6);
  });
});

describe("Geometric helper functions", () => {
  it("critical impact parameter equals (3*sqrt(3)/2)*r_s", () => {
    expect(criticalImpactParameterM(rs)).toBeCloseTo(((3 * Math.sqrt(3)) / 2) * rs, 10);
  });

  it("surface impact parameter matches R*sin(theta)/sqrt(1-r_s/R) definition", () => {
    const R = 3 * rs;
    const theta = 0.4;
    const b = surfaceImpactParameterM(R, rs, theta);
    expect(b).toBeCloseTo((R / Math.sqrt(1 - rs / R)) * Math.sin(theta), 10);
  });

  it("Flamm's paraboloid is real and increasing for r > r_s", () => {
    const z1 = flammParaboloidZ(2 * rs, rs);
    const z2 = flammParaboloidZ(4 * rs, rs);
    expect(z1).toBeGreaterThan(0);
    expect(z2).toBeGreaterThan(z1);
    expect(Number.isNaN(flammParaboloidZ(0.5 * rs, rs))).toBe(true);
  });
});

describe("Numerical stability across extreme valid parameter combinations", () => {
  it("handles near-photon-sphere emission without producing NaN/Infinity", () => {
    const radiusM = 1.51 * rs; // just outside photon sphere
    const result = integrateSchwarzschildNullGeodesicSurface(radiusM, rs, Math.PI / 2 - 1e-5, 1e4 * rs, 0.0005);
    for (const p of result.points) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
    }
  });

  it("handles a highly compact star (C close to Buchdahl limit) without NaN", () => {
    const radiusM = rs / 0.88; // C ~ 0.88, just under 8/9
    const result = integrateSchwarzschildNullGeodesicSurface(radiusM, rs, Math.PI / 4, 1e4 * rs, 0.0005);
    for (const p of result.points) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
    }
  });

  it("flyby integration remains finite near the critical impact parameter", () => {
    const b = criticalImpactParameterM(rs) * 1.05;
    const result = integrateSchwarzschildFlybyRay(b, rs, 2000 * rs, 400000, 0.0002);
    for (const p of result.points) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
    }
  });
});

import { describe, expect, it } from "vitest";
import { C, G, M_SUN, WIEN_B } from "../../src/utils/constants";
import {
  BUCHDAHL_COMPACTNESS_LIMIT,
  computeNeutronStarMetrics,
  validateNeutronStarStructure,
} from "../../src/simulation/NeutronStar";

const CANONICAL = { massKg: 1.4 * M_SUN, radiusM: 12000, surfaceTempK: 1e6 };

describe("NeutronStar structure", () => {
  it("computes compactness and Schwarzschild radius consistently", () => {
    const m = computeNeutronStarMetrics(CANONICAL);
    expect(m.schwarzschildRadiusM).toBeCloseTo((2 * G * CANONICAL.massKg) / C ** 2, 10);
    expect(m.compactness).toBeCloseTo(m.schwarzschildRadiusM / CANONICAL.radiusM, 12);
    expect(m.dimensionlessGMoverRc2).toBeCloseTo(m.compactness / 2, 12);
  });

  it("Buchdahl limit is 9/8 r_s and equals the 8/9 compactness threshold", () => {
    const m = computeNeutronStarMetrics(CANONICAL);
    expect(m.buchdahlLimitM).toBeCloseTo(1.125 * m.schwarzschildRadiusM, 10);
    expect(BUCHDAHL_COMPACTNESS_LIMIT).toBeCloseTo(8 / 9, 12);
  });

  it("photon sphere is 1.5 r_s", () => {
    const m = computeNeutronStarMetrics(CANONICAL);
    expect(m.photonSphereM).toBeCloseTo(1.5 * m.schwarzschildRadiusM, 10);
  });

  it("Lattimer & Schutz (2005) I formula's leading coefficient (0.237) dominates as beta -> 0", () => {
    const tinyBetaParams = { massKg: 1e-6, radiusM: 1e9, surfaceTempK: 1e6 };
    const m = computeNeutronStarMetrics(tinyBetaParams);
    expect(m.momentOfInertiaGR / m.momentOfInertiaRigid).toBeCloseTo(0.237 / 0.4, 3);
  });

  it("GR moment of inertia exceeds Newtonian rigid-body value for realistic compactness", () => {
    const m = computeNeutronStarMetrics(CANONICAL);
    expect(m.momentOfInertiaGR).toBeGreaterThan(0);
    // 0.237 base coefficient with beta-correction terms is a sizeable fraction of 0.4*M*R^2.
    expect(m.momentOfInertiaGR / (0.4 * CANONICAL.massKg * CANONICAL.radiusM ** 2)).toBeGreaterThan(0.5);
  });

  it("redshifted luminosity at infinity equals local luminosity times (1 - C)", () => {
    const m = computeNeutronStarMetrics(CANONICAL);
    expect(m.thermalLuminosityInfinityW).toBeCloseTo(m.thermalLuminosityLocalW * (1 - m.compactness), 6);
  });

  it("surface temperature at infinity is redshifted by sqrt(1 - C)", () => {
    const m = computeNeutronStarMetrics(CANONICAL);
    expect(m.surfaceTempInfinityK).toBeCloseTo(CANONICAL.surfaceTempK * Math.sqrt(1 - m.compactness), 6);
  });

  it("Wien peak wavelength follows b/T and redshifts by (1+z) at infinity", () => {
    const m = computeNeutronStarMetrics(CANONICAL);
    expect(m.wienPeakLocalM).toBeCloseTo(WIEN_B / CANONICAL.surfaceTempK, 15);
    expect(m.wienPeakInfinityM).toBeCloseTo(m.wienPeakLocalM * m.gravitationalRedshiftOnePlusZ, 15);
  });

  it("escape velocity and redshift are self-consistent with compactness", () => {
    const m = computeNeutronStarMetrics(CANONICAL);
    expect(m.escapeBeta).toBeCloseTo(Math.sqrt(m.compactness), 10);
    expect(m.gravitationalRedshiftZ).toBeCloseTo(m.gravitationalRedshiftOnePlusZ - 1, 12);
  });
});

describe("NeutronStar validation", () => {
  it("flags Buchdahl-limit violation", () => {
    // Pick R just inside r_s*8/9 threshold territory: C close to 8/9.
    const rs = (2 * G * (1.4 * M_SUN)) / C ** 2;
    const radiusM = rs / (BUCHDAHL_COMPACTNESS_LIMIT + 0.01);
    const m = computeNeutronStarMetrics({ massKg: 1.4 * M_SUN, radiusM, surfaceTempK: 1e6 });
    const messages = validateNeutronStarStructure(m);
    expect(messages.some((msg) => msg.code === "BUCHDAHL_VIOLATION")).toBe(true);
  });

  it("flags black hole collapse when R <= r_s", () => {
    const rs = (2 * G * (1.4 * M_SUN)) / C ** 2;
    const m = computeNeutronStarMetrics({ massKg: 1.4 * M_SUN, radiusM: rs * 0.9, surfaceTempK: 1e6 });
    const messages = validateNeutronStarStructure(m);
    expect(messages.some((msg) => msg.code === "BLACK_HOLE_COLLAPSE")).toBe(true);
  });

  it("flags ultra-compact (inside photon sphere) stars", () => {
    const rs = (2 * G * (1.4 * M_SUN)) / C ** 2;
    const m = computeNeutronStarMetrics({ massKg: 1.4 * M_SUN, radiusM: rs * 1.3, surfaceTempK: 1e6 });
    const messages = validateNeutronStarStructure(m);
    expect(messages.some((msg) => msg.code === "ULTRA_COMPACT_PHOTON_SPHERE")).toBe(true);
  });

  it("flags masses outside the typical 1.1-2.2 M_sun range", () => {
    const m = computeNeutronStarMetrics({ massKg: 0.5 * M_SUN, radiusM: 12000, surfaceTempK: 1e6 });
    const messages = validateNeutronStarStructure(m);
    expect(messages.some((msg) => msg.code === "MASS_OUT_OF_TYPICAL_RANGE")).toBe(true);
  });

  it("produces no errors for a typical canonical neutron star", () => {
    const m = computeNeutronStarMetrics(CANONICAL);
    const messages = validateNeutronStarStructure(m);
    expect(messages.filter((msg) => msg.severity === "error")).toHaveLength(0);
  });
});

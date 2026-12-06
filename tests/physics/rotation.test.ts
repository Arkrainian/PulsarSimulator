import { describe, expect, it } from "vitest";
import { C, G, M_SUN } from "../../src/utils/constants";
import { computeNeutronStarMetrics } from "../../src/simulation/NeutronStar";
import { computeRotationMetrics, validateRotation } from "../../src/simulation/RotationModel";

const star = computeNeutronStarMetrics({ massKg: 1.4 * M_SUN, radiusM: 12000, surfaceTempK: 1e6 });

describe("RotationModel", () => {
  it("omega = 2*pi/P and frequency = 1/P", () => {
    const r = computeRotationMetrics({ periodS: 1.5 }, star);
    expect(r.frequencyHz).toBeCloseTo(1 / 1.5, 12);
    expect(r.angularVelocityRadS).toBeCloseTo((2 * Math.PI) / 1.5, 12);
  });

  it("equatorial velocity = omega * R", () => {
    const r = computeRotationMetrics({ periodS: 0.03339 }, star);
    expect(r.equatorialVelocityMS).toBeCloseTo(r.angularVelocityRadS * star.radiusM, 6);
    expect(r.equatorialBeta).toBeCloseTo(r.equatorialVelocityMS / C, 12);
  });

  it("light cylinder radius = c / omega", () => {
    const r = computeRotationMetrics({ periodS: 0.1 }, star);
    expect(r.lightCylinderRadiusM).toBeCloseTo(C / r.angularVelocityRadS, 3);
    expect(r.lightCylinderInStellarRadii).toBeCloseTo(r.lightCylinderRadiusM / star.radiusM, 6);
  });

  it("Haensel et al. (2009) Keplerian frequency matches C_NS = 1.08 kHz normalization", () => {
    const r = computeRotationMetrics({ periodS: 0.01 }, star);
    const massSun = star.massKg / M_SUN;
    const radiusKm = star.radiusM / 1000;
    expect(r.keplerianFreqHaenselHz).toBeCloseTo(1080 * Math.sqrt(massSun) * (10 / radiusKm) ** 1.5, 6);
  });

  it("Haensel f_K regression: 1.4 M_sun/10 km -> ~1278 Hz, 1.4 M_sun/12 km -> ~972 Hz", () => {
    const star10 = computeNeutronStarMetrics({ massKg: 1.4 * M_SUN, radiusM: 10000, surfaceTempK: 1e6 });
    const star12 = computeNeutronStarMetrics({ massKg: 1.4 * M_SUN, radiusM: 12000, surfaceTempK: 1e6 });
    const r10 = computeRotationMetrics({ periodS: 0.01 }, star10);
    const r12 = computeRotationMetrics({ periodS: 0.01 }, star12);
    expect(r10.keplerianFreqHaenselHz).toBeCloseTo(1278, 0);
    expect(r12.keplerianFreqHaenselHz).toBeCloseTo(972, 0);
  });

  it("PSR J1748-2446ad (716 Hz) is below the Haensel breakup limit (~972 Hz for 1.4 M_sun/12 km)", () => {
    const r = computeRotationMetrics({ periodS: 1 / 716.355 }, star);
    expect(r.keplerianFreqHaenselHz).toBeCloseTo(972, 0);
    expect(716.355).toBeLessThan(r.keplerianFreqHaenselHz);
  });

  it("a 1500 Hz star (1.4 M_sun, 12 km) triggers EXCEEDS_KEPLERIAN_BREAKUP", () => {
    const r = computeRotationMetrics({ periodS: 1 / 1500 }, star);
    expect(r.frequencyHz).toBeGreaterThan(r.keplerianFreqHaenselHz);
    const messages = validateRotation(r);
    expect(messages.some((m) => m.code === "EXCEEDS_KEPLERIAN_BREAKUP")).toBe(true);
  });

  it("PSR J1748-2446ad (716.355 Hz) is stable: well below the Haensel breakup frequency", () => {
    const periodS = 1 / 716.355;
    const r = computeRotationMetrics({ periodS }, star);
    expect(r.frequencyHz).toBeCloseTo(716.355, 3);
    expect(r.frequencyHz).toBeLessThan(r.keplerianFreqHaenselHz);
    expect(r.equatorialBeta).toBeLessThan(1);
    const messages = validateRotation(r);
    expect(messages.some((m) => m.code === "EXCEEDS_KEPLERIAN_BREAKUP")).toBe(false);
    expect(messages.some((m) => m.code === "SUPERLUMINAL_EQUATOR")).toBe(false);
  });

  it("Lorentz gamma is finite and > 1 for sub-luminal equatorial speeds", () => {
    const r = computeRotationMetrics({ periodS: 0.01 }, star);
    expect(r.equatorialBeta).toBeLessThan(1);
    expect(r.equatorialLorentzGamma).toBeGreaterThan(1);
    expect(r.equatorialLorentzGamma).toBeCloseTo(1 / Math.sqrt(1 - r.equatorialBeta ** 2), 10);
  });

  it("flags superluminal equatorial velocity for unphysically short periods", () => {
    const r = computeRotationMetrics({ periodS: 1e-5 }, star);
    expect(r.equatorialBeta).toBeGreaterThanOrEqual(1);
    const messages = validateRotation(r);
    expect(messages.some((m) => m.code === "SUPERLUMINAL_EQUATOR")).toBe(true);
  });

  it("dimensionless Kerr spin and oblateness are finite, non-negative disclosure metrics", () => {
    const r = computeRotationMetrics({ periodS: 0.1 }, star);
    expect(r.dimensionlessKerrSpin).toBeGreaterThan(0);
    const omega = r.angularVelocityRadS;
    const expected = (0.65 * (omega ** 2 * star.radiusM ** 3)) / (G * star.massKg);
    expect(r.oblatenessEstimate).toBeCloseTo(expected, 12);
    expect(r.oblatenessEstimate).toBeGreaterThan(0);
  });
});

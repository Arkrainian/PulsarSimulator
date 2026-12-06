import { describe, expect, it } from "vitest";
import { MU_0, M_SUN } from "../../src/utils/constants";
import { pulsarPresets } from "../../src/data/pulsarPresets";

describe("pulsar preset data integrity", () => {
  it("has exactly the six required presets with non-empty citations and provenance", () => {
    expect(pulsarPresets.length).toBe(6);

    for (const preset of pulsarPresets) {
      expect(preset.citations.length).toBeGreaterThan(0);
      for (const citation of preset.citations) {
        expect(citation.authors.length).toBeGreaterThan(0);
        expect(citation.title.length).toBeGreaterThan(0);
        expect(citation.reference.length).toBeGreaterThan(0);
        expect(citation.year).toBeGreaterThan(1900);
      }

      const provenanceKeys = Object.keys(preset.parameterProvenance);
      expect(provenanceKeys.length).toBeGreaterThan(0);
      for (const key of provenanceKeys) {
        const entry = preset.parameterProvenance[key as keyof typeof preset.parameterProvenance];
        expect(["measured", "derived", "assumed"]).toContain(entry.tag);
        expect(entry.note.length).toBeGreaterThan(0);
      }
    }
  });

  it("includes all six named real pulsars", () => {
    const ids = pulsarPresets.map((p) => p.id);
    expect(ids).toEqual(
      expect.arrayContaining(["b1919+21", "crab", "vela", "j1748-2446ad", "j0740+6620", "b1913+16"]),
    );
  });

  it("never fabricates unmeasured period derivatives (null where unmeasured/cluster-contaminated)", () => {
    const fastestMsp = pulsarPresets.find((p) => p.id === "j1748-2446ad");
    expect(fastestMsp?.observedPeriodDerivative).toBeNull();
  });

  it("all masses and radii are physically plausible", () => {
    for (const preset of pulsarPresets) {
      const massSun = preset.parameters.massKg / M_SUN;
      expect(massSun).toBeGreaterThan(1.0);
      expect(massSun).toBeLessThan(2.3);
      expect(preset.parameters.radiusM).toBeGreaterThan(10000);
      expect(preset.parameters.radiusM).toBeLessThan(15000);
      expect(preset.parameters.periodS).toBeGreaterThan(0);
      expect(preset.parameters.equatorialSurfaceFieldT).toBeGreaterThan(0);
    }
  });

  it("PSR J1748-2446ad has the fastest spin period (716.355 Hz) of all presets", () => {
    const frequencies = pulsarPresets.map((p) => 1 / p.parameters.periodS);
    const maxFreq = Math.max(...frequencies);
    const fastest = pulsarPresets.find((p) => 1 / p.parameters.periodS === maxFreq);
    expect(fastest?.id).toBe("j1748-2446ad");
    expect(maxFreq).toBeCloseTo(716.355, 2);
  });

  it("PSR J0740+6620 is the most massive preset, consistent with Fonseca et al. (2021)", () => {
    const massest = pulsarPresets.reduce((a, b) => (a.parameters.massKg > b.parameters.massKg ? a : b));
    expect(massest.id).toBe("j0740+6620");
    expect(massest.parameters.massKg / M_SUN).toBeCloseTo(2.08, 2);
  });

  it("derived ATNF B_eq presets are consistent with the dipole spin-down P, Pdot relation", () => {
    const canonicalI = 1e38; // kg*m^2, canonical ~10^45 g*cm^2
    const canonicalR = 12000; // m

    for (const preset of pulsarPresets) {
      const provenance = preset.parameterProvenance.equatorialSurfaceFieldT;
      if (provenance.tag !== "derived" || preset.observedPeriodDerivative == null) continue;

      const P = preset.parameters.periodS;
      const Pdot = preset.observedPeriodDerivative;
      // B_eq from vacuum dipole spin-down (ATNF BSURF-style, orthogonal-equivalent normalization):
      // B^2 = (3 * mu_0 * c^3 * I * Pdot) / (8 * pi^2 * R^6 * P)
      const impliedBSquared = (3 * MU_0 * (299792458 ** 3) * canonicalI * Pdot) / (8 * Math.PI ** 2 * canonicalR ** 6 * P);
      const impliedB = Math.sqrt(impliedBSquared);

      // Our presets use an assumed/illustrative canonical I/R too; just check same order of magnitude.
      const ratio = preset.parameters.equatorialSurfaceFieldT / impliedB;
      expect(ratio).toBeGreaterThan(0.01);
      expect(ratio).toBeLessThan(100);
    }
  });
});

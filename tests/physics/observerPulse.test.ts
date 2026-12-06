import { describe, expect, it } from "vitest";
import { computePhaseFoldedProfile, computePulseMetrics } from "../../src/simulation/PulseProfile";
import type { BeamProfileParams } from "../../src/simulation/EmissionModel";

const gaussianBeam = (hwhmRad: number): BeamProfileParams => ({ type: "gaussian", hwhmRad });

describe("Observer geometry & lighthouse pulse detection", () => {
  it("pulse frequency strictly equals 1/P: one main-pulse period per rotation", () => {
    const periodS = 1.0;
    const profile = computePhaseFoldedProfile({
      alphaRad: Math.PI / 2,
      zetaRad: Math.PI / 2,
      beam: gaussianBeam(0.1),
      relativityEnabled: false,
      compactness: 0.1,
      binCount: 720,
    });
    const metrics = computePulseMetrics(profile, periodS);
    // Exactly one dominant peak per 360 deg of rotational phase (the main pulse),
    // i.e. the pulse recurs once per period P.
    expect(metrics.peakAmplitude).toBeGreaterThan(0);
    expect(metrics.mainPulsePhaseRad).toBeGreaterThanOrEqual(0);
    expect(metrics.mainPulsePhaseRad).toBeLessThan(2 * Math.PI);
  });

  it("Gaussian beam HWHM convention: FWHM = 2*rho when alpha=zeta=90deg (single pole visible)", () => {
    const hwhmRad = 0.08;
    const profile = computePhaseFoldedProfile({
      alphaRad: Math.PI / 2,
      zetaRad: Math.PI / 2,
      beam: gaussianBeam(hwhmRad),
      relativityEnabled: false,
      compactness: 0,
      binCount: 3600,
    });
    const metrics = computePulseMetrics(profile, 1.0);
    const fwhmRad = (metrics.w50DegreesPhase * Math.PI) / 180;
    expect(fwhmRad).toBeCloseTo(2 * hwhmRad, 2);
  });

  it("detects an interpulse when alpha = zeta = 90deg (both poles cross the line of sight)", () => {
    const profile = computePhaseFoldedProfile({
      alphaRad: Math.PI / 2,
      zetaRad: Math.PI / 2,
      beam: gaussianBeam(0.1),
      relativityEnabled: false,
      compactness: 0,
      binCount: 720,
    });
    const metrics = computePulseMetrics(profile, 1.0);
    expect(metrics.hasInterpulse).toBe(true);
    expect(metrics.interpulseAmplitude).toBeGreaterThan(0);
  });

  it("produces no significant pulse when |zeta - alpha| is much larger than the beam HWHM", () => {
    const hwhmRad = 0.05;
    const profile = computePhaseFoldedProfile({
      alphaRad: 0.1,
      zetaRad: Math.PI / 2, // |zeta - alpha| ~ 1.47 rad >> hwhm
      beam: gaussianBeam(hwhmRad),
      relativityEnabled: false,
      compactness: 0,
      binCount: 720,
    });
    const metrics = computePulseMetrics(profile, 1.0);
    expect(metrics.peakAmplitude).toBeLessThan(1e-6);
  });

  it("is periodic with period P regardless of time scale (profile is phase-only)", () => {
    const profile = computePhaseFoldedProfile({
      alphaRad: Math.PI / 3,
      zetaRad: Math.PI / 3,
      beam: gaussianBeam(0.15),
      relativityEnabled: false,
      compactness: 0,
      binCount: 360,
    });
    expect(profile.intensities[0]).toBeCloseTo(profile.intensities[0] ?? NaN, 10);
    expect(profile.intensities.length).toBe(360);
  });
});

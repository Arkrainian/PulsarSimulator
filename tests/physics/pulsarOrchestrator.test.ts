import { describe, expect, it } from "vitest";
import { M_SUN } from "../../src/utils/constants";
import { Pulsar, type PulsarInputParams } from "../../src/simulation/Pulsar";

const baseParams: PulsarInputParams = {
  massKg: 1.4 * M_SUN,
  radiusM: 12000,
  surfaceTempK: 1e6,
  periodS: 1.0,
  equatorialSurfaceFieldT: 1e8,
  magneticInclinationRad: Math.PI / 2,
  observerZetaRad: Math.PI / 2,
  observerPhiObsRad: 0,
  observerDistanceM: 3e19,
  beam: { type: "gaussian", hwhmRad: 0.1 },
  observedPeriodDerivative: null,
};

describe("Pulsar orchestrator", () => {
  it("initializes derived snapshots on construction", () => {
    const pulsar = new Pulsar(baseParams);
    expect(pulsar.star.massKg).toBe(baseParams.massKg);
    expect(pulsar.rotation.periodS).toBe(baseParams.periodS);
    expect(pulsar.profile.intensities.length).toBeGreaterThan(0);
  });

  it("advances phase by omega*dt for small steps", () => {
    const pulsar = new Pulsar(baseParams);
    const dt = 0.01;
    pulsar.step(dt);
    expect(pulsar.phiRad).toBeCloseTo(pulsar.rotation.angularVelocityRadS * dt, 6);
    expect(pulsar.tSimS).toBeCloseTo(dt, 10);
  });

  it("does not pause-advance when paused", () => {
    const pulsar = new Pulsar(baseParams);
    pulsar.paused = true;
    pulsar.step(1.0);
    expect(pulsar.phiRad).toBe(0);
    expect(pulsar.tSimS).toBe(0);
  });

  it("wraps phase into [0, 2*pi) after multiple rotations", () => {
    const pulsar = new Pulsar(baseParams);
    pulsar.step(3.5 * baseParams.periodS);
    expect(pulsar.phiRad).toBeGreaterThanOrEqual(0);
    expect(pulsar.phiRad).toBeLessThan(2 * Math.PI);
    expect(pulsar.phiRad).toBeCloseTo(Math.PI, 3);
  });

  it("sub-steps large dt relative to the period so the waveform does not alias", () => {
    const pulsar = new Pulsar(baseParams);
    pulsar.timeScale = 1;
    // A single huge step spanning many periods should still land at a consistent phase
    // as if many small steps had been taken, and should populate several time-series samples.
    pulsar.step(10 * baseParams.periodS + 0.25 * baseParams.periodS);
    expect(pulsar.timeSeries.length).toBeGreaterThan(10);
    expect(pulsar.phiRad).toBeCloseTo((0.25 * 2 * Math.PI) % (2 * Math.PI), 3);
  });

  it("caps substeps per frame so a gigantic dt cannot freeze on step()", () => {
    const pulsar = new Pulsar(baseParams);
    const start = Date.now();
    pulsar.step(1e9 * baseParams.periodS);
    expect(Date.now() - start).toBeLessThan(2000);
    expect(Number.isFinite(pulsar.phiRad)).toBe(true);
  });

  it("produces exact periodicity when stochasticEnabled is false", () => {
    const pulsar = new Pulsar(baseParams);
    pulsar.stochasticEnabled = false;
    pulsar.step(baseParams.periodS);
    const first = pulsar.timeSeries.map((s) => s.intensity);
    pulsar.step(baseParams.periodS);
    const second = pulsar.timeSeries.slice(-first.length).map((s) => s.intensity);
    for (let i = 0; i < first.length; i++) {
      expect(second[i] ?? NaN).toBeCloseTo(first[i] ?? NaN, 12);
    }
  });

  it("produces pulse-to-pulse amplitude variance when stochasticEnabled is true", () => {
    const pulsar = new Pulsar(baseParams);
    pulsar.stochasticEnabled = true;
    pulsar.stochasticNullProb = 0;
    const peaks: number[] = [];
    for (let rotation = 0; rotation < 20; rotation++) {
      pulsar.step(baseParams.periodS);
      const slice = pulsar.timeSeries.slice(-48);
      peaks.push(slice.reduce((max, s) => Math.max(max, s.intensity), -Infinity));
    }
    const distinctPeaks = new Set(peaks.map((p) => p.toFixed(8)));
    expect(distinctPeaks.size).toBeGreaterThan(1);
  });

  it("is deterministic: the same rotation index always yields the same stochastic factor", () => {
    const a = new Pulsar(baseParams);
    const b = new Pulsar(baseParams);
    a.stochasticEnabled = true;
    b.stochasticEnabled = true;
    a.step(5 * baseParams.periodS);
    b.step(5 * baseParams.periodS);
    expect(a.timeSeries.map((s) => s.intensity)).toEqual(b.timeSeries.map((s) => s.intensity));
  });
});

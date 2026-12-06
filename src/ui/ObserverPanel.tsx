import { Pulsar } from "../simulation/Pulsar";
import { computeMagneticAxis } from "../simulation/MagneticField";
import { computeObserverGeometry } from "../simulation/ObserverModel";
import { formatWithUnitSystem, metersToParsecs, parsecsToMeters } from "../utils/units";
import type { UnitSystem } from "../utils/units";

export interface ObserverPanelProps {
  pulsar: Pulsar;
  unitSystem: UnitSystem;
  onParamsChange: () => void;
  onStochasticChange: (opts: { enabled?: boolean; jitter?: number; nullProb?: number }) => void;
}

const DEG = Math.PI / 180;

function distanceDisplay(distanceM: number, unitSystem: UnitSystem): string {
  const pc = metersToParsecs(distanceM);
  if (unitSystem === "SI") return formatWithUnitSystem(distanceM, "length", "SI");
  return `${(pc / 1000).toFixed(3)} kpc (${pc.toFixed(1)} pc, ${(pc * 3.2616).toFixed(1)} ly)`;
}

export function ObserverPanel({ pulsar, unitSystem, onParamsChange, onStochasticChange }: ObserverPanelProps) {
  const p = pulsar.params;

  const set = (mutator: () => void) => {
    mutator();
    pulsar.recompute();
    onParamsChange();
  };

  const kpc = metersToParsecs(p.observerDistanceM) / 1000;
  const logMin = Math.log10(0.05);
  const logMax = Math.log10(20);
  const sliderValue = ((Math.log10(Math.max(0.05, kpc)) - logMin) / (logMax - logMin)) * 1000;

  const axisPlus = computeMagneticAxis(p.magneticInclinationRad, 0);
  const geometry = computeObserverGeometry(
    { zetaRad: p.observerZetaRad, phiObsRad: p.observerPhiObsRad, distanceM: p.observerDistanceM },
    p.magneticInclinationRad,
    axisPlus,
  );

  const presets: Array<{ label: string; apply: () => void }> = [
    { label: "Direct Pole Hit (ζ=α)", apply: () => set(() => (p.observerZetaRad = p.magneticInclinationRad)) },
    {
      label: "Grazing Beam",
      apply: () => set(() => (p.observerZetaRad = p.magneticInclinationRad + p.beam.hwhmRad * 0.95)),
    },
    {
      label: "Orthogonal Interpulse (α=ζ=90°)",
      apply: () =>
        set(() => {
          p.magneticInclinationRad = 90 * DEG;
          p.observerZetaRad = 90 * DEG;
        }),
    },
    {
      label: "Off-Beam Miss",
      apply: () => set(() => (p.observerZetaRad = p.magneticInclinationRad + 90 * DEG)),
    },
  ];

  return (
    <div className="observer-panel">
      <label className="control-row">
        <span className="control-label">Observer Inclination ζ</span>
        <input
          type="range"
          min={0}
          max={180}
          step={0.5}
          value={(p.observerZetaRad * 180) / Math.PI}
          onChange={(e) => set(() => (p.observerZetaRad = (Number(e.target.value) * Math.PI) / 180))}
        />
        <span className="control-readout">{((p.observerZetaRad * 180) / Math.PI).toFixed(1)} deg</span>
      </label>

      <label className="control-row">
        <span className="control-label">Observer Azimuth φ_obs</span>
        <input
          type="range"
          min={0}
          max={360}
          step={0.5}
          value={(p.observerPhiObsRad * 180) / Math.PI}
          onChange={(e) => set(() => (p.observerPhiObsRad = (Number(e.target.value) * Math.PI) / 180))}
        />
        <span className="control-readout">{((p.observerPhiObsRad * 180) / Math.PI).toFixed(1)} deg</span>
      </label>

      <label className="control-row">
        <span className="control-label">Distance D</span>
        <input
          type="range"
          min={0}
          max={1000}
          step={1}
          value={Number.isFinite(sliderValue) ? sliderValue : 0}
          onChange={(e) => {
            const frac = Number(e.target.value) / 1000;
            const logVal = logMin + frac * (logMax - logMin);
            set(() => (p.observerDistanceM = parsecsToMeters(10 ** logVal * 1000)));
          }}
        />
        <span className="control-readout">{distanceDisplay(p.observerDistanceM, unitSystem)}</span>
      </label>

      <div className="preset-pill-row">
        {presets.map((preset) => (
          <button key={preset.label} type="button" onClick={preset.apply}>
            {preset.label}
          </button>
        ))}
      </div>

      <fieldset className="stochastic-fieldset">
        <legend>Stochastic Pulse-to-Pulse Variation</legend>
        <p className="control-help">
          Phenomenological stochastic approximation (not a first-principles magnetospheric plasma simulation).
        </p>
        <label className="control-row">
          <span className="control-label">Enabled</span>
          <input
            type="checkbox"
            checked={pulsar.stochasticEnabled}
            onChange={(e) => onStochasticChange({ enabled: e.target.checked })}
          />
        </label>
        <LinearPercentSlider
          label="Jitter"
          value={pulsar.stochasticJitter}
          onChange={(v) => onStochasticChange({ jitter: v })}
        />
        <LinearPercentSlider
          label="Nulling Probability"
          value={pulsar.stochasticNullProb}
          onChange={(v) => onStochasticChange({ nullProb: v })}
        />
      </fieldset>

      <div className="geometry-readout">
        <h3>Live Geometry</h3>
        <span>β = ζ − α = {((geometry.impactParameterRad * 180) / Math.PI).toFixed(2)} deg</span>
        <span>β_inter = π − ζ − α = {((geometry.interpulseImpactParameterRad * 180) / Math.PI).toFixed(2)} deg</span>
        <span>ψ₊(t) = {((geometry.psiPlusRad * 180) / Math.PI).toFixed(2)} deg</span>
        <span>ψ₋(t) = {((geometry.psiMinusRad * 180) / Math.PI).toFixed(2)} deg</span>
        <span className="control-help">
          Geometric flux scales as 1/D²; current D = {distanceDisplay(p.observerDistanceM, unitSystem)}.
        </span>
      </div>
    </div>
  );
}

function LinearPercentSlider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="control-row">
      <span className="control-label">{label}</span>
      <input type="range" min={0} max={1} step={0.01} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="control-readout">{(value * 100).toFixed(0)}%</span>
    </label>
  );
}

import { Pulsar } from "../simulation/Pulsar";
import type { BeamProfileType, WavelengthMode } from "../simulation/EmissionModel";
import { validateNeutronStarStructure } from "../simulation/NeutronStar";
import { validateRotation } from "../simulation/RotationModel";
import { gaussToTesla, kgToSolarMasses, kmToMeters, metersToKm, solarMassesToKg, teslaToGauss } from "../utils/units";

export interface ParameterControlsProps {
  pulsar: Pulsar;
  onParamsChange: () => void;
  onWavelengthModeChange: (mode: WavelengthMode) => void;
}

function LinearSlider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  const { label, value, min, max, step, unit, onChange, format } = props;
  return (
    <label className="control-row">
      <span className="control-label">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="control-readout">
        {format ? format(value) : value.toFixed(3)} {unit}
      </span>
    </label>
  );
}

function LogSlider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  steps?: number;
}) {
  const { label, value, min, max, unit, onChange, format, steps = 1000 } = props;
  const logMin = Math.log10(min);
  const logMax = Math.log10(max);
  const sliderValue = ((Math.log10(Math.max(min, value)) - logMin) / (logMax - logMin)) * steps;

  return (
    <label className="control-row">
      <span className="control-label">{label}</span>
      <input
        type="range"
        min={0}
        max={steps}
        step={1}
        value={Number.isFinite(sliderValue) ? sliderValue : 0}
        onChange={(e) => {
          const frac = Number(e.target.value) / steps;
          const logVal = logMin + frac * (logMax - logMin);
          onChange(10 ** logVal);
        }}
      />
      <span className="control-readout">
        {format ? format(value) : value.toExponential(3)} {unit}
      </span>
    </label>
  );
}

/**
 * Physical Parameters tab: unit-aware sliders for the full set of neutron
 * star / rotation / magnetic / beam inputs, plus a live plausibility
 * validation banner driven by validateNeutronStarStructure/validateRotation.
 */
export function ParameterControls({ pulsar, onParamsChange, onWavelengthModeChange }: ParameterControlsProps) {
  const p = pulsar.params;

  const structureMessages = validateNeutronStarStructure(pulsar.star);
  const rotationMessages = validateRotation(pulsar.rotation);
  const allMessages = [...structureMessages, ...rotationMessages];

  const set = (mutator: () => void) => {
    mutator();
    pulsar.recompute();
    onParamsChange();
  };

  return (
    <div className="parameter-controls">
      {allMessages.length > 0 && (
        <div className="validation-banner" role="alert">
          {allMessages.map((m) => (
            <div key={m.code} className={`validation-message validation-${m.severity}`}>
              <strong>{m.severity.toUpperCase()}:</strong> {m.message}
            </div>
          ))}
        </div>
      )}

      <LinearSlider
        label="Mass"
        min={0.8}
        max={2.35}
        step={0.001}
        unit="M_sun"
        value={kgToSolarMasses(p.massKg)}
        format={(v) => v.toFixed(3)}
        onChange={(v) => set(() => (p.massKg = solarMassesToKg(v)))}
      />

      <LinearSlider
        label="Radius"
        min={8.5}
        max={16}
        step={0.01}
        unit="km"
        value={metersToKm(p.radiusM)}
        format={(v) => v.toFixed(2)}
        onChange={(v) => set(() => (p.radiusM = kmToMeters(v)))}
      />

      <LogSlider
        label="Rotation Period"
        min={0.0012}
        max={5.0}
        unit="s"
        value={p.periodS}
        format={(v) => (v < 0.01 ? `${(v * 1000).toFixed(4)} ms` : v.toFixed(4))}
        onChange={(v) => set(() => (p.periodS = v))}
      />

      <LogSlider
        label="Equatorial B-field"
        min={1e7}
        max={1e15}
        unit="G"
        value={teslaToGauss(p.equatorialSurfaceFieldT)}
        format={(v) => `${v.toExponential(2)} (B_pol ${(v * 2).toExponential(2)})`}
        onChange={(v) => set(() => (p.equatorialSurfaceFieldT = gaussToTesla(v)))}
      />

      <LinearSlider
        label="Magnetic Inclination α"
        min={0}
        max={90}
        step={0.5}
        unit="deg"
        value={(p.magneticInclinationRad * 180) / Math.PI}
        format={(v) => v.toFixed(1)}
        onChange={(v) => set(() => (p.magneticInclinationRad = (v * Math.PI) / 180))}
      />

      <LogSlider
        label="Surface Temperature"
        min={5e4}
        max={5e6}
        unit="K"
        value={p.surfaceTempK}
        format={(v) => v.toExponential(2)}
        onChange={(v) => set(() => (p.surfaceTempK = v))}
      />

      <LinearSlider
        label="Beam Half-Opening Angle (HWHM) ρ"
        min={3}
        max={35}
        step={0.1}
        unit="deg"
        value={(p.beam.hwhmRad * 180) / Math.PI}
        format={(v) => v.toFixed(1)}
        onChange={(v) => set(() => (p.beam.hwhmRad = (v * Math.PI) / 180))}
      />

      <label className="control-row">
        <span className="control-label">Beam Profile</span>
        <select
          value={p.beam.type}
          onChange={(e) => set(() => (p.beam.type = e.target.value as BeamProfileType))}
        >
          <option value="gaussian">Gaussian</option>
          <option value="core-cone">Core-Cone</option>
        </select>
      </label>

      <label className="control-row">
        <span className="control-label">Wavelength Visualization Mode</span>
        <select value={pulsar.wavelengthMode} onChange={(e) => onWavelengthModeChange(e.target.value as WavelengthMode)}>
          <option value="radio">Radio (nonthermal, coherent)</option>
          <option value="xray">X-ray (nonthermal, high-energy)</option>
          <option value="thermal">Thermal (blackbody surface)</option>
          <option value="composite">Composite (thermal + nonthermal)</option>
        </select>
      </label>
      <p className="control-help">
        Thermal emission is blackbody radiation from the cooling surface (Stefan-Boltzmann); radio/X-ray
        nonthermal emission originates in the magnetosphere and is not a blackbody process.
      </p>
    </div>
  );
}

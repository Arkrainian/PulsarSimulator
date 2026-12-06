import { useState } from "react";
import { Pause, Play, Maximize, RotateCcw, Eye, EyeOff } from "lucide-react";

import { Pulsar } from "../simulation/Pulsar";
import type { PulsarScene } from "../rendering/PulsarScene";
import type { CameraPresetId, VisualOptions } from "../rendering/types";
import type { WavelengthMode } from "../simulation/EmissionModel";
import type { UnitSystem } from "../utils/units";
import type { DashboardTab, HudMode } from "./automationApi";

import { SimulationViewport, type FrameInfo } from "./SimulationViewport";
import { PulseGraph } from "./PulseGraph";
import { ParameterControls } from "./ParameterControls";
import { ObserverPanel } from "./ObserverPanel";
import { RelativityPanel } from "./RelativityPanel";
import { ScientificPanel } from "./ScientificPanel";
import { PresetLibrary } from "./PresetLibrary";

export interface DashboardProps {
  pulsar: Pulsar;
  version: number;
  visualOptions: VisualOptions;
  activeTab: DashboardTab;
  hudMode: HudMode;
  pulseDockVisible: boolean;
  unitSystem: UnitSystem;
  activePresetId: string | null;
  timeScale: number;
  paused: boolean;
  onParamsChange: () => void;
  onVisualOptionsChange: (partial: Partial<VisualOptions>) => void;
  onActiveTabChange: (tab: DashboardTab) => void;
  onHudModeChange: (mode: HudMode) => void;
  onPulseDockVisibleChange: (visible: boolean) => void;
  onUnitSystemChange: (unit: UnitSystem) => void;
  onLoadPreset: (id: string) => void;
  onTimeScaleChange: (scale: number) => void;
  onPausedChange: (paused: boolean) => void;
  onRelativityChange: (enabled: boolean) => void;
  onWavelengthModeChange: (mode: WavelengthMode) => void;
  onStochasticChange: (opts: { enabled?: boolean; jitter?: number; nullProb?: number }) => void;
  onCameraPreset: (preset: CameraPresetId) => void;
  onSceneReady: (scene: PulsarScene | null) => void;
  onFrame: (info: FrameInfo) => void;
  onReset: () => void;
}

const TABS: Array<{ id: DashboardTab; label: string }> = [
  { id: "parameters", label: "Parameters" },
  { id: "observer", label: "Observer" },
  { id: "pulse", label: "Pulse" },
  { id: "relativity", label: "Relativity" },
  { id: "data", label: "Data" },
  { id: "presets", label: "Presets" },
  { id: "layers", label: "Layers" },
];

const SPEED_PILLS = [0.001, 0.01, 0.1, 1, 5];

const CAMERA_PRESETS: Array<{ id: CameraPresetId; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "surface", label: "Surface" },
  { id: "polar", label: "Polar" },
  { id: "equatorial", label: "Equatorial" },
  { id: "observer", label: "Observer" },
  { id: "relativity", label: "Relativity" },
  { id: "magnetosphere", label: "Magnetosphere" },
];

function LayersPanel({
  visualOptions,
  onVisualOptionsChange,
}: {
  visualOptions: VisualOptions;
  onVisualOptionsChange: (partial: Partial<VisualOptions>) => void;
}) {
  const toggles: Array<{ key: keyof VisualOptions; label: string }> = [
    { key: "showMagneticField", label: "Magnetic Field Lines" },
    { key: "showBeams", label: "Emission Beams" },
    { key: "showRotationAxis", label: "Rotation Axis" },
    { key: "showMagneticAxis", label: "Magnetic Axis" },
    { key: "showObserver", label: "Observer Marker" },
    { key: "showCoordinateAxes", label: "Coordinate Axes" },
    { key: "showDistanceRings", label: "Distance Rings" },
    { key: "showSurfaceGrid", label: "Surface Grid" },
    { key: "showSpacetimeGrid", label: "Spacetime Embedding" },
    { key: "showPhotonGeodesics", label: "Photon Geodesics" },
    { key: "showLightCylinder", label: "Light Cylinder" },
    { key: "showAnnotations", label: "Scientific Annotations" },
    { key: "showRedshiftTint", label: "Redshift Cooling Tint" },
  ];
  return (
    <div className="layers-panel">
      {toggles.map((t) => (
        <label key={t.key} className="control-row">
          <span className="control-label">{t.label}</span>
          <input
            type="checkbox"
            checked={Boolean(visualOptions[t.key])}
            onChange={(e) => onVisualOptionsChange({ [t.key]: e.target.checked } as Partial<VisualOptions>)}
          />
        </label>
      ))}
      <label className="control-row">
        <span className="control-label">Field Line Density</span>
        <input
          type="range"
          min={1}
          max={3}
          step={1}
          value={visualOptions.fieldLineDensity}
          onChange={(e) => onVisualOptionsChange({ fieldLineDensity: Number(e.target.value) })}
        />
        <span className="control-readout">{visualOptions.fieldLineDensity}</span>
      </label>
    </div>
  );
}

/** Top-level observatory-grade dashboard layout: viewport, collapsible inspector drawer, bottom dock, pulse dock. */
export function Dashboard(props: DashboardProps) {
  const {
    pulsar,
    visualOptions,
    activeTab,
    hudMode,
    pulseDockVisible,
    unitSystem,
    activePresetId,
    timeScale,
    paused,
  } = props;

  const [drawerCollapsed, setDrawerCollapsed] = useState(false);
  const [pulseGraphMode, setPulseGraphMode] = useState<"timeseries" | "folded">("timeseries");

  const activePresetName = pulsarPresetName(activePresetId);

  return (
    <div className={`dashboard hud-${hudMode}`}>
      <div className="dashboard-main">
        <SimulationViewport
          pulsar={pulsar}
          visualOptions={visualOptions}
          activePulsarName={activePresetName}
          hudMode={hudMode}
          onFrame={props.onFrame}
          onSceneReady={props.onSceneReady}
        />

        {pulseDockVisible && hudMode !== "clean" && (
          <div className="pulse-dock">
            <div className="pulse-dock-header">
              <span>Live Oscilloscope</span>
              <button type="button" onClick={() => props.onPulseDockVisibleChange(false)}>
                <EyeOff size={14} />
              </button>
            </div>
            <PulseGraph pulsar={pulsar} mode="timeseries" compact />
          </div>
        )}
        {!pulseDockVisible && hudMode !== "clean" && (
          <button type="button" className="pulse-dock-restore" onClick={() => props.onPulseDockVisibleChange(true)}>
            <Eye size={14} /> Oscilloscope
          </button>
        )}
      </div>

      {hudMode === "full" && (
        <div className={`inspector-drawer ${drawerCollapsed ? "inspector-drawer-collapsed" : ""}`}>
          <button type="button" className="drawer-collapse-toggle" onClick={() => setDrawerCollapsed((c) => !c)}>
            {drawerCollapsed ? "«" : "»"}
          </button>
          {!drawerCollapsed && (
            <>
              <div className="tab-strip">
                {TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={tab.id === activeTab ? "tab-active" : ""}
                    onClick={() => props.onActiveTabChange(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="tab-panel">
                {activeTab === "parameters" && (
                  <ParameterControls
                    pulsar={pulsar}
                    onParamsChange={props.onParamsChange}
                    onWavelengthModeChange={props.onWavelengthModeChange}
                  />
                )}
                {activeTab === "observer" && (
                  <ObserverPanel
                    pulsar={pulsar}
                    unitSystem={unitSystem}
                    onParamsChange={props.onParamsChange}
                    onStochasticChange={props.onStochasticChange}
                  />
                )}
                {activeTab === "pulse" && (
                  <div className="pulse-analysis-tab">
                    <div className="pulse-graph-mode-toggle">
                      <button
                        type="button"
                        className={pulseGraphMode === "timeseries" ? "tab-active" : ""}
                        onClick={() => setPulseGraphMode("timeseries")}
                      >
                        Live Time-Series
                      </button>
                      <button
                        type="button"
                        className={pulseGraphMode === "folded" ? "tab-active" : ""}
                        onClick={() => setPulseGraphMode("folded")}
                      >
                        Phase-Folded Profile
                      </button>
                    </div>
                    <PulseGraph pulsar={pulsar} mode={pulseGraphMode} />
                  </div>
                )}
                {activeTab === "relativity" && (
                  <RelativityPanel
                    pulsar={pulsar}
                    visualOptions={visualOptions}
                    onRelativityChange={props.onRelativityChange}
                    onVisualOptionsChange={props.onVisualOptionsChange}
                  />
                )}
                {activeTab === "data" && (
                  <ScientificPanel pulsar={pulsar} unitSystem={unitSystem} onUnitSystemChange={props.onUnitSystemChange} />
                )}
                {activeTab === "presets" && (
                  <PresetLibrary activePresetId={activePresetId} onLoadPreset={props.onLoadPreset} />
                )}
                {activeTab === "layers" && (
                  <LayersPanel visualOptions={visualOptions} onVisualOptionsChange={props.onVisualOptionsChange} />
                )}
              </div>
            </>
          )}
        </div>
      )}

      {hudMode !== "clean" && (
        <div className="bottom-dock">
          <button type="button" onClick={() => props.onPausedChange(!paused)} title="Play/Pause">
            {paused ? <Play size={16} /> : <Pause size={16} />}
          </button>
          <button type="button" onClick={props.onReset} title="Reset">
            <RotateCcw size={16} />
          </button>

          <div className="dock-group">
            <input
              type="range"
              min={-3}
              max={1}
              step={0.01}
              value={Math.log10(timeScale)}
              onChange={(e) => props.onTimeScaleChange(10 ** Number(e.target.value))}
            />
            <span className="control-readout">×{timeScale.toFixed(3)}</span>
            {SPEED_PILLS.map((s) => (
              <button key={s} type="button" onClick={() => props.onTimeScaleChange(s)}>
                {s}x
              </button>
            ))}
          </div>

          <div className="dock-group">
            {CAMERA_PRESETS.map((c) => (
              <button key={c.id} type="button" onClick={() => props.onCameraPreset(c.id)}>
                {c.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => document.documentElement.requestFullscreen?.()}
            title="Fullscreen"
          >
            <Maximize size={16} />
          </button>

          <button
            type="button"
            onClick={() => props.onHudModeChange(hudMode === "full" ? "clean" : "full")}
            title="Clean HUD (H)"
          >
            HUD
          </button>

          <select value={unitSystem} onChange={(e) => props.onUnitSystemChange(e.target.value as UnitSystem)}>
            <option value="SI">SI</option>
            <option value="ASTRO">ASTRO</option>
            <option value="CGS">CGS</option>
          </select>
        </div>
      )}
    </div>
  );
}

function pulsarPresetName(id: string | null): string {
  if (!id) return "Custom";
  const names: Record<string, string> = {
    "b1919+21": "PSR B1919+21",
    crab: "Crab Pulsar",
    vela: "Vela Pulsar",
    "j1748-2446ad": "PSR J1748-2446ad",
    "j0740+6620": "PSR J0740+6620",
    "b1913+16": "PSR B1913+16",
  };
  return names[id] ?? id;
}

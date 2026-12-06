import { useEffect, useRef, useState } from "react";
import { Vector3 } from "three";

import { Pulsar, type PulsarInputParams } from "./simulation/Pulsar";
import type { PulsarScene } from "./rendering/PulsarScene";
import { DEFAULT_VISUAL_OPTIONS, type CameraPresetId, type VisualOptions } from "./rendering/types";
import type { WavelengthMode } from "./simulation/EmissionModel";
import type { UnitSystem } from "./utils/units";
import { pulsarPresets } from "./data/pulsarPresets";
import { Dashboard } from "./ui/Dashboard";
import { attachPulsarApi, detachPulsarApi, type DashboardTab, type HudMode, type PulsarApi } from "./ui/automationApi";
import type { FrameInfo } from "./ui/SimulationViewport";

const DEFAULT_PRESET = pulsarPresets[0]!;

function buildInitialParams(): PulsarInputParams {
  const p = DEFAULT_PRESET.parameters;
  return {
    massKg: p.massKg,
    radiusM: p.radiusM,
    surfaceTempK: p.surfaceTempK,
    periodS: p.periodS,
    equatorialSurfaceFieldT: p.equatorialSurfaceFieldT,
    magneticInclinationRad: p.magneticInclinationRad,
    observerZetaRad: p.magneticInclinationRad,
    observerPhiObsRad: 0,
    observerDistanceM: p.observerDistanceM,
    beam: { type: "gaussian", hwhmRad: (10 * Math.PI) / 180 },
    observedPeriodDerivative: DEFAULT_PRESET.observedPeriodDerivative,
  };
}

function App() {
  const pulsarRef = useRef<Pulsar>(new Pulsar(buildInitialParams()));
  const sceneRef = useRef<PulsarScene | null>(null);
  const [version, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);

  const [visualOptions, setVisualOptionsState] = useState<VisualOptions>({
    ...DEFAULT_VISUAL_OPTIONS,
    cameraPreset: "overview",
  });
  const [activeTab, setActiveTab] = useState<DashboardTab>("parameters");
  const [hudMode, setHudMode] = useState<HudMode>("full");
  const [pulseDockVisible, setPulseDockVisible] = useState(true);
  const [unitSystem, setUnitSystem] = useState<UnitSystem>("ASTRO");
  const [activePresetId, setActivePresetId] = useState<string | null>(DEFAULT_PRESET.id);
  const [timeScale, setTimeScaleState] = useState(DEFAULT_PRESET.parameters.timeScale);
  const [paused, setPausedState] = useState(false);

  useEffect(() => {
    pulsarRef.current.timeScale = timeScale;
  }, [timeScale]);
  useEffect(() => {
    pulsarRef.current.paused = paused;
  }, [paused]);

  const setVisualOptions = (partial: Partial<VisualOptions>) => {
    setVisualOptionsState((prev) => ({ ...prev, ...partial }));
  };

  const setRelativity = (enabled: boolean) => {
    pulsarRef.current.relativityEnabled = enabled;
    pulsarRef.current.recompute();
    bump();
  };

  const setWavelengthMode = (mode: WavelengthMode) => {
    pulsarRef.current.wavelengthMode = mode;
    bump();
  };

  const updateStochastic = (opts: { enabled?: boolean; jitter?: number; nullProb?: number }) => {
    const pulsar = pulsarRef.current;
    if (opts.enabled !== undefined) pulsar.stochasticEnabled = opts.enabled;
    if (opts.jitter !== undefined) pulsar.stochasticJitter = opts.jitter;
    if (opts.nullProb !== undefined) pulsar.stochasticNullProb = opts.nullProb;
    bump();
  };

  const loadPreset = (id: string) => {
    const preset = pulsarPresets.find((p) => p.id === id);
    if (!preset) return;
    const pulsar = pulsarRef.current;
    const pp = preset.parameters;
    pulsar.params = {
      ...pulsar.params,
      massKg: pp.massKg,
      radiusM: pp.radiusM,
      surfaceTempK: pp.surfaceTempK,
      periodS: pp.periodS,
      equatorialSurfaceFieldT: pp.equatorialSurfaceFieldT,
      magneticInclinationRad: pp.magneticInclinationRad,
      observerZetaRad: pp.magneticInclinationRad,
      observerDistanceM: pp.observerDistanceM,
      observedPeriodDerivative: preset.observedPeriodDerivative,
    };
    pulsar.recompute();
    pulsar.timeScale = pp.timeScale;
    setTimeScaleState(pp.timeScale);
    setActivePresetId(id);
    bump();
  };

  const setCameraPreset = (preset: CameraPresetId) => {
    if (preset === "relativity") {
      setVisualOptions({ cameraPreset: preset, showSpacetimeGrid: true, showPhotonGeodesics: true });
    } else {
      setVisualOptions({ cameraPreset: preset });
    }
  };

  const handleActiveTabChange = (tab: DashboardTab) => {
    if (tab === "relativity") {
      setVisualOptions({ showSpacetimeGrid: true, showPhotonGeodesics: true });
    }
    setActiveTab(tab);
  };

  const handleReset = () => {
    const pulsar = pulsarRef.current;
    pulsar.tSimS = 0;
    pulsar.phiRad = 0;
    pulsar.timeSeries.length = 0;
    bump();
  };

  const [frameInfo, setFrameInfo] = useState<FrameInfo>({ fps: 0, phiRad: 0, tSimS: 0, intensity: 0 });

  useEffect(() => {
    const api: PulsarApi = {
      loadPreset,
      setParams: (partial) => {
        pulsarRef.current.params = { ...pulsarRef.current.params, ...partial };
        pulsarRef.current.recompute();
        bump();
      },
      setVisualOptions,
      setRelativity,
      setWavelengthMode,
      setStochastic: (enabled) => updateStochastic({ enabled }),
      setTimeScale: (scale) => setTimeScaleState(scale),
      setPaused: (p) => setPausedState(p),
      setPhase: (phiRad) => {
        pulsarRef.current.phiRad = phiRad;
        bump();
      },
      setActiveTab: (tab) => handleActiveTabChange(tab),
      setHudMode: (mode) => setHudMode(mode),
      setShowAnnotations: (show) => setVisualOptions({ showAnnotations: show }),
      setPulseDockVisible: (visible) => setPulseDockVisible(visible),
      setUnitSystem: (unit) => setUnitSystem(unit),
      flyCamera: (pos, target, durationMs) => {
        sceneRef.current?.cameraController.flyTo(
          new Vector3(pos[0], pos[1], pos[2]),
          new Vector3(target[0], target[1], target[2]),
          durationMs ?? 1000,
        );
      },
      setCameraPreset: (preset) => setCameraPreset(preset),
      orbitCamera: (dAzimuth, dElevation) => {
        sceneRef.current?.cameraController.orbitStep(dAzimuth, dElevation);
      },
      getState: () => ({
        params: pulsarRef.current.params,
        visualOptions,
        relativityEnabled: pulsarRef.current.relativityEnabled,
        wavelengthMode: pulsarRef.current.wavelengthMode,
        stochasticEnabled: pulsarRef.current.stochasticEnabled,
        timeScale: pulsarRef.current.timeScale,
        paused: pulsarRef.current.paused,
        phiRad: pulsarRef.current.phiRad,
        tSimS: pulsarRef.current.tSimS,
        fps: frameInfo.fps,
        intensity: frameInfo.intensity,
        activeTab,
        hudMode,
        pulseDockVisible,
        unitSystem,
      }),
    };
    attachPulsarApi(api);
    return () => detachPulsarApi();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visualOptions, activeTab, hudMode, pulseDockVisible, unitSystem, frameInfo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "h" || e.key === "H") {
        setHudMode((m) => (m === "full" ? "clean" : "full"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <Dashboard
      pulsar={pulsarRef.current}
      version={version}
      visualOptions={visualOptions}
      activeTab={activeTab}
      hudMode={hudMode}
      pulseDockVisible={pulseDockVisible}
      unitSystem={unitSystem}
      activePresetId={activePresetId}
      timeScale={timeScale}
      paused={paused}
      onParamsChange={bump}
      onVisualOptionsChange={setVisualOptions}
      onActiveTabChange={handleActiveTabChange}
      onHudModeChange={setHudMode}
      onPulseDockVisibleChange={setPulseDockVisible}
      onUnitSystemChange={setUnitSystem}
      onLoadPreset={loadPreset}
      onTimeScaleChange={setTimeScaleState}
      onPausedChange={setPausedState}
      onRelativityChange={setRelativity}
      onWavelengthModeChange={setWavelengthMode}
      onStochasticChange={updateStochastic}
      onCameraPreset={setCameraPreset}
      onSceneReady={(scene) => {
        sceneRef.current = scene;
      }}
      onFrame={setFrameInfo}
      onReset={handleReset}
    />
  );
}

export default App;

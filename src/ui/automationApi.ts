import type { PulsarInputParams } from "../simulation/Pulsar";
import type { WavelengthMode } from "../simulation/EmissionModel";
import type { CameraPresetId, VisualOptions } from "../rendering/types";
import type { UnitSystem } from "../utils/units";

export type DashboardTab =
  | "parameters"
  | "observer"
  | "pulse"
  | "relativity"
  | "data"
  | "presets"
  | "layers";

export type HudMode = "full" | "minimal" | "clean";

export interface PulsarApiStateSnapshot {
  params: PulsarInputParams;
  visualOptions: VisualOptions;
  relativityEnabled: boolean;
  wavelengthMode: WavelengthMode;
  stochasticEnabled: boolean;
  timeScale: number;
  paused: boolean;
  phiRad: number;
  tSimS: number;
  fps: number;
  intensity: number;
  activeTab: DashboardTab;
  hudMode: HudMode;
  pulseDockVisible: boolean;
  unitSystem: UnitSystem;
}

/**
 * Typed automation surface exposed at window.__PULSAR_API__ for Playwright
 * E2E tests and deterministic documentary scene recording. Every setter is
 * synchronous and side-effects the live React/Pulsar state immediately.
 */
export interface PulsarApi {
  loadPreset(id: string): void;
  setParams(partial: Partial<PulsarInputParams>): void;
  setVisualOptions(partial: Partial<VisualOptions>): void;
  setRelativity(enabled: boolean): void;
  setWavelengthMode(mode: WavelengthMode): void;
  setStochastic(enabled: boolean): void;
  setTimeScale(scale: number): void;
  setPaused(paused: boolean): void;
  setPhase(phiRad: number): void;
  setActiveTab(tab: DashboardTab): void;
  setHudMode(mode: HudMode): void;
  setShowAnnotations(show: boolean): void;
  setPulseDockVisible(visible: boolean): void;
  setUnitSystem(unit: UnitSystem): void;
  flyCamera(pos: [number, number, number], target: [number, number, number], durationMs?: number): void;
  setCameraPreset(preset: CameraPresetId, durationMs?: number): void;
  orbitCamera(dAzimuth: number, dElevation: number): void;
  getState(): PulsarApiStateSnapshot;
}

declare global {
  interface Window {
    __PULSAR_API__?: PulsarApi;
  }
}

export function attachPulsarApi(api: PulsarApi): void {
  if (typeof window !== "undefined") {
    window.__PULSAR_API__ = api;
  }
}

export function detachPulsarApi(): void {
  if (typeof window !== "undefined") {
    delete window.__PULSAR_API__;
  }
}

import { useEffect, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";

import { Pulsar } from "../simulation/Pulsar";
import { PulsarScene, type AnnotationScreenPosition } from "../rendering/PulsarScene";
import type { VisualOptions } from "../rendering/types";
import type { WavelengthMode } from "../simulation/EmissionModel";

const WAVELENGTH_BADGE_TEXT: Record<WavelengthMode, string> = {
  radio: "RADIO EMISSION MODE — False-color visualization of nonthermal coherent magnetospheric radiation (invisible to human eye)",
  xray: "X-RAY EMISSION MODE — False-color visualization of nonthermal/thermal high-energy radiation (invisible to human eye)",
  thermal: "THERMAL EMISSION MODE — False-color visualization of blackbody surface radiation scaled to surface temperature",
  composite: "COMPOSITE MODE — False-color blend of thermal surface emission and nonthermal beamed radiation",
};

export interface FrameInfo {
  fps: number;
  phiRad: number;
  tSimS: number;
  intensity: number;
}

export interface SimulationViewportProps {
  pulsar: Pulsar;
  visualOptions: VisualOptions;
  activePulsarName: string;
  hudMode: "full" | "minimal" | "clean";
  onFrame?: (info: FrameInfo) => void;
  onSceneReady?: (scene: PulsarScene | null) => void;
}

/** Fixed annotation label set, matching PulsarScene.getAnnotationScreenPositions() order. */
const ANNOTATION_LABELS = [
  "Spin Axis",
  "Magnetic Axis",
  "Polar Cap",
  "Observer",
  "Light Cylinder",
  "Schwarzschild Radius",
] as const;

/**
 * Hosts the Three.js PulsarScene in a responsive container, drives the
 * requestAnimationFrame simulation+render loop, and overlays 2D screen-space
 * scientific annotations, a wavelength-mode badge, and a telemetry chip.
 * Falls back to a static message if a WebGL2 context cannot be created
 * (e.g. inside jsdom unit tests).
 */
export function SimulationViewport({
  pulsar,
  visualOptions,
  activePulsarName,
  hudMode,
  onFrame,
  onSceneReady,
}: SimulationViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<PulsarScene | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [telemetry, setTelemetry] = useState({ fps: 0, tSimS: 0, phiRad: 0 });
  const annotationPillRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const visualOptionsRef = useRef(visualOptions);
  visualOptionsRef.current = visualOptions;
  const hudModeRef = useRef(hudMode);
  hudModeRef.current = hudMode;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let scene: PulsarScene | null = null;
    try {
      scene = new PulsarScene(container);
    } catch {
      setWebglFailed(true);
      onSceneReady?.(null);
      return;
    }

    sceneRef.current = scene;
    onSceneReady?.(scene);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || !scene) return;
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) scene.resize(width, height);
    });
    resizeObserver.observe(container);

    let lastMs = performance.now();
    let rafId = 0;
    let frameCounter = 0;

    const loop = () => {
      const nowMs = performance.now();
      const dtRealS = Math.min(0.25, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      pulsar.step(dtRealS);
      scene?.update(dtRealS, pulsar, visualOptionsRef.current);

      // Pixel-locked 60 FPS annotation pill placement, written directly to
      // the DOM via refs -- zero React setState lag.
      if (scene && hudModeRef.current !== "clean") {
        if (visualOptionsRef.current.showAnnotations) {
          const positions: AnnotationScreenPosition[] = scene.getAnnotationScreenPositions(pulsar);
          for (const pos of positions) {
            const el = annotationPillRefs.current[pos.label];
            if (!el) continue;
            el.style.transform = `translate3d(${pos.x - 4}px, ${pos.y - 4}px, 0)`;
            el.style.display = pos.visible ? "flex" : "none";
          }
        } else {
          for (const label of ANNOTATION_LABELS) {
            const el = annotationPillRefs.current[label];
            if (el) el.style.display = "none";
          }
        }
      }

      frameCounter += 1;
      if (frameCounter % 3 === 0 && scene) {
        const info: FrameInfo = {
          fps: scene.fps,
          phiRad: pulsar.phiRad,
          tSimS: pulsar.tSimS,
          intensity: pulsar.intensityAtPhase(pulsar.phiRad),
        };
        setTelemetry({ fps: info.fps, tSimS: info.tSimS, phiRad: info.phiRad });
        onFrame?.(info);
      }

      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      scene?.dispose();
      sceneRef.current = null;
      onSceneReady?.(null);
    };
    // Scene lifecycle is tied to mount only; pulsar/visualOptions are read via refs/live object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pulsar]);

  if (webglFailed) {
    return (
      <div className="viewport-fallback" role="status">
        <AlertTriangle size={28} strokeWidth={1.5} />
        <p>3D WebGL visualization unavailable in this environment.</p>
        <p className="viewport-fallback-sub">Simulation physics and UI remain fully functional.</p>
      </div>
    );
  }

  const hudClean = hudMode === "clean";

  return (
    <div className="simulation-viewport" ref={containerRef}>
      {!hudClean && (
        <div className="viewport-badge-topleft">{WAVELENGTH_BADGE_TEXT[pulsar.wavelengthMode]}</div>
      )}

      {!hudClean && (
        <div className="viewport-chip-topright">
          <span>FPS {telemetry.fps.toFixed(0)}</span>
          <span>T {telemetry.tSimS.toFixed(3)}s</span>
          <span>Phase {((telemetry.phiRad * 180) / Math.PI).toFixed(1)}°</span>
          <span>×{pulsar.timeScale}</span>
          <span>{activePulsarName}</span>
          <span className={pulsar.relativityEnabled ? "chip-on" : "chip-off"}>
            GR {pulsar.relativityEnabled ? "ON" : "OFF"}
          </span>
        </div>
      )}

      {!hudClean &&
        ANNOTATION_LABELS.map((label) => (
          <div
            key={label}
            ref={(el) => {
              annotationPillRefs.current[label] = el;
            }}
            className="viewport-annotation"
            style={{ left: 0, top: 0, display: "none" }}
          >
            <span className="viewport-annotation-dot" />
            <span className="viewport-annotation-pill">{label}</span>
          </div>
        ))}
    </div>
  );
}

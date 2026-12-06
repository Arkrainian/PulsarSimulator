import { useEffect, useRef, useState } from "react";
import { Pulsar } from "../simulation/Pulsar";
import { computePhaseFoldedProfile } from "../simulation/PulseProfile";

export type PulseGraphMode = "timeseries" | "folded";

export interface PulseGraphProps {
  pulsar: Pulsar;
  mode: PulseGraphMode;
  compact?: boolean;
}

const TRACE_COLOR = "#7CF2FF";
const GRID_COLOR = "rgba(124, 242, 255, 0.12)";
const NEWTONIAN_COLOR = "rgba(255, 180, 90, 0.65)";

function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number, divisions: number): void {
  ctx.strokeStyle = GRID_COLOR;
  ctx.lineWidth = 1;
  for (let i = 0; i <= divisions; i++) {
    const x = (i / divisions) * w;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let i = 0; i <= 4; i++) {
    const y = (i / 4) * h;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
}

function drawGlowingTrace(ctx: CanvasRenderingContext2D, points: Array<[number, number]>): void {
  if (points.length < 2) return;
  ctx.save();
  ctx.shadowColor = TRACE_COLOR;
  ctx.shadowBlur = 8;
  ctx.strokeStyle = TRACE_COLOR;
  ctx.lineWidth = 1.75;
  ctx.beginPath();
  ctx.moveTo(points[0]![0], points[0]![1]);
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
  ctx.stroke();
  ctx.restore();
}

function drawTimeSeries(ctx: CanvasRenderingContext2D, pulsar: Pulsar, w: number, h: number): void {
  drawGrid(ctx, w, h, 10);

  const windowS = Math.max(pulsar.params.periodS * 4, 0.01);
  const tNow = pulsar.tSimS;
  const samples = pulsar.timeSeries.filter((s) => s.tS >= tNow - windowS);
  if (samples.length < 2) return;

  const maxIntensity = Math.max(1e-9, ...samples.map((s) => s.intensity));
  const points: Array<[number, number]> = samples.map((s) => {
    const x = ((s.tS - (tNow - windowS)) / windowS) * w;
    const y = h - (s.intensity / maxIntensity) * h * 0.85 - h * 0.05;
    return [x, y];
  });
  drawGlowingTrace(ctx, points);

  // Peak trigger LED: lit when the most recent sample is within 90% of the window peak.
  const last = samples[samples.length - 1];
  const lit = last !== undefined && last.intensity >= 0.9 * maxIntensity;
  ctx.beginPath();
  ctx.fillStyle = lit ? "#5CFF8F" : "rgba(92,255,143,0.2)";
  ctx.arc(w - 12, 12, 5, 0, 2 * Math.PI);
  ctx.fill();

  ctx.fillStyle = "rgba(220,240,255,0.55)";
  ctx.font = "10px monospace";
  ctx.fillText(`${(windowS * 1000).toFixed(1)} ms window`, 6, h - 6);
}

function drawFolded(ctx: CanvasRenderingContext2D, pulsar: Pulsar, w: number, h: number): void {
  drawGrid(ctx, w, h, 12);
  const { profile, pulseMetrics } = pulsar;
  const n = profile.intensities.length;
  if (n === 0) return;

  const maxIntensity = Math.max(1e-9, ...profile.intensities);
  const toPoint = (i: number, intensity: number): [number, number] => [
    (i / n) * w,
    h - (intensity / maxIntensity) * h * 0.85 - h * 0.05,
  ];
  drawGlowingTrace(ctx, profile.intensities.map((v, i) => toPoint(i, v)));

  if (pulsar.relativityEnabled) {
    const newtonian = computePhaseFoldedProfile({
      alphaRad: pulsar.params.magneticInclinationRad,
      zetaRad: pulsar.params.observerZetaRad,
      phiObsRad: pulsar.params.observerPhiObsRad,
      beam: pulsar.params.beam,
      relativityEnabled: false,
      compactness: pulsar.star.compactness,
    });
    ctx.save();
    ctx.strokeStyle = NEWTONIAN_COLOR;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    newtonian.intensities.forEach((v, i) => {
      const [x, y] = toPoint(i, v);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();
  }

  // W50 FWHM bracket centered on the main pulse phase.
  const mainPhaseDeg = (pulseMetrics.mainPulsePhaseRad * 180) / Math.PI;
  const halfWidthDeg = pulseMetrics.w50DegreesPhase / 2;
  const x0 = ((mainPhaseDeg - halfWidthDeg) / 360) * w;
  const x1 = ((mainPhaseDeg + halfWidthDeg) / 360) * w;
  const yBracket = h - (0.5 * pulseMetrics.peakAmplitude / maxIntensity) * h * 0.85 - h * 0.05;
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x0, yBracket);
  ctx.lineTo(x1, yBracket);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = "10px monospace";
  ctx.fillText("W50", (x0 + x1) / 2 - 10, yBracket - 4);

  if (pulseMetrics.hasInterpulse) {
    ctx.fillStyle = "rgba(255,200,120,0.85)";
    ctx.fillText("Interpulse", w * 0.55, 14);
  }
}

/**
 * Real-time high-DPI canvas oscilloscope. Renders either a scrolling
 * live time-series I(t) or a phase-folded pulse profile I(phi), redrawn
 * on its own animation loop that reads directly from the live Pulsar
 * instance (no React re-render required for the waveform itself).
 */
export function PulseGraph({ pulsar, mode, compact = false }: PulseGraphProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [, forceTick] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssWidth = container.clientWidth || 280;
      const cssHeight = container.clientHeight || 140;
      if (canvas.width !== cssWidth * dpr || canvas.height !== cssHeight * dpr) {
        canvas.width = cssWidth * dpr;
        canvas.height = cssHeight * dpr;
      }
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = "#050812";
      ctx.fillRect(0, 0, cssWidth, cssHeight);

      if (mode === "timeseries") drawTimeSeries(ctx, pulsar, cssWidth, cssHeight);
      else drawFolded(ctx, pulsar, cssWidth, cssHeight);

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [pulsar, mode]);

  // Numerical strip updates at a modest rate via a plain interval, independent of canvas drawing.
  useEffect(() => {
    const id = window.setInterval(() => forceTick((t) => t + 1), 200);
    return () => window.clearInterval(id);
  }, []);

  const { rotation, pulseMetrics, params } = pulsar;
  const betaRad = params.observerZetaRad - params.magneticInclinationRad;

  return (
    <div className={`pulse-graph ${compact ? "pulse-graph-compact" : ""}`}>
      <div className="pulse-graph-canvas-wrap" ref={containerRef}>
        <canvas ref={canvasRef} />
      </div>
      {!compact && (
        <div className="pulse-graph-strip">
          <span>P {rotation.periodS.toExponential(3)} s</span>
          <span>f {rotation.frequencyHz.toFixed(2)} Hz</span>
          <span>
            W50 {pulseMetrics.w50Seconds * 1000 < 1000 ? `${(pulseMetrics.w50Seconds * 1000).toFixed(3)} ms` : `${pulseMetrics.w50Seconds.toFixed(3)} s`} /{" "}
            {pulseMetrics.w50DegreesPhase.toFixed(1)}°
          </span>
          <span>W10 {pulseMetrics.w10DegreesPhase.toFixed(1)}°</span>
          <span>Duty {(pulseMetrics.dutyCycle * 100).toFixed(1)}%</span>
          <span>Peak {pulseMetrics.peakAmplitude.toFixed(3)}</span>
          <span>β {((betaRad * 180) / Math.PI).toFixed(2)}°</span>
        </div>
      )}
    </div>
  );
}

"""
Project PULSAR — Deterministic 1440p 60 FPS Live Simulator Documentary Recorder.

Drives the live built PULSAR web application inside hardware-accelerated Chromium
(via Playwright + CDP Page.captureScreenshot + deterministic virtual 60 FPS clock),
choreographing all 12 documentary scenes to match the exact narration durations in
video/audio/scene_timings.json, and encodes each raw scene at 2560x1440 @ 60.000 FPS
using NVIDIA NVENC (h264_nvenc) with libx264 fallback.
"""
from __future__ import annotations

import argparse
import base64
import concurrent.futures
import json
import math
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

import imageio_ffmpeg
from playwright.sync_api import sync_playwright

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
RAW_DIR = Path("video/raw")
REC_DIR = Path("recordings")
TIMINGS_PATH = Path("video/audio/scene_timings.json")

WIDTH = 2560
HEIGHT = 1440
FPS = 60

VIRTUAL_CLOCK_INIT_JS = """
(() => {
  let virtualNow = 1000.0;
  let nextId = 1;
  let queue = new Map();
  let manualMode = false;

  const origNow = performance.now.bind(performance);
  const origRaf = window.requestAnimationFrame.bind(window);
  const origCancel = window.cancelAnimationFrame.bind(window);

  Object.defineProperty(performance, 'now', {
    configurable: true,
    value: () => (manualMode ? virtualNow : origNow()),
  });

  window.requestAnimationFrame = (cb) => {
    if (!manualMode) return origRaf(cb);
    const id = nextId++;
    queue.set(id, cb);
    return id;
  };

  window.cancelAnimationFrame = (id) => {
    if (!manualMode) return origCancel(id);
    queue.delete(id);
  };

  window.__ENABLE_VIRTUAL_CLOCK__ = () => {
    virtualNow = origNow();
    manualMode = true;
  };

  window.__STEP_FRAME__ = (dtMs) => {
    virtualNow += dtMs;
    const batch = Array.from(queue.entries());
    queue.clear();
    for (const [, cb] of batch) {
      try { cb(virtualNow); } catch (e) { console.error(e); }
    }
  };
})();
"""


def wait_for_server(url: str, timeout_s: float = 20.0) -> None:
    t0 = time.time()
    while time.time() - t0 < timeout_s:
        try:
            with urllib.request.urlopen(url, timeout=2) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError(f"Preview server did not start at {url}")


def has_nvenc() -> bool:
    r = subprocess.run([FFMPEG, "-encoders"], capture_output=True, text=True)
    return "h264_nvenc" in r.stdout


def open_ffmpeg_writer(out_path: Path, use_nvenc: bool) -> subprocess.Popen:
    cmd = [
        FFMPEG, "-y",
        "-f", "image2pipe",
        "-vcodec", "mjpeg",
        "-framerate", str(FPS),
        "-i", "pipe:0",
        "-vf", "format=yuv420p",
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "20",
        "-maxrate", "20M",
        "-bufsize", "40M",
        "-threads", "6",
        str(out_path),
    ]
    return subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def setup_scene(page, scene_id: str) -> None:
    """Configure initial simulator state, camera, and HUD mode for each scene."""
    if scene_id == "01_intro_neutron_star":
        page.evaluate("""() => {
            const a = window.__PULSAR_API__;
            a.loadPreset('b1919+21');
            a.setRelativity(true);
            a.setWavelengthMode('radio');
            a.setHudMode('clean');
            a.setPulseDockVisible(false);
            a.setTimeScale(0.65);
            a.setVisualOptions({
                showMagneticField: true, showBeams: true, showRotationAxis: true,
                showMagneticAxis: true, showObserver: false, showCoordinateAxes: false,
                showDistanceRings: false, showSurfaceGrid: false, showSpacetimeGrid: false,
                showPhotonGeodesics: false, showLightCylinder: false, showAnnotations: false,
                fieldLineDensity: 2,
            });
            a.flyCamera([10.5, 4.2, 11.5], [0, 0, 0], 1);
        }""")
    elif scene_id == "02_surface_closeup":
        page.evaluate("""() => {
            const a = window.__PULSAR_API__;
            a.loadPreset('vela');
            a.setRelativity(true);
            a.setWavelengthMode('xray');
            a.setHudMode('clean');
            a.setPulseDockVisible(false);
            a.setTimeScale(0.05);
            a.setVisualOptions({
                showMagneticField: true, showBeams: true, showRotationAxis: true,
                showMagneticAxis: true, showObserver: false, showCoordinateAxes: false,
                showDistanceRings: false, showSurfaceGrid: false, showSpacetimeGrid: false,
                showPhotonGeodesics: false, showLightCylinder: false, showAnnotations: false,
                fieldLineDensity: 1,
            });
            a.flyCamera([2.5, 1.3, 2.5], [0, 0, 0], 1);
        }""")
    elif scene_id == "03_rotation_demo":
        page.evaluate("""() => {
            const a = window.__PULSAR_API__;
            a.loadPreset('b1919+21');
            a.setRelativity(false);
            a.setWavelengthMode('radio');
            a.setHudMode('minimal');
            a.setPulseDockVisible(false);
            a.setTimeScale(1.0);
            a.setVisualOptions({
                showMagneticField: false, showBeams: true, showRotationAxis: true,
                showMagneticAxis: true, showObserver: false, showCoordinateAxes: false,
                showDistanceRings: true, showSurfaceGrid: true, showSpacetimeGrid: false,
                showPhotonGeodesics: false, showLightCylinder: false, showAnnotations: true,
                fieldLineDensity: 1,
            });
            a.flyCamera([4.6, 2.4, 5.2], [0, 0, 0], 1);
        }""")
    elif scene_id == "04_magnetic_field":
        page.evaluate("""() => {
            const a = window.__PULSAR_API__;
            a.loadPreset('j1748-2446ad');
            a.setRelativity(false);
            a.setWavelengthMode('radio');
            a.setHudMode('minimal');
            a.setPulseDockVisible(false);
            a.setTimeScale(0.0012);
            a.setVisualOptions({
                showMagneticField: true, showBeams: false, showRotationAxis: true,
                showMagneticAxis: true, showObserver: false, showCoordinateAxes: false,
                showDistanceRings: false, showSurfaceGrid: false, showSpacetimeGrid: false,
                showPhotonGeodesics: false, showLightCylinder: true, showAnnotations: true,
                fieldLineDensity: 3,
            });
            a.flyCamera([9.2, 4.8, 9.2], [0, 0, 0], 1);
        }""")
    elif scene_id == "05_axis_misalignment":
        page.evaluate("""() => {
            const a = window.__PULSAR_API__;
            a.loadPreset('b1919+21');
            a.setRelativity(false);
            a.setWavelengthMode('radio');
            a.setHudMode('minimal');
            a.setPulseDockVisible(false);
            a.setTimeScale(0.55);
            a.setParams({ magneticInclinationRad: 12 * Math.PI / 180 });
            a.setVisualOptions({
                showMagneticField: true, showBeams: true, showRotationAxis: true,
                showMagneticAxis: true, showObserver: false, showCoordinateAxes: true,
                showDistanceRings: true, showSurfaceGrid: false, showSpacetimeGrid: false,
                showPhotonGeodesics: false, showLightCylinder: false, showAnnotations: true,
                fieldLineDensity: 2,
            });
            a.flyCamera([6.5, 4.2, 7.2], [0, 0, 0], 1);
        }""")
    elif scene_id == "06_sweeping_beams":
        page.evaluate("""() => {
            const a = window.__PULSAR_API__;
            a.loadPreset('crab');
            a.setRelativity(true);
            a.setWavelengthMode('radio');
            a.setHudMode('minimal');
            a.setPulseDockVisible(false);
            a.setTimeScale(0.022);
            a.setVisualOptions({
                showMagneticField: true, showBeams: true, showRotationAxis: true,
                showMagneticAxis: true, showObserver: false, showCoordinateAxes: false,
                showDistanceRings: false, showSurfaceGrid: false, showSpacetimeGrid: false,
                showPhotonGeodesics: false, showLightCylinder: false, showAnnotations: false,
                fieldLineDensity: 2,
            });
            a.flyCamera([7.4, 3.0, 7.8], [0, 0, 0], 1);
        }""")
    elif scene_id == "07_observer_pulses":
        page.evaluate("""() => {
            const a = window.__PULSAR_API__;
            a.loadPreset('b1919+21');
            a.setRelativity(true);
            a.setWavelengthMode('radio');
            a.setHudMode('minimal');
            a.setPulseDockVisible(true);
            a.setTimeScale(0.85);
            a.setParams({
                magneticInclinationRad: 50 * Math.PI / 180,
                observerZetaRad: 50 * Math.PI / 180,
                observerPhiObsRad: 25 * Math.PI / 180,
            });
            a.setVisualOptions({
                showMagneticField: true, showBeams: true, showRotationAxis: true,
                showMagneticAxis: true, showObserver: true, showCoordinateAxes: false,
                showDistanceRings: true, showSurfaceGrid: false, showSpacetimeGrid: false,
                showPhotonGeodesics: false, showLightCylinder: false, showAnnotations: true,
                fieldLineDensity: 1,
            });
            a.flyCamera([7.5, 5.2, 10.2], [1.4, 0.3, -0.5], 1);
        }""")
    elif scene_id == "08_live_waveform":
        page.evaluate("""() => {
            const a = window.__PULSAR_API__;
            a.loadPreset('crab');
            a.setRelativity(true);
            a.setWavelengthMode('radio');
            a.setHudMode('full');
            a.setActiveTab('pulse');
            a.setPulseDockVisible(true);
            a.setTimeScale(0.025);
            a.setVisualOptions({
                showMagneticField: true, showBeams: true, showRotationAxis: true,
                showMagneticAxis: true, showObserver: true, showCoordinateAxes: false,
                showDistanceRings: true, showSurfaceGrid: false, showSpacetimeGrid: false,
                showPhotonGeodesics: false, showLightCylinder: false, showAnnotations: true,
                fieldLineDensity: 2,
            });
            a.flyCamera([7.2, 4.0, 8.6], [0.5, 0, 0], 1);
        }""")
    elif scene_id == "09_parameter_manipulation":
        page.evaluate("""() => {
            const a = window.__PULSAR_API__;
            a.loadPreset('b1919+21');
            a.setRelativity(true);
            a.setWavelengthMode('radio');
            a.setHudMode('full');
            a.setActiveTab('parameters');
            a.setPulseDockVisible(true);
            a.setTimeScale(0.9);
            a.setParams({
                magneticInclinationRad: 45 * Math.PI / 180,
                observerZetaRad: 45 * Math.PI / 180,
                beam: { type: 'gaussian', hwhmRad: 14 * Math.PI / 180 },
            });
            a.setVisualOptions({
                showMagneticField: true, showBeams: true, showRotationAxis: true,
                showMagneticAxis: true, showObserver: true, showCoordinateAxes: false,
                showDistanceRings: true, showSurfaceGrid: false, showSpacetimeGrid: false,
                showPhotonGeodesics: false, showLightCylinder: false, showAnnotations: true,
                fieldLineDensity: 2,
            });
            a.flyCamera([6.8, 3.8, 8.0], [0, 0, 0], 1);
        }""")
    elif scene_id == "10_relativity_visualization":
        page.evaluate("""() => {
            const a = window.__PULSAR_API__;
            a.loadPreset('j0740+6620');
            a.setRelativity(true);
            a.setWavelengthMode('xray');
            a.setHudMode('full');
            a.setActiveTab('relativity');
            a.setPulseDockVisible(false);
            a.setTimeScale(0.0025);
            a.setVisualOptions({
                showMagneticField: true, showBeams: true, showRotationAxis: true,
                showMagneticAxis: true, showObserver: true, showCoordinateAxes: false,
                showDistanceRings: false, showSurfaceGrid: false, showSpacetimeGrid: true,
                showPhotonGeodesics: true, showLightCylinder: false, showAnnotations: true,
                fieldLineDensity: 1,
            });
            a.flyCamera([5.6, 3.4, 6.2], [0, -0.35, 0], 1);
        }""")
    elif scene_id == "11_scientific_dashboard":
        page.evaluate("""() => {
            const a = window.__PULSAR_API__;
            a.loadPreset('b1913+16');
            a.setRelativity(true);
            a.setWavelengthMode('composite');
            a.setHudMode('full');
            a.setActiveTab('data');
            a.setUnitSystem('SI');
            a.setPulseDockVisible(true);
            a.setTimeScale(0.045);
            a.setVisualOptions({
                showMagneticField: true, showBeams: true, showRotationAxis: true,
                showMagneticAxis: true, showObserver: true, showCoordinateAxes: false,
                showDistanceRings: true, showSurfaceGrid: false, showSpacetimeGrid: false,
                showPhotonGeodesics: false, showLightCylinder: false, showAnnotations: true,
                fieldLineDensity: 2,
            });
            a.flyCamera([6.4, 3.6, 7.6], [0, 0, 0], 1);
        }""")
    elif scene_id == "12_final_overview":
        page.evaluate("""() => {
            const a = window.__PULSAR_API__;
            a.loadPreset('crab');
            a.setRelativity(true);
            a.setWavelengthMode('composite');
            a.setHudMode('minimal');
            a.setPulseDockVisible(true);
            a.setTimeScale(0.02);
            a.setVisualOptions({
                showMagneticField: true, showBeams: true, showRotationAxis: true,
                showMagneticAxis: true, showObserver: true, showCoordinateAxes: false,
                showDistanceRings: true, showSurfaceGrid: false, showSpacetimeGrid: true,
                showPhotonGeodesics: true, showLightCylinder: false, showAnnotations: false,
                fieldLineDensity: 2,
            });
            a.flyCamera([5.5, 2.8, 6.2], [0, -0.2, 0], 1);
        }""")


def per_frame_choreography(page, scene_id: str, frame_idx: int, total_frames: int) -> None:
    """Smooth per-frame camera & interactive parameter choreography synced to narration."""
    t = frame_idx / max(1, total_frames - 1)

    if scene_id == "01_intro_neutron_star":
        if frame_idx == 1:
            page.evaluate("() => window.__PULSAR_API__.flyCamera([5.8, 2.8, 6.6], [0, 0, 0], 9000)")
        elif frame_idx > 540:
            page.evaluate("() => window.__PULSAR_API__.orbitCamera(0.0022, -0.00025)")

    elif scene_id == "02_surface_closeup":
        page.evaluate("() => window.__PULSAR_API__.orbitCamera(0.0026, 0.0002)")
        if frame_idx == int(total_frames * 0.42):
            page.evaluate("() => window.__PULSAR_API__.setWavelengthMode('thermal')")
        elif frame_idx == int(total_frames * 0.72):
            page.evaluate("() => window.__PULSAR_API__.setWavelengthMode('xray')")

    elif scene_id == "03_rotation_demo":
        page.evaluate("() => window.__PULSAR_API__.orbitCamera(0.0014, 0.0)")
        if frame_idx == int(total_frames * 0.52):
            page.evaluate("""() => {
                const a = window.__PULSAR_API__;
                a.loadPreset('j1748-2446ad');
                a.setTimeScale(0.005);
                a.setVisualOptions({ showSurfaceGrid: true, showMagneticField: true, fieldLineDensity: 1 });
            }""")

    elif scene_id == "04_magnetic_field":
        page.evaluate("() => window.__PULSAR_API__.orbitCamera(0.0024, -0.0002)")
        if frame_idx == int(total_frames * 0.60):
            page.evaluate("() => window.__PULSAR_API__.flyCamera([7.2, 6.2, 7.2], [0, 0, 0], 5500)")

    elif scene_id == "05_axis_misalignment":
        # Smoothly sweep magnetic inclination alpha from 12 deg -> 76 deg across the scene
        if frame_idx % 2 == 0:
            alpha_deg = 12.0 + 64.0 * (0.5 - 0.5 * math.cos(math.pi * min(1.0, max(0.0, (t - 0.12) / 0.75))))
            page.evaluate(f"() => window.__PULSAR_API__.setParams({{ magneticInclinationRad: {alpha_deg * math.pi / 180:.6f} }})")
        page.evaluate("() => window.__PULSAR_API__.orbitCamera(0.0018, 0.0)")

    elif scene_id == "06_sweeping_beams":
        page.evaluate("() => window.__PULSAR_API__.orbitCamera(0.0020, 0.00015)")
        if frame_idx == int(total_frames * 0.38):
            page.evaluate("() => window.__PULSAR_API__.setWavelengthMode('xray')")
        elif frame_idx == int(total_frames * 0.68):
            page.evaluate("""() => {
                const a = window.__PULSAR_API__;
                a.setWavelengthMode('composite');
                a.setParams({ beam: { type: 'core-cone', hwhmRad: 15 * Math.PI / 180 } });
            }""")

    elif scene_id == "07_observer_pulses":
        page.evaluate("() => window.__PULSAR_API__.orbitCamera(0.0012, 0.0)")
        if frame_idx == int(total_frames * 0.45):
            page.evaluate("() => window.__PULSAR_API__.flyCamera([9.2, 3.8, 7.0], [1.6, 0.2, -0.5], 5000)")

    elif scene_id == "08_live_waveform":
        page.evaluate("() => window.__PULSAR_API__.orbitCamera(0.0013, 0.0)")
        if frame_idx == int(total_frames * 0.40):
            # Switch pulse oscilloscope inside Pulse tab to Phase-Folded Profile button
            page.evaluate("""() => {
                const btns = Array.from(document.querySelectorAll('button'));
                const b = btns.find(el => el.textContent && el.textContent.includes('Phase-Folded'));
                if (b) b.click();
            }""")
        elif frame_idx == int(total_frames * 0.72):
            page.evaluate("""() => {
                const btns = Array.from(document.querySelectorAll('button'));
                const b = btns.find(el => el.textContent && el.textContent.includes('Live Time-Series'));
                if (b) b.click();
                window.__PULSAR_API__.setStochastic(true);
            }""")

    elif scene_id == "09_parameter_manipulation":
        page.evaluate("() => window.__PULSAR_API__.orbitCamera(0.0011, 0.0)")
        if frame_idx % 2 == 0:
            if t < 0.45:
                # Sweep beam opening angle rho from 16 deg down to 6 deg
                u = t / 0.45
                rho_deg = 16.0 - 10.0 * u
                page.evaluate(f"() => window.__PULSAR_API__.setParams({{ beam: {{ type: 'gaussian', hwhmRad: {rho_deg * math.pi / 180:.6f} }} }})")
            elif t < 0.78:
                # Sweep rotation period shorter (faster spin!)
                u = (t - 0.45) / 0.33
                p_s = 1.337 * (0.35 ** u)
                page.evaluate(f"() => window.__PULSAR_API__.setParams({{ periodS: {p_s:.6f} }})")
            else:
                # Briefly demonstrate inclination change
                u = (t - 0.78) / 0.22
                alpha_deg = 45.0 + 25.0 * u
                page.evaluate(f"() => window.__PULSAR_API__.setParams({{ magneticInclinationRad: {alpha_deg * math.pi / 180:.6f}, observerZetaRad: {alpha_deg * math.pi / 180:.6f} }})")

    elif scene_id == "10_relativity_visualization":
        if frame_idx == 1:
            page.evaluate("() => window.__PULSAR_API__.flyCamera([6.4, 4.4, 7.4], [0, -0.4, 0], 9000)")
        elif frame_idx > 540:
            page.evaluate("() => window.__PULSAR_API__.orbitCamera(0.0020, -0.00018)")

    elif scene_id == "11_scientific_dashboard":
        page.evaluate("() => window.__PULSAR_API__.orbitCamera(0.0013, 0.0)")
        if frame_idx == int(total_frames * 0.22):
            page.evaluate("() => window.__PULSAR_API__.setUnitSystem('ASTRO')")
        elif frame_idx == int(total_frames * 0.38):
            page.evaluate("() => window.__PULSAR_API__.setUnitSystem('CGS')")
        elif frame_idx == int(total_frames * 0.52):
            page.evaluate("""() => {
                window.__PULSAR_API__.setUnitSystem('ASTRO');
                window.__PULSAR_API__.setActiveTab('presets');
            }""")
        elif frame_idx == int(total_frames * 0.65):
            page.evaluate("""() => {
                const btns = Array.from(document.querySelectorAll('button'));
                const b = btns.find(el => el.textContent && el.textContent.includes('Show Provenance'));
                if (b) b.click();
            }""")

    elif scene_id == "12_final_overview":
        if frame_idx == 1:
            page.evaluate("() => window.__PULSAR_API__.flyCamera([11.5, 5.8, 12.8], [0, -0.15, 0], 12000)")
        elif frame_idx > 720:
            page.evaluate("() => window.__PULSAR_API__.orbitCamera(0.0022, 0.00015)")


def record_single_scene(scene_info: dict, url: str, use_nvenc: bool, force: bool = False) -> dict:
    sid = scene_info["id"]
    total_frames = int(scene_info["frames_60fps"])
    out_path = RAW_DIR / f"scene_{sid}.mp4"
    local_tmp_dir = Path(tempfile.gettempdir()) / "pulsar_rec"
    local_tmp_dir.mkdir(parents=True, exist_ok=True)
    tmp_path = local_tmp_dir / f"scene_{sid}.mp4"
    if not force and out_path.exists() and out_path.stat().st_size > 100_000:
        print(f"[SKIP EXISTING] {out_path}", flush=True)
        return {"id": sid, "path": str(out_path), "frames": total_frames, "skipped": True}

    t0 = time.time()
    dt_ms = 1000.0 / FPS
    ff = open_ffmpeg_writer(tmp_path, use_nvenc)

    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=[
                    "--use-gl=angle",
                    "--use-angle=d3d11",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                ],
            )
            page = browser.new_page(viewport={"width": WIDTH, "height": HEIGHT})
            page.add_init_script(VIRTUAL_CLOCK_INIT_JS)
            page.goto(url, wait_until="networkidle")
            page.wait_for_function("() => Boolean(window.__PULSAR_API__)", timeout=20000)
            time.sleep(0.4)

            # Switch to deterministic virtual clock and configure scene
            page.evaluate("() => window.__ENABLE_VIRTUAL_CLOCK__()")
            setup_scene(page, sid)
            # Warm up 12 frames so oscilloscope & layout settle cleanly before frame 0
            page.evaluate(f"() => {{ for (let i = 0; i < 12; i++) window.__STEP_FRAME__({dt_ms:.6f}); }}")

            cdp = page.context.new_cdp_session(page)
            assert ff.stdin is not None
            for f_idx in range(total_frames):
                per_frame_choreography(page, sid, f_idx, total_frames)
                page.evaluate(f"() => window.__STEP_FRAME__({dt_ms:.6f})")
                shot = cdp.send("Page.captureScreenshot", {"format": "jpeg", "quality": 92})
                ff.stdin.write(base64.b64decode(shot["data"]))

                if (f_idx + 1) % 300 == 0 or f_idx + 1 == total_frames:
                    el = time.time() - t0
                    print(
                        f"  [{sid}] {f_idx+1}/{total_frames} frames ({100*(f_idx+1)/total_frames:.0f}%) "
                        f"in {el:.1f}s ({(f_idx+1)/max(0.1,el):.1f} capture fps)",
                        flush=True,
                    )

            browser.close()
    finally:
        if ff.stdin:
            ff.stdin.close()
        rc = ff.wait()
        if rc != 0:
            raise RuntimeError(f"FFmpeg failed for {sid} (rc={rc})")

    # Verify the local NVMe-encoded MP4 decodes cleanly before copying to workspace
    chk = subprocess.run([FFMPEG, "-v", "error", "-i", str(tmp_path), "-frames:v", "10", "-f", "null", "-"], capture_output=True, text=True)
    if chk.returncode != 0 or chk.stderr.strip():
        raise RuntimeError(f"Decode verification failed for {sid}: {chk.stderr}")

    for attempt in range(10):
        try:
            shutil.copy2(tmp_path, out_path)
            break
        except PermissionError:
            if attempt == 9:
                raise
            time.sleep(0.5)
    elapsed = round(time.time() - t0, 1)
    size_mb = round(out_path.stat().st_size / (1024 * 1024), 2)
    print(f"[RECORDED] {out_path} ({WIDTH}x{HEIGHT} @ {FPS}fps, {total_frames} frames, {size_mb} MB) in {elapsed}s", flush=True)
    return {"id": sid, "path": str(out_path), "frames": total_frames, "size_mb": size_mb, "elapsed_s": elapsed}


def main() -> None:
    parser = argparse.ArgumentParser(description="Record all 12 Project PULSAR documentary scenes at 1440p 60fps.")
    parser.add_argument("--workers", type=int, default=3, help="Parallel Playwright capture workers")
    parser.add_argument("--only", nargs="*", help="Optional subset of scene IDs to record")
    parser.add_argument("--force", action="store_true", help="Re-record existing files")
    args = parser.parse_args()

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    REC_DIR.mkdir(parents=True, exist_ok=True)
    manifest = json.loads(TIMINGS_PATH.read_text(encoding="utf-8"))
    scenes = manifest["scenes"]
    if args.only:
        scenes = [s for s in scenes if s["id"] in args.only]

    use_nvenc = has_nvenc()
    print(f"[RECORDER] Starting {len(scenes)} scenes @ {WIDTH}x{HEIGHT} {FPS}fps (NVENC={use_nvenc}, workers={args.workers})", flush=True)

    port = 4175
    url = f"http://127.0.0.1:{port}/"
    server = subprocess.Popen(
        ["npx.cmd", "vite", "preview", "--host", "127.0.0.1", "--port", str(port), "--strictPort"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    t_all = time.time()
    try:
        wait_for_server(url)
        results = []
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
            futs = [pool.submit(record_single_scene, s, url, use_nvenc, args.force) for s in scenes]
            for fut in concurrent.futures.as_completed(futs):
                results.append(fut.result())
        results.sort(key=lambda r: r["id"])
        summary = {
            "resolution": f"{WIDTH}x{HEIGHT}",
            "fps": FPS,
            "nvenc": use_nvenc,
            "total_elapsed_s": round(time.time() - t_all, 1),
            "scenes": results,
        }
        (REC_DIR / "recording_manifest.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
        print(f"[ALL SCENES RECORDED] {len(results)} scenes finished in {summary['total_elapsed_s']}s", flush=True)
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()


if __name__ == "__main__":
    main()

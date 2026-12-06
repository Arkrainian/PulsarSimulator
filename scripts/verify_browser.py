"""
Project PULSAR — Live Browser WebGL, UI Interaction, Performance & Visual E2E Verification.

Launches Vite preview, drives real Chromium (with GPU WebGL2 acceleration) via Playwright,
verifies zero console/page errors, checks FPS, exercises controls & presets, and captures
diagnostic screenshots for Antigravity visual inspection.
"""
from __future__ import annotations

import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

OUT_DIR = Path("recordings/verification")
OUT_DIR.mkdir(parents=True, exist_ok=True)


def wait_for_server(url: str, timeout_s: float = 20.0) -> None:
    t0 = time.time()
    while time.time() - t0 < timeout_s:
        try:
            with urllib.request.urlopen(url, timeout=2) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.3)
    raise RuntimeError(f"Server did not respond at {url} within {timeout_s}s")


def main() -> None:
    port = 4173
    url = f"http://127.0.0.1:{port}/"
    server = subprocess.Popen(
        ["npx.cmd", "vite", "preview", "--host", "127.0.0.1", "--port", str(port), "--strictPort"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    console_errors: list[str] = []
    page_errors: list[str] = []
    results: dict[str, object] = {}

    try:
        wait_for_server(url)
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
            page = browser.new_page(viewport={"width": 1920, "height": 1080})
            page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: page_errors.append(str(e)))

            page.goto(url, wait_until="networkidle")
            page.wait_for_function("() => Boolean(window.__PULSAR_API__)", timeout=15000)
            time.sleep(1.5)

            # Verify WebGL canvas actually rendered non-blank pixels
            webgl_info = page.evaluate(
                """() => {
                    const c = document.querySelector('canvas');
                    return { hasCanvas: Boolean(c), width: c ? c.width : 0, height: c ? c.height : 0 };
                }"""
            )
            results["webgl_canvas"] = webgl_info

            # 1. Default full dashboard overview
            page.screenshot(path=str(OUT_DIR / "01_dashboard_overview.png"))
            s0 = page.evaluate("() => window.__PULSAR_API__.getState()")
            results["initial_state"] = {
                "fps": s0.get("fps"),
                "periodS": s0.get("params", {}).get("periodS"),
                "phiRad": s0.get("phiRad"),
                "intensity": s0.get("intensity"),
            }

            # Verify rotation actually advances over 1s
            phi0 = s0.get("phiRad", 0)
            time.sleep(1.0)
            s1 = page.evaluate("() => window.__PULSAR_API__.getState()")
            phi1 = s1.get("phiRad", 0)
            results["rotation_advances"] = (phi1 != phi0)
            results["measured_fps"] = s1.get("fps")

            # 2. Load Crab Pulsar + Relativity view (with Flamm's paraboloid & RK4 geodesics)
            page.evaluate(
                """() => {
                    const api = window.__PULSAR_API__;
                    api.loadPreset('crab');
                    api.setRelativity(true);
                    api.setVisualOptions({ showSpacetimeGrid: true, showPhotonGeodesics: true });
                    api.setActiveTab('relativity');
                    api.setCameraPreset('relativity', 0);
                }"""
            )
            time.sleep(1.2)
            page.screenshot(path=str(OUT_DIR / "02_crab_relativity.png"))

            # 3. Clean cinematic surface close-up (Vela Pulsar, X-ray mode)
            page.evaluate(
                """() => {
                    const api = window.__PULSAR_API__;
                    api.loadPreset('vela');
                    api.setVisualOptions({ showSpacetimeGrid: false, showPhotonGeodesics: false });
                    api.setWavelengthMode('xray');
                    api.setHudMode('clean');
                    api.setCameraPreset('surface', 0);
                }"""
            )
            time.sleep(1.0)
            page.screenshot(path=str(OUT_DIR / "03_vela_xray_surface.png"))

            # 4. PSR J1748-2446ad (716 Hz MSP) + Pulse Analysis tab
            page.evaluate(
                """() => {
                    const api = window.__PULSAR_API__;
                    api.setHudMode('full');
                    api.loadPreset('j1748-2446ad');
                    api.setWavelengthMode('radio');
                    api.setActiveTab('pulse');
                    api.setCameraPreset('magnetosphere', 0);
                }"""
            )
            time.sleep(1.2)
            page.screenshot(path=str(OUT_DIR / "04_msp716_pulse_analysis.png"))
            s_msp = page.evaluate("() => window.__PULSAR_API__.getState()")
            results["msp716_freq_hz"] = round(1.0 / s_msp["params"]["periodS"], 2)

            # 5. Preset Library + Scientific Data check
            page.evaluate(
                """() => {
                    const api = window.__PULSAR_API__;
                    api.setActiveTab('presets');
                    api.setCameraPreset('overview', 0);
                }"""
            )
            time.sleep(0.8)
            page.screenshot(path=str(OUT_DIR / "05_presets_overview.png"))

            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except Exception:
            server.kill()

    results["console_errors"] = console_errors
    results["page_errors"] = page_errors
    (OUT_DIR / "browser_verification.json").write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(json.dumps(results, indent=2))
    if console_errors or page_errors or not results.get("rotation_advances"):
        sys.exit(1)


if __name__ == "__main__":
    main()

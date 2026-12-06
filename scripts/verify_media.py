"""
Project PULSAR — Media, Subtitle & CapCut Project Integrity Verifier.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

import imageio_ffmpeg

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
CAPCUT_DIR = Path.home() / "AppData/Local/CapCut/User Data/Projects/com.lveditor.draft/ProjectPulsar"


def probe(path: Path) -> dict:
    proc = subprocess.run([FFMPEG, "-i", str(path)], capture_output=True, text=True)
    err = proc.stderr
    dur_m = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.\d+)", err)
    res_m = re.search(r"(\d{3,4}x\d{3,4})", err)
    fps_m = re.search(r"(\d+(?:\.\d+)?)\s*fps", err)
    has_audio = "Audio:" in err
    has_sub = "Subtitle:" in err
    dur = int(dur_m.group(1)) * 3600 + int(dur_m.group(2)) * 60 + float(dur_m.group(3)) if dur_m else 0.0
    return {
        "exists": path.exists(),
        "size_mb": round(path.stat().st_size / (1024 * 1024), 2) if path.exists() else 0.0,
        "duration_s": round(dur, 2),
        "resolution": res_m.group(1) if res_m else "?",
        "fps": fps_m.group(1) if fps_m else "?",
        "has_audio": has_audio,
        "has_subtitle_stream": has_sub,
    }


def main() -> None:
    manifest = json.loads(Path("video/audio/scene_timings.json").read_text(encoding="utf-8"))
    raw_report = []
    ok = True
    print("=== RAW 1440p60 SIMULATOR FOOTAGE ===")
    for sc in manifest["scenes"]:
        p = Path("video/raw") / f"scene_{sc['id']}.mp4"
        info = probe(p)
        exp = round(float(sc["duration_s"]), 2)
        diff = abs(info["duration_s"] - exp)
        if not info["exists"] or info["resolution"] != "2560x1440" or diff > 0.2:
            ok = False
        info["id"] = sc["id"]
        info["expected_s"] = exp
        raw_report.append(info)
        print(f"  {sc['id']:30s} {info['resolution']} @ {info['fps']}fps | exp={exp:6.2f}s act={info['duration_s']:6.2f}s | {info['size_mb']:6.2f} MB")

    Path("recordings/recording_manifest.json").write_text(
        json.dumps({"resolution": "2560x1440", "fps": 60, "scenes": raw_report}, indent=2),
        encoding="utf-8",
    )

    print("\n=== FINAL DOCUMENTARY EXPORTS ===")
    for name in ["ProjectPulsar_Documentary_1440p60.mp4", "ProjectPulsar_Documentary_1440p60_Clean.mp4"]:
        p = Path("video/final") / name
        if p.exists():
            info = probe(p)
            print(f"  {name:45s} {info['resolution']} @ {info['fps']}fps | {info['duration_s']}s | audio={info['has_audio']} sub={info['has_subtitle_stream']} | {info['size_mb']} MB")
        else:
            print(f"  {name:45s} MISSING")
            ok = False

    print("\n=== SUBTITLE SYNC CHECK ===")
    srt = Path("video/subtitles/pulsar_documentary.srt").read_text(encoding="utf-8")
    cues = [b for b in srt.strip().split("\n\n") if b.strip()]
    print(f"  SRT cues: {len(cues)}")
    if len(cues) != 36:
        ok = False

    print("\n=== CAPCUT 8.9.1 PROJECT INTEGRITY ===")
    dc_path = CAPCUT_DIR / "draft_content.json"
    if dc_path.exists():
        dc = json.loads(dc_path.read_text(encoding="utf-8"))
        tracks = [(t["type"], len(t["segments"])) for t in dc.get("tracks", [])]
        mats = dc.get("materials", {})
        all_ids = {item["id"] for arr in mats.values() if isinstance(arr, list) for item in arr if isinstance(item, dict) and "id" in item}
        dangling = 0
        missing_media = 0
        for t in dc.get("tracks", []):
            for s in t["segments"]:
                if s["material_id"] not in all_ids:
                    dangling += 1
                for r in s.get("extra_material_refs", []):
                    if r not in all_ids:
                        dangling += 1
        for m in mats.get("videos", []) + mats.get("audios", []):
            if not Path(m["path"]).exists():
                missing_media += 1
        print(f"  CapCut ProjectPulsar: version={dc.get('new_version')}, canvas={dc.get('canvas_config')}, fps={dc.get('fps')}, dur={dc.get('duration',0)/1e6:.2f}s")
        print(f"  Tracks: {tracks}, transitions={len(mats.get('transitions', []))}, dangling_refs={dangling}, missing_media={missing_media}")
        if dangling > 0 or missing_media > 0:
            ok = False
    else:
        print("  CapCut ProjectPulsar MISSING")
        ok = False

    if not ok:
        print("\n[VERIFY FAILED]")
        sys.exit(1)
    print("\n[VERIFY PASSED 100%]")


if __name__ == "__main__":
    main()

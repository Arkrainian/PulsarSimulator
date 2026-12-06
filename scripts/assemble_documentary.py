"""
Project PULSAR — Documentary Assembly, Audio Mastering & Subtitle Burning Pipeline.

1. Synthesizes a subtle, copyright-free deep-space ambient harmonic drone bed.
2. Mixes all 12 per-scene narration tracks + ambient bed with smooth timing matching
   the 0.5s scene crossfades, normalized to -16 LUFS broadcast loudness.
3. Assembles all 12 1440p 60 FPS raw simulator scenes with smooth 0.5s crossfades,
   subtle documentary color polish, and crisp readable bottom-third subtitles.
4. Exports:
   - video/final/ProjectPulsar_Documentary_1440p60.mp4 (subtitled documentary master)
   - video/final/ProjectPulsar_Documentary_1440p60_Clean.mp4 (clean textless master)
   - video/audio/narration_master.m4a & video/audio/ambient_space_bed.m4a
"""
from __future__ import annotations

import json
import math
import shutil
import subprocess
import tempfile
import time
import wave
from pathlib import Path

import imageio_ffmpeg
import numpy as np

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
RAW_DIR = Path("video/raw")
AUDIO_DIR = Path("video/audio")
SUB_PATH = Path("video/subtitles/pulsar_documentary.srt")
FINAL_DIR = Path("video/final")
FINAL_DIR.mkdir(parents=True, exist_ok=True)


def has_nvenc() -> bool:
    r = subprocess.run([FFMPEG, "-encoders"], capture_output=True, text=True)
    return "h264_nvenc" in r.stdout


def generate_ambient_space_bed(duration_s: float, out_wav: Path, out_m4a: Path) -> None:
    """Synthesizes a warm, low-level astrophysics documentary cosmic drone bed (48kHz stereo)."""
    sr = 48000
    n = int(math.ceil(duration_s * sr))
    t = np.linspace(0.0, duration_s, n, endpoint=False, dtype=np.float64)

    # Warm cosmic fifth/ninth harmonic pad (C2=65.41Hz, G2=98.0Hz, D3=146.83Hz, G3=196.0Hz)
    # with slow breathing LFOs so it feels organic and spacious, never fatiguing.
    lfo1 = 0.5 + 0.5 * np.sin(2.0 * np.pi * 0.035 * t)
    lfo2 = 0.5 + 0.5 * np.sin(2.0 * np.pi * 0.022 * t + 1.3)
    lfo3 = 0.5 + 0.5 * np.sin(2.0 * np.pi * 0.017 * t + 2.7)

    left = (
        0.38 * np.sin(2.0 * np.pi * 65.41 * t)
        + 0.24 * lfo1 * np.sin(2.0 * np.pi * 98.00 * t + 0.2)
        + 0.16 * lfo2 * np.sin(2.0 * np.pi * 146.83 * t)
        + 0.09 * lfo3 * np.sin(2.0 * np.pi * 196.00 * t + 0.7)
        + 0.05 * np.sin(2.0 * np.pi * 293.66 * t)
    )
    right = (
        0.38 * np.sin(2.0 * np.pi * 65.52 * t + 0.4)
        + 0.24 * lfo2 * np.sin(2.0 * np.pi * 97.85 * t + 0.9)
        + 0.16 * lfo1 * np.sin(2.0 * np.pi * 147.05 * t + 1.1)
        + 0.09 * lfo3 * np.sin(2.0 * np.pi * 195.75 * t + 1.5)
        + 0.05 * np.sin(2.0 * np.pi * 293.20 * t + 0.5)
    )

    # Smooth 3-second fade-in and 4-second fade-out
    env = np.ones(n, dtype=np.float64)
    fi = min(n, int(3.0 * sr))
    fo = min(n, int(4.0 * sr))
    env[:fi] = np.linspace(0.0, 1.0, fi) ** 2
    env[-fo:] = np.linspace(1.0, 0.0, fo) ** 2

    gain = 0.11  # subtle background bed (~-22 dBFS peak, mixed even lower under narration)
    stereo = np.stack([left * env * gain, right * env * gain], axis=1)
    pcm = np.clip(stereo * 32767.0, -32767, 32767).astype(np.int16)

    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())

    subprocess.run(
        [FFMPEG, "-y", "-i", str(out_wav), "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", str(out_m4a)],
        check=True,
        capture_output=True,
    )


def build_mixed_audio(manifest: dict, ambient_wav: Path, out_master_wav: Path, out_master_m4a: Path) -> None:
    """Places each scene narration track at its exact global_start_s and mixes with ambient bed."""
    sr = 48000
    total_s = float(manifest["total_duration_s"])
    n_total = int(math.ceil((total_s + 0.25) * sr))
    mix = np.zeros((n_total, 2), dtype=np.float64)

    # Add ambient bed at ~ -18 dB relative to voice
    with wave.open(str(ambient_wav), "rb") as wf:
        amb = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).reshape(-1, 2).astype(np.float64) / 32768.0
    m_amb = min(n_total, amb.shape[0])
    mix[:m_amb] += amb[:m_amb] * 0.55

    # Place each scene's narration WAV at its exact global_start_s
    for sc in manifest["scenes"]:
        wav_path = Path(sc["audio_wav"])
        start_idx = int(round(float(sc["global_start_s"]) * sr))
        with wave.open(str(wav_path), "rb") as wf:
            frames = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).reshape(-1, 2).astype(np.float64) / 32768.0
        end_idx = min(n_total, start_idx + frames.shape[0])
        mix[start_idx:end_idx] += frames[: end_idx - start_idx] * 0.92

    # Soft limiter to guarantee zero clipping
    peak = float(np.max(np.abs(mix)))
    if peak > 0.95:
        mix *= 0.95 / peak

    pcm = np.clip(mix * 32767.0, -32767, 32767).astype(np.int16)
    with wave.open(str(out_master_wav), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())

    # Broadcast loudness normalization (-16 LUFS)
    subprocess.run(
        [
            FFMPEG, "-y", "-i", str(out_master_wav),
            "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
            "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-ac", "2",
            str(out_master_m4a),
        ],
        check=True,
        capture_output=True,
    )


def create_ass_subtitles(srt_path: Path, ass_path: Path) -> None:
    """Converts SRT to cleanly styled 1440p documentary ASS subtitles."""
    # Parse SRT cues
    raw = srt_path.read_text(encoding="utf-8").strip()
    blocks = [b.strip() for b in raw.split("\n\n") if b.strip()]

    def srt_to_ass_time(ts: str) -> str:
        # 00:01:23,456 -> 0:01:23.46
        hms, ms = ts.strip().split(",")
        h, m, s = hms.split(":")
        cs = int(round(int(ms) / 10.0))
        if cs >= 100:
            cs = 99
        return f"{int(h)}:{m}:{s}.{cs:02d}"

    header = """[Script Info]
Title: Project PULSAR Scientific Documentary
ScriptType: v4.00+
PlayResX: 2560
PlayResY: 1440
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Segoe UI,46,&H00F8FAFC,&H0000FFFF,&H000A0F1E,&H96060A14,0,0,0,0,100,100,0.4,0,3,18,0,2,180,180,92,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    events: list[str] = []
    for block in blocks:
        lines = block.splitlines()
        if len(lines) < 3 or "-->" not in lines[1]:
            continue
        start_s, end_s = lines[1].split("-->")
        text = r"\N".join(lines[2:])
        events.append(f"Dialogue: 0,{srt_to_ass_time(start_s)},{srt_to_ass_time(end_s)},Default,,0,0,0,,{text}")

    ass_path.write_text(header + "\n".join(events) + "\n", encoding="utf-8")


def main() -> None:
    t0 = time.time()
    manifest = json.loads((AUDIO_DIR / "scene_timings.json").read_text(encoding="utf-8"))
    scenes = manifest["scenes"]
    overlap = float(manifest["transition_overlap_s"])
    total_dur = float(manifest["total_duration_s"])

    # Verify all 12 raw scene files exist
    raw_paths: list[Path] = []
    for sc in scenes:
        p = RAW_DIR / f"scene_{sc['id']}.mp4"
        if not p.exists():
            raise FileNotFoundError(f"Missing raw scene footage: {p}")
        raw_paths.append(p)

    print("[AUDIO] Generating deep-space ambient bed & mastering full mix...", flush=True)
    amb_wav = AUDIO_DIR / "ambient_space_bed.wav"
    amb_m4a = AUDIO_DIR / "ambient_space_bed.m4a"
    master_wav = AUDIO_DIR / "documentary_mix.wav"
    master_m4a = AUDIO_DIR / "documentary_mix.m4a"
    generate_ambient_space_bed(total_dur + 0.5, amb_wav, amb_m4a)
    build_mixed_audio(manifest, amb_wav, master_wav, master_m4a)

    ass_path = Path("video/subtitles/pulsar_documentary.ass")
    create_ass_subtitles(SUB_PATH, ass_path)

    # Build FFmpeg xfade filter_complex across all 12 clips
    inputs: list[str] = []
    for p in raw_paths:
        inputs += ["-i", str(p)]
    inputs += ["-i", str(master_m4a)]

    filter_parts: list[str] = []
    # Normalize timestamps & apply gentle documentary contrast/saturation polish + fade-in/out
    for i in range(len(raw_paths)):
        filter_parts.append(f"[{i}:v]settb=AVTB,fps=60,eq=contrast=1.03:saturation=1.06[v{i}]")

    prev = "v0"
    running_dur = float(scenes[0]["duration_s"])
    for i in range(1, len(raw_paths)):
        offset = max(0.0, running_dur - overlap)
        nxt = f"xf{i}"
        filter_parts.append(
            f"[{prev}][v{i}]xfade=transition=fade:duration={overlap:.3f}:offset={offset:.6f}[{nxt}]"
        )
        prev = nxt
        running_dur = offset + float(scenes[i]["duration_s"])

    # Gentle intro fade-in (0.8s) and outro fade-out (1.5s)
    fade_out_start = max(0.0, running_dur - 1.5)
    filter_parts.append(f"[{prev}]fade=t=in:st=0:d=0.8,fade=t=out:st={fade_out_start:.3f}:d=1.5[vclean]")

    vcodec = ["-c:v", "libx264", "-preset", "fast", "-crf", "17", "-threads", "0"]

    local_tmp = Path(tempfile.gettempdir()) / "pulsar_final"
    local_tmp.mkdir(parents=True, exist_ok=True)
    clean_tmp = local_tmp / "ProjectPulsar_Documentary_1440p60_Clean.mp4"
    clean_out = FINAL_DIR / "ProjectPulsar_Documentary_1440p60_Clean.mp4"
    print(f"[VIDEO] Assembling clean 1440p60 master -> {clean_out} (libx264 crf 17)...", flush=True)
    cmd_clean = (
        [FFMPEG, "-y"]
        + inputs
        + [
            "-filter_complex", ";".join(filter_parts),
            "-map", "[vclean]",
            "-map", f"{len(raw_paths)}:a",
        ]
        + vcodec
        + [
            "-pix_fmt", "yuv420p",
            "-c:a", "copy",
            "-shortest",
            str(clean_tmp),
        ]
    )
    proc = subprocess.run(cmd_clean, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"Clean assembly failed:\n{proc.stderr[-1200:]}")
    shutil.copy2(clean_tmp, clean_out)

    # Pass 2: Burn crisp ASS documentary subtitles + embed soft SRT track
    sub_tmp = local_tmp / "ProjectPulsar_Documentary_1440p60.mp4"
    sub_out = FINAL_DIR / "ProjectPulsar_Documentary_1440p60.mp4"
    ass_escaped = str(ass_path.resolve()).replace("\\", "/").replace(":", r"\:")
    print(f"[SUBTITLES] Rendering final subtitled 1440p60 documentary -> {sub_out}...", flush=True)
    cmd_sub = (
        [
            FFMPEG, "-y",
            "-i", str(clean_tmp),
            "-i", str(SUB_PATH),
            "-vf", f"ass='{ass_escaped}'",
            "-map", "0:v",
            "-map", "0:a",
            "-map", "1:s",
        ]
        + vcodec
        + [
            "-pix_fmt", "yuv420p",
            "-c:a", "copy",
            "-c:s", "mov_text",
            "-metadata:s:s:0", "language=eng",
            "-metadata", "title=Project PULSAR — Scientific Neutron Star Simulator Documentary",
            str(sub_tmp),
        ]
    )
    proc2 = subprocess.run(cmd_sub, capture_output=True, text=True)
    if proc2.returncode != 0:
        raise RuntimeError(f"Subtitle render failed:\n{proc2.stderr[-1200:]}")
    shutil.copy2(sub_tmp, sub_out)

    # Extract 4 verification frames from the final exported documentary
    ver_dir = Path("recordings/final_video_checks")
    ver_dir.mkdir(parents=True, exist_ok=True)
    for label, ts in [("intro", 5), ("beams", 135), ("waveform", 190), ("relativity", 250)]:
        subprocess.run(
            [FFMPEG, "-y", "-ss", str(ts), "-i", str(sub_out), "-frames:v", "1", "-q:v", "2", str(ver_dir / f"check_{label}.jpg")],
            check=True,
            capture_output=True,
        )

    size_mb = round(sub_out.stat().st_size / (1024 * 1024), 2)
    print(f"[ASSEMBLY COMPLETE] {sub_out} ({size_mb} MB, ~{running_dur:.2f}s @ 1440p60) in {time.time()-t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()

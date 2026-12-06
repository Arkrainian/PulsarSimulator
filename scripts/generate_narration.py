"""
Project PULSAR — Scientific Documentary Narration & Synchronized Subtitle Generator.

Generates broadcast-grade neural voiceover (Microsoft Edge Neural TTS with offline
Windows SAPI fallback), measures exact per-scene audio durations, writes the original
documentary script (video/NARRATION_SCRIPT.md), builds synchronized .srt subtitles
(video/subtitles/pulsar_documentary.srt), and exports exact scene timing metadata
(video/audio/scene_timings.json) so Phase 6 simulator capture matches narration 1:1.
"""
from __future__ import annotations

import asyncio
import json
import re
import subprocess
import wave
from pathlib import Path

import imageio_ffmpeg

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
VOICE = "en-US-ChristopherNeural"
RATE = "-4%"

AUDIO_DIR = Path("video/audio")
SUB_DIR = Path("video/subtitles")
AUDIO_DIR.mkdir(parents=True, exist_ok=True)
SUB_DIR.mkdir(parents=True, exist_ok=True)

# 12 scenes matching Part VIII of the Project PULSAR specification.
SCENES = [
    {
        "id": "01_intro_neutron_star",
        "title": "Introduction to a Neutron Star",
        "cues": [
            "When a massive star collapses in a core-collapse supernova, gravity crushes its core to nuclear density.",
            "More than one point four solar masses is compressed into a sphere roughly twelve kilometers across.",
            "Welcome to PULSAR — an interactive, SI-grounded scientific simulator of rapidly rotating neutron stars.",
        ],
    },
    {
        "id": "02_surface_closeup",
        "title": "Neutron Star Surface & Thermal Structure",
        "cues": [
            "At the stellar surface, mean densities exceed two point eight times ten to the seventeen kilograms per cubic meter.",
            "Thermal radiation from the cooling iron crust peaks in soft X-rays at temperatures near one million Kelvin.",
            "Focused currents heat two opposing magnetic polar caps, shown here in false-color X-ray visualization.",
        ],
    },
    {
        "id": "03_rotation_demo",
        "title": "Conservation of Angular Momentum & Rapid Rotation",
        "cues": [
            "As the progenitor core collapses by five orders of magnitude, conservation of angular momentum spins it to extreme speeds.",
            "Classical pulsars like PSR B1919 plus 21 rotate once every one point three four seconds.",
            "Recycled millisecond pulsars like PSR J1748 minus 2446ad spin at seven hundred sixteen hertz — shown here in two-hundred-times slow motion.",
        ],
    },
    {
        "id": "04_magnetic_field",
        "title": "Dipole Magnetic Field Structure",
        "cues": [
            "Neutron stars sustain immense surface magnetic fields, from ten to the eight to over ten to the twelve Gauss.",
            "An ideal centered dipole approximates closed co-rotating shells inside the light cylinder, where co-rotation equals the speed of light.",
            "Field lines crossing the light cylinder remain open at the polar caps, channeling relativistic particles into deep space.",
        ],
    },
    {
        "id": "05_axis_misalignment",
        "title": "Magnetic Axis vs. Rotational Axis",
        "cues": [
            "Crucially, a pulsar's magnetic axis is tilted by an inclination angle alpha relative to its spin axis.",
            "Because the magnetic field is anchored to the conducting star, the dipole co-rotates rigidly as the star spins.",
            "Increasing the magnetic inclination widens the cone swept through space by both magnetic poles.",
        ],
    },
    {
        "id": "06_sweeping_beams",
        "title": "Sweeping Emission Beams & Wavelength Modes",
        "cues": [
            "Coherent nonthermal radio emission and high-energy radiation emerge in two opposite beams aligned with the magnetic poles.",
            "These glowing cones are explicit false-color visualizations — real radio waves and X-rays are invisible to human eyes.",
            "Switching beam geometry from Gaussian to core-cone reveals how magnetospheric structure shapes the emitted radiation.",
        ],
    },
    {
        "id": "07_observer_pulses",
        "title": "The Lighthouse Effect & Virtual Observer",
        "cues": [
            "A distant observer along line of sight inclination zeta detects radiation only when an emission beam sweeps past Earth.",
            "This geometric lighthouse effect produces strictly periodic pulses synchronized to the neutron star's rotation.",
            "Each sweep illuminates our virtual radio telescope in exact phase with the calculated beam intensity.",
        ],
    },
    {
        "id": "08_live_waveform",
        "title": "Live Pulse Waveform & Profile Analysis",
        "cues": [
            "The real-time oscilloscope plots observed intensity versus time, yielding pulse period, frequency, and half-maximum width W50.",
            "Folding the signal over one full rotational phase reveals the Crab Pulsar's characteristic main pulse and opposite-pole interpulse.",
            "Optional stochastic jitter approximates observed pulse-to-pulse variability without fabricating first-principles plasma physics.",
        ],
    },
    {
        "id": "09_parameter_manipulation",
        "title": "Interactive Physical Parameter Exploration",
        "cues": [
            "Adjusting rotation period, inclination angle, or beam half-opening angle updates every equation and 3D geometry live.",
            "Notice how narrowing the emission cone sharpens the observed pulse duty cycle while preserving rotational frequency.",
            "Built-in stability checks immediately flag unphysical regimes, including superluminal equators and Keplerian mass-shedding limits.",
        ],
    },
    {
        "id": "10_relativity_visualization",
        "title": "General Relativity: Schwarzschild Baseline",
        "cues": [
            "For massive neutron stars like PSR J0740 plus 6620 at two point zero eight solar masses, compactness approaches zero point five.",
            "Using the non-rotating Schwarzschild metric as a baseline, Flamm's paraboloid embeds the curved equatorial spatial slice.",
            "Fourth-order Runge-Kutta geodesics trace gravitational light bending, revealing more than half the stellar surface and redshifting thermal light.",
        ],
    },
    {
        "id": "11_scientific_dashboard",
        "title": "Scientific Data, Units & Real Pulsar Presets",
        "cues": [
            "The Scientific Data panel displays live SI equations with seamless switching between SI, Astronomical, and CGS units.",
            "Six documented real pulsars include traceable citations, uncertainties, and explicit tags separating measured values from assumed parameters.",
            "Independent reviews and ninety-two automated tests verify dimensional consistency, dipole spin-down, and relativistic limiting cases.",
        ],
    },
    {
        "id": "12_final_overview",
        "title": "Complete Pulsar System Overview",
        "cues": [
            "Combining rotation dynamics, dipole magnetospheres, lighthouse geometry, and general relativity reveals the physics of cosmic clocks.",
            "Every visualization in PULSAR distinguishes validated physical laws from documented scientific approximations.",
            "Project PULSAR — exploring the extreme astrophysics of neutron stars.",
        ],
    },
]


def probe_duration_s(media_path: Path) -> float:
    proc = subprocess.run(
        [FFMPEG, "-i", str(media_path)],
        capture_output=True,
        text=True,
    )
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.\d+)", proc.stderr)
    if not m:
        raise RuntimeError(f"Could not read duration from {media_path}: {proc.stderr[-300:]}")
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))


async def synthesize_cue_edge(text: str, out_mp3: Path) -> None:
    import edge_tts

    comm = edge_tts.Communicate(text=text, voice=VOICE, rate=RATE)
    await comm.save(str(out_mp3))


def synthesize_cue_sapi(text: str, out_wav: Path) -> None:
    ps = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        "$s.Rate = -1; "
        f"$s.SetOutputToWaveFile('{out_wav.resolve()}'); "
        f"$s.Speak({json.dumps(text)}); "
        "$s.Dispose()"
    )
    subprocess.run(["powershell", "-NoProfile", "-Command", ps], check=True)


def format_srt_time(seconds: float) -> str:
    ms = int(round(seconds * 1000))
    h, rem = divmod(ms, 3_600_000)
    m, rem = divmod(rem, 60_000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def wrap_subtitle(text: str, max_chars: int = 54) -> str:
    words = text.split()
    lines: list[str] = []
    cur: list[str] = []
    for w in words:
        if cur and len(" ".join(cur + [w])) > max_chars:
            lines.append(" ".join(cur))
            cur = [w]
        else:
            cur.append(w)
    if cur:
        lines.append(" ".join(cur))
    if len(lines) > 2:
        mid = len(words) // 2
        lines = [" ".join(words[:mid]), " ".join(words[mid:])]
    return "\n".join(lines)


def concat_wavs_with_silence(cue_wavs: list[Path], lead_s: float, gap_s: float, tail_s: float, out_wav: Path) -> list[tuple[float, float]]:
    """Concatenate 48kHz stereo PCM WAV cues with deterministic lead/gap/tail silences."""
    sr = 48000
    ch = 2
    sw = 2

    def silence_bytes(sec: float) -> bytes:
        n_frames = int(round(sec * sr))
        return b"\x00" * (n_frames * ch * sw)

    cue_spans: list[tuple[float, float]] = []
    t_cursor = lead_s
    chunks = [silence_bytes(lead_s)]

    for idx, wav_path in enumerate(cue_wavs):
        with wave.open(str(wav_path), "rb") as wf:
            frames = wf.readframes(wf.getnframes())
            dur = wf.getnframes() / wf.getframerate()
        cue_spans.append((t_cursor, t_cursor + dur))
        chunks.append(frames)
        t_cursor += dur
        if idx < len(cue_wavs) - 1:
            chunks.append(silence_bytes(gap_s))
            t_cursor += gap_s

    chunks.append(silence_bytes(tail_s))
    with wave.open(str(out_wav), "wb") as out_wf:
        out_wf.setnchannels(ch)
        out_wf.setsampwidth(sw)
        out_wf.setframerate(sr)
        out_wf.writeframes(b"".join(chunks))
    return cue_spans


async def main() -> None:
    use_edge = True
    try:
        import edge_tts  # noqa: F401
    except Exception:
        use_edge = False

    cues_tmp = AUDIO_DIR / "cues"
    cues_tmp.mkdir(parents=True, exist_ok=True)

    scene_timings: list[dict[str, object]] = []
    srt_entries: list[str] = []
    srt_idx = 1
    global_t = 0.0
    transition_overlap_s = 0.5  # crossfade overlap in final assembly

    script_md_lines = [
        "# Project PULSAR — Original Scientific Documentary Narration Script",
        "",
        f"- **Narrator Voice**: `{VOICE}` (Neural TTS, rate `{RATE}`)",
        "- **Format**: 12 synchronized scenes matching simulator footage 1:1",
        "",
    ]

    for s_idx, scene in enumerate(SCENES):
        sid = scene["id"]
        title = scene["title"]
        cues: list[str] = scene["cues"]
        cue_wavs: list[Path] = []

        for c_idx, cue_text in enumerate(cues):
            raw_mp3 = cues_tmp / f"{sid}_c{c_idx+1}.mp3"
            std_wav = cues_tmp / f"{sid}_c{c_idx+1}.wav"
            if not std_wav.exists():
                if use_edge:
                    try:
                        await synthesize_cue_edge(cue_text, raw_mp3)
                        subprocess.run(
                            [FFMPEG, "-y", "-i", str(raw_mp3), "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", str(std_wav)],
                            check=True,
                            capture_output=True,
                        )
                    except Exception as e:
                        print(f"[WARN] edge-tts failed ({e}), falling back to Windows SAPI")
                        use_edge = False
                        raw_sapi = cues_tmp / f"{sid}_c{c_idx+1}_sapi.wav"
                        synthesize_cue_sapi(cue_text, raw_sapi)
                        subprocess.run(
                            [FFMPEG, "-y", "-i", str(raw_sapi), "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", str(std_wav)],
                            check=True,
                            capture_output=True,
                        )
                else:
                    raw_sapi = cues_tmp / f"{sid}_c{c_idx+1}_sapi.wav"
                    synthesize_cue_sapi(cue_text, raw_sapi)
                    subprocess.run(
                        [FFMPEG, "-y", "-i", str(raw_sapi), "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", str(std_wav)],
                        check=True,
                        capture_output=True,
                    )
            cue_wavs.append(std_wav)

        lead_s = 0.7 if s_idx == 0 else 0.55
        gap_s = 0.35
        tail_s = 1.2 if s_idx == len(SCENES) - 1 else 0.85
        scene_wav = AUDIO_DIR / f"scene_{sid}.wav"
        local_spans = concat_wavs_with_silence(cue_wavs, lead_s, gap_s, tail_s, scene_wav)
        scene_dur = probe_duration_s(scene_wav)
        # Round duration up cleanly to exact 60 fps frame boundary
        frames_60 = int(round(scene_dur * 60))
        exact_dur = frames_60 / 60.0

        # Pad scene_wav slightly if needed to match exact 60fps frame count
        scene_m4a = AUDIO_DIR / f"scene_{sid}.m4a"
        subprocess.run(
            [
                FFMPEG, "-y", "-i", str(scene_wav),
                "-af", f"apad=whole_dur={exact_dur:.6f},loudnorm=I=-16:TP=-1.5:LRA=11",
                "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                str(scene_m4a),
            ],
            check=True,
            capture_output=True,
        )

        # Compute scene start in the assembled documentary (accounting for 0.5s xfade between scenes)
        scene_start = global_t if s_idx == 0 else global_t - transition_overlap_s
        cue_records = []
        script_md_lines.append(f"## Scene {s_idx+1:02d} — {title} (`{exact_dur:.2f}s`)")
        script_md_lines.append("")
        for c_idx, (c_start, c_end) in enumerate(local_spans):
            abs_start = scene_start + c_start
            abs_end = scene_start + c_end
            txt = cues[c_idx]
            cue_records.append(
                {
                    "index": srt_idx,
                    "text": txt,
                    "local_start": round(c_start, 3),
                    "local_end": round(c_end, 3),
                    "global_start": round(abs_start, 3),
                    "global_end": round(abs_end, 3),
                }
            )
            srt_entries.append(
                f"{srt_idx}\n{format_srt_time(abs_start)} --> {format_srt_time(abs_end)}\n{wrap_subtitle(txt)}\n"
            )
            script_md_lines.append(f"- `[{format_srt_time(abs_start)} --> {format_srt_time(abs_end)}]` {txt}")
            srt_idx += 1
        script_md_lines.append("")

        scene_timings.append(
            {
                "scene_number": s_idx + 1,
                "id": sid,
                "title": title,
                "audio_wav": str(scene_wav).replace("\\", "/"),
                "audio_m4a": str(scene_m4a).replace("\\", "/"),
                "duration_s": round(exact_dur, 6),
                "frames_60fps": frames_60,
                "global_start_s": round(scene_start, 6),
                "global_end_s": round(scene_start + exact_dur, 6),
                "cues": cue_records,
            }
        )
        global_t = scene_start + exact_dur
        print(f"[SCENE {s_idx+1:02d}] {sid}: {exact_dur:.2f}s ({frames_60} frames @ 60fps)", flush=True)

    # Save timing manifest, SRT subtitles, and human-readable script
    manifest = {
        "voice": VOICE if use_edge else "Windows SAPI",
        "fps": 60,
        "transition_overlap_s": transition_overlap_s,
        "total_duration_s": round(global_t, 3),
        "scenes": scene_timings,
    }
    (AUDIO_DIR / "scene_timings.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    (SUB_DIR / "pulsar_documentary.srt").write_text("\n".join(srt_entries), encoding="utf-8")
    Path("video/NARRATION_SCRIPT.md").write_text("\n".join(script_md_lines), encoding="utf-8")
    print(f"[DONE] Total documentary duration: {global_t:.2f}s ({len(srt_entries)} subtitle cues)")


if __name__ == "__main__":
    asyncio.run(main())

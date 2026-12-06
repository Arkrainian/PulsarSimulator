"""
Project PULSAR — Native CapCut 8.9.1 ('ProjectPulsar') Editable Project Builder + FCPXML Exporter.

IMPORTANT: Never launches CapCut GUI or uses UI automation.
Reads exact schema templates from the installed CapCut 8.9.1 (new_version: '175.0.0') drafts,
populates the existing 'ProjectPulsar' CapCut project cleanly (after creating a full backup),
mirrors a self-contained copy in video/project/ProjectPulsar, and exports an FCPXML interchange
timeline (video/project/ProjectPulsar_timeline.fcpxml).
"""
from __future__ import annotations

import copy
import json
import shutil
import subprocess
import time
import uuid
import xml.etree.ElementTree as ET
from pathlib import Path

import imageio_ffmpeg

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
CAPCUT_DRAFT_ROOT = Path.home() / "AppData/Local/CapCut/User Data/Projects/com.lveditor.draft"
CAPCUT_TARGET_DIR = CAPCUT_DRAFT_ROOT / "ProjectPulsar"
MIRROR_PROJECT_DIR = Path("video/project/ProjectPulsar")

TEMPLATE_VIDEO_DRAFT = CAPCUT_DRAFT_ROOT / "Roblox Video New" / "draft_content.json"
TEMPLATE_TEXT_DRAFT = CAPCUT_DRAFT_ROOT / "0705 (1)-copy" / "draft_content.json"

TIMINGS_PATH = Path("video/audio/scene_timings.json")
RAW_DIR = Path("video/raw")
AUDIO_DIR = Path("video/audio")

WIDTH = 2560
HEIGHT = 1440
FPS = 60.0


def new_id() -> str:
    return str(uuid.uuid4()).upper()


def s_to_us(sec: float) -> int:
    return int(round(sec * 1_000_000))


def wrap_line(text: str, max_chars: int = 52) -> str:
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


def build_capcut_project() -> None:
    manifest = json.loads(TIMINGS_PATH.read_text(encoding="utf-8"))
    scenes = manifest["scenes"]
    overlap_s = float(manifest["transition_overlap_s"])
    overlap_us = s_to_us(overlap_s)
    total_dur_us = s_to_us(float(manifest["total_duration_s"]))

    if not CAPCUT_TARGET_DIR.exists():
        raise FileNotFoundError(f"Expected CapCut draft folder not found: {CAPCUT_TARGET_DIR}")

    # Backup original skeleton once before modifying
    backup_dir = CAPCUT_TARGET_DIR / "_backup_initial_skeleton"
    if not backup_dir.exists():
        backup_dir.mkdir(parents=True, exist_ok=True)
        for fname in ["draft_content.json", "draft_meta_info.json", "template-2.tmp", "draft_cover.jpg"]:
            src = CAPCUT_TARGET_DIR / fname
            if src.exists():
                shutil.copy2(src, backup_dir / fname)

    # Load base ProjectPulsar draft envelope (from backup so rebuilds are always idempotent!)
    base_dc = json.loads((backup_dir / "draft_content.json").read_text(encoding="utf-8"))
    base_meta = json.loads((backup_dir / "draft_meta_info.json").read_text(encoding="utf-8"))

    # Load exact native CapCut 8.9.1 (175.0.0) element templates from sibling drafts on this machine
    ref_vid_dc = json.loads(TEMPLATE_VIDEO_DRAFT.read_text(encoding="utf-8"))
    ref_txt_dc = json.loads(TEMPLATE_TEXT_DRAFT.read_text(encoding="utf-8"))

    tpl_video_mat = ref_vid_dc["materials"]["videos"][0]
    tpl_audio_mat = ref_vid_dc["materials"]["audios"][0]
    tpl_trans_mat = ref_vid_dc["materials"]["transitions"][0]
    tpl_speed_mat = ref_vid_dc["materials"]["speeds"][0]
    tpl_canvas_mat = ref_vid_dc["materials"]["canvases"][0]
    tpl_scm_mat = ref_vid_dc["materials"]["sound_channel_mappings"][0]
    tpl_loud_mat = ref_vid_dc["materials"]["loudnesses"][0]
    tpl_vsep_mat = ref_vid_dc["materials"]["vocal_separations"][0]
    tpl_pinfo_mat = ref_vid_dc["materials"]["placeholder_infos"][0]
    tpl_mcolor_mat = ref_vid_dc["materials"]["material_colors"][0]
    tpl_afade_mat = ref_vid_dc["materials"]["audio_fades"][0]
    tpl_beat_mat = ref_vid_dc["materials"]["beats"][0]

    tpl_video_seg = next(t for t in ref_vid_dc["tracks"] if t["type"] == "video")["segments"][0]
    tpl_audio_seg = next(t for t in ref_vid_dc["tracks"] if t["type"] == "audio")["segments"][0]

    tpl_text_mat = ref_txt_dc["materials"]["texts"][0]
    tpl_text_seg = next(t for t in ref_txt_dc["tracks"] if t["type"] == "text")["segments"][0]
    tpl_text_anim = ref_txt_dc["materials"]["material_animations"][0] if ref_txt_dc["materials"].get("material_animations") else None

    # Update top-level draft canvas & metadata
    dc = copy.deepcopy(base_dc)
    dc["name"] = "ProjectPulsar"
    dc["fps"] = FPS
    dc["duration"] = total_dur_us
    dc["update_time"] = int(time.time())
    if dc.get("create_time", 0) == 0:
        dc["create_time"] = int(time.time())
    dc["canvas_config"] = {"ratio": "16:9", "width": WIDTH, "height": HEIGHT, "background": None}

    mats = dc["materials"]
    video_track_segs = []
    narration_track_segs = []
    ambient_track_segs = []
    text_track_segs = []

    meta_video_entries = []
    meta_audio_entries = []

    # 1. VIDEO TRACK (12 real simulator 1440p60 scenes + native CapCut 'Mix' transitions)
    for idx, sc in enumerate(scenes):
        raw_path = (RAW_DIR / f"scene_{sc['id']}.mp4").resolve()
        if not raw_path.exists():
            raise FileNotFoundError(f"Missing recorded scene for CapCut project: {raw_path}")
        raw_path_str = str(raw_path).replace("\\", "/")
        dur_us = s_to_us(float(sc["duration_s"]))
        start_us = s_to_us(float(sc["global_start_s"]))

        vid_mat_id = new_id()
        vm = copy.deepcopy(tpl_video_mat)
        vm["id"] = vid_mat_id
        vm["path"] = raw_path_str
        vm["material_name"] = raw_path.name
        vm["duration"] = dur_us
        vm["width"] = WIDTH
        vm["height"] = HEIGHT
        vm["has_audio"] = False
        vm["local_material_id"] = ""
        mats["videos"].append(vm)

        speed_id = new_id()
        sp = copy.deepcopy(tpl_speed_mat); sp["id"] = speed_id; mats["speeds"].append(sp)
        canvas_id = new_id()
        cv = copy.deepcopy(tpl_canvas_mat); cv["id"] = canvas_id; mats["canvases"].append(cv)
        scm_id = new_id()
        scm = copy.deepcopy(tpl_scm_mat); scm["id"] = scm_id; mats["sound_channel_mappings"].append(scm)
        loud_id = new_id()
        ld = copy.deepcopy(tpl_loud_mat); ld["id"] = loud_id; mats["loudnesses"].append(ld)
        vsep_id = new_id()
        vs = copy.deepcopy(tpl_vsep_mat); vs["id"] = vsep_id; mats["vocal_separations"].append(vs)
        pinfo_id = new_id()
        pi = copy.deepcopy(tpl_pinfo_mat); pi["id"] = pinfo_id; mats["placeholder_infos"].append(pi)
        mcol_id = new_id()
        mc = copy.deepcopy(tpl_mcolor_mat); mc["id"] = mcol_id; mats["material_colors"].append(mc)

        extra_refs = [speed_id, pinfo_id, canvas_id, scm_id, mcol_id, loud_id, vsep_id]

        # Add native CapCut Mix dissolve transition between consecutive scenes
        if idx < len(scenes) - 1:
            tr_id = new_id()
            tr = copy.deepcopy(tpl_trans_mat)
            tr["id"] = tr_id
            tr["duration"] = overlap_us
            tr["is_overlap"] = True
            mats["transitions"].append(tr)
            extra_refs.append(tr_id)

        # In CapCut with is_overlap=true transitions, clips butt cleanly on the main track
        # and CapCut overlaps them by transition duration, or we place exact non-overlapping durations:
        seg_target_dur = dur_us - (overlap_us if idx < len(scenes) - 1 else 0)
        vseg = copy.deepcopy(tpl_video_seg)
        vseg["id"] = new_id()
        vseg["material_id"] = vid_mat_id
        vseg["source_timerange"] = {"start": 0, "duration": seg_target_dur}
        vseg["target_timerange"] = {"start": start_us, "duration": seg_target_dur}
        vseg["volume"] = 0.0
        vseg["extra_material_refs"] = extra_refs
        vseg["clip"] = {
            "scale": {"x": 1.0, "y": 1.0},
            "rotation": 0.0,
            "transform": {"x": 0.0, "y": 0.0},
            "flip": {"vertical": False, "horizontal": False},
            "alpha": 1.0,
        }
        vseg["render_index"] = 0
        video_track_segs.append(vseg)

        meta_video_entries.append(
            {
                "create_time": int(time.time()),
                "duration": dur_us,
                "extra_info": raw_path.name,
                "file_Path": raw_path_str,
                "height": HEIGHT,
                "id": new_id(),
                "import_time": int(time.time()),
                "import_time_ms": int(time.time() * 1000),
                "metetype": "video",
                "roughcut_time_range": {"duration": dur_us, "start": 0},
                "sub_time_range": {"duration": -1, "start": -1},
                "type": 0,
                "width": WIDTH,
            }
        )

        # 2. AUDIO TRACK 1: Scene Narration Track
        aud_path = Path(sc["audio_m4a"]).resolve()
        aud_path_str = str(aud_path).replace("\\", "/")
        aud_mat_id = new_id()
        am = copy.deepcopy(tpl_audio_mat)
        am["id"] = aud_mat_id
        am["name"] = aud_path.name
        am["path"] = aud_path_str
        am["duration"] = dur_us
        am["local_material_id"] = ""
        mats["audios"].append(am)

        a_speed_id = new_id()
        asp = copy.deepcopy(tpl_speed_mat); asp["id"] = a_speed_id; mats["speeds"].append(asp)
        a_pinfo_id = new_id()
        api = copy.deepcopy(tpl_pinfo_mat); api["id"] = a_pinfo_id; mats["placeholder_infos"].append(api)
        a_beat_id = new_id()
        ab = copy.deepcopy(tpl_beat_mat); ab["id"] = a_beat_id; mats["beats"].append(ab)
        a_scm_id = new_id()
        ascm = copy.deepcopy(tpl_scm_mat); ascm["id"] = a_scm_id; mats["sound_channel_mappings"].append(ascm)
        a_fade_id = new_id()
        af = copy.deepcopy(tpl_afade_mat); af["id"] = a_fade_id; af["fade_in_duration"] = 50000; af["fade_out_duration"] = 100000; mats["audio_fades"].append(af)
        a_vsep_id = new_id()
        avs = copy.deepcopy(tpl_vsep_mat); avs["id"] = a_vsep_id; mats["vocal_separations"].append(avs)

        aseg = copy.deepcopy(tpl_audio_seg)
        aseg["id"] = new_id()
        aseg["material_id"] = aud_mat_id
        aseg["source_timerange"] = {"start": 0, "duration": seg_target_dur}
        aseg["target_timerange"] = {"start": start_us, "duration": seg_target_dur}
        aseg["volume"] = 1.0
        aseg["extra_material_refs"] = [a_speed_id, a_pinfo_id, a_beat_id, a_scm_id, a_fade_id, a_vsep_id]
        narration_track_segs.append(aseg)

        meta_audio_entries.append(
            {
                "create_time": int(time.time()),
                "duration": dur_us,
                "extra_info": aud_path.name,
                "file_Path": aud_path_str,
                "height": 0,
                "id": new_id(),
                "import_time": int(time.time()),
                "import_time_ms": int(time.time() * 1000),
                "metetype": "music",
                "roughcut_time_range": {"duration": dur_us, "start": 0},
                "sub_time_range": {"duration": -1, "start": -1},
                "type": 0,
                "width": 0,
            }
        )

        # 4. TEXT TRACK: Editable Synchronized Subtitles for every spoken cue
        for cue in sc["cues"]:
            c_start_us = s_to_us(float(cue["global_start"]))
            c_dur_us = max(200_000, s_to_us(float(cue["global_end"]) - float(cue["global_start"])))
            wrapped = wrap_line(cue["text"])

            txt_mat_id = new_id()
            tm = copy.deepcopy(tpl_text_mat)
            tm["id"] = txt_mat_id
            tm["type"] = "subtitle"
            # Preserve valid CapCut rich-text JSON structure from native template
            try:
                content_obj = json.loads(tm["content"])
                style_base = copy.deepcopy(content_obj["styles"][0])
                style_base["size"] = 8.0
                style_base["range"] = [0, len(wrapped)]
                style_base["fill"] = {"content": {"render_type": "solid", "solid": {"color": [0.97, 0.98, 0.99]}}}
                content_obj["text"] = wrapped
                content_obj["styles"] = [style_base]
                tm["content"] = json.dumps(content_obj, ensure_ascii=False)
            except Exception:
                tm["content"] = json.dumps({"text": wrapped, "styles": [{"size": 8.0, "range": [0, len(wrapped)]}]})
            tm["alignment"] = 1  # center
            tm["has_shadow"] = True
            tm["shadow_alpha"] = 0.85
            tm["background_alpha"] = 0.65
            tm["background_color"] = "#060a14"
            tm["background_style"] = 1
            tm["background_round_radius"] = 0.2
            mats["texts"].append(tm)

            t_extra = []
            if tpl_text_anim is not None:
                anim_id = new_id()
                ta = copy.deepcopy(tpl_text_anim)
                ta["id"] = anim_id
                ta["animations"] = []
                mats["material_animations"].append(ta)
                t_extra.append(anim_id)

            tseg = copy.deepcopy(tpl_text_seg)
            tseg["id"] = new_id()
            tseg["material_id"] = txt_mat_id
            tseg["source_timerange"] = None
            tseg["target_timerange"] = {"start": c_start_us, "duration": c_dur_us}
            tseg["extra_material_refs"] = t_extra
            tseg["clip"] = {
                "scale": {"x": 1.0, "y": 1.0},
                "rotation": 0.0,
                "transform": {"x": 0.0, "y": -0.78},
                "flip": {"vertical": False, "horizontal": False},
                "alpha": 1.0,
            }
            text_track_segs.append(tseg)

    # 3. AUDIO TRACK 2: Deep-Space Ambient Bed
    amb_path = (AUDIO_DIR / "ambient_space_bed.m4a").resolve()
    if amb_path.exists():
        amb_str = str(amb_path).replace("\\", "/")
        amb_mat_id = new_id()
        am = copy.deepcopy(tpl_audio_mat)
        am["id"] = amb_mat_id
        am["name"] = amb_path.name
        am["path"] = amb_str
        am["duration"] = total_dur_us
        mats["audios"].append(am)

        a_speed_id = new_id()
        asp = copy.deepcopy(tpl_speed_mat); asp["id"] = a_speed_id; mats["speeds"].append(asp)
        a_pinfo_id = new_id()
        api = copy.deepcopy(tpl_pinfo_mat); api["id"] = a_pinfo_id; mats["placeholder_infos"].append(api)
        a_beat_id = new_id()
        ab = copy.deepcopy(tpl_beat_mat); ab["id"] = a_beat_id; mats["beats"].append(ab)
        a_scm_id = new_id()
        ascm = copy.deepcopy(tpl_scm_mat); ascm["id"] = a_scm_id; mats["sound_channel_mappings"].append(ascm)
        a_fade_id = new_id()
        af = copy.deepcopy(tpl_afade_mat); af["id"] = a_fade_id; af["fade_in_duration"] = 2_000_000; af["fade_out_duration"] = 3_000_000; mats["audio_fades"].append(af)
        a_vsep_id = new_id()
        avs = copy.deepcopy(tpl_vsep_mat); avs["id"] = a_vsep_id; mats["vocal_separations"].append(avs)

        aseg = copy.deepcopy(tpl_audio_seg)
        aseg["id"] = new_id()
        aseg["material_id"] = amb_mat_id
        aseg["source_timerange"] = {"start": 0, "duration": total_dur_us}
        aseg["target_timerange"] = {"start": 0, "duration": total_dur_us}
        aseg["volume"] = 0.25
        aseg["extra_material_refs"] = [a_speed_id, a_pinfo_id, a_beat_id, a_scm_id, a_fade_id, a_vsep_id]
        ambient_track_segs.append(aseg)

    dc["tracks"] = [
        {"attribute": 0, "flag": 0, "id": new_id(), "is_default_name": True, "name": "", "segments": video_track_segs, "type": "video"},
        {"attribute": 0, "flag": 0, "id": new_id(), "is_default_name": True, "name": "", "segments": narration_track_segs, "type": "audio"},
        {"attribute": 0, "flag": 0, "id": new_id(), "is_default_name": True, "name": "", "segments": ambient_track_segs, "type": "audio"},
        {"attribute": 0, "flag": 0, "id": new_id(), "is_default_name": True, "name": "", "segments": text_track_segs, "type": "text"},
    ]

    # Integrity validation: verify every segment material_id and extra_material_ref exists in materials
    all_mat_ids = set()
    for arr in mats.values():
        if isinstance(arr, list):
            for item in arr:
                if isinstance(item, dict) and "id" in item:
                    all_mat_ids.add(item["id"])
    for trk in dc["tracks"]:
        for seg in trk["segments"]:
            assert seg["material_id"] in all_mat_ids, f"Dangling material_id: {seg['material_id']}"
            for ref in seg.get("extra_material_refs", []):
                assert ref in all_mat_ids, f"Dangling extra_material_ref: {ref}"

    # Update draft_meta_info.json cleanly
    meta = copy.deepcopy(base_meta)
    meta["draft_name"] = "ProjectPulsar"
    meta["draft_fold_path"] = str(CAPCUT_TARGET_DIR).replace("\\", "/")
    meta["tm_duration"] = total_dur_us
    meta["tm_draft_modified"] = int(time.time() * 1_000_000)
    for bucket in meta.get("draft_materials", []):
        if bucket.get("type") == 0:
            bucket["value"] = meta_video_entries + meta_audio_entries

    # Render fresh draft cover thumbnail from Scene 01
    cover_path = CAPCUT_TARGET_DIR / "draft_cover.jpg"
    subprocess.run(
        [FFMPEG, "-y", "-ss", "4", "-i", str(RAW_DIR / f"scene_{scenes[0]['id']}.mp4"), "-frames:v", "1", "-vf", "scale=640:-1", str(cover_path)],
        check=True,
        capture_output=True,
    )

    dc_json = json.dumps(dc, ensure_ascii=False, separators=(",", ":"))
    meta_json = json.dumps(meta, ensure_ascii=False, separators=(",", ":"))

    (CAPCUT_TARGET_DIR / "draft_content.json").write_text(dc_json, encoding="utf-8")
    (CAPCUT_TARGET_DIR / "template-2.tmp").write_text(dc_json, encoding="utf-8")
    (CAPCUT_TARGET_DIR / "draft_meta_info.json").write_text(meta_json, encoding="utf-8")

    # Update root_meta_info.json entry for ProjectPulsar if present (with backup!)
    root_meta_path = CAPCUT_DRAFT_ROOT / "root_meta_info.json"
    if root_meta_path.exists():
        root_backup = CAPCUT_TARGET_DIR / "_backup_initial_skeleton" / "root_meta_info.json"
        if not root_backup.exists():
            shutil.copy2(root_meta_path, root_backup)
        root_meta = json.loads(root_meta_path.read_text(encoding="utf-8"))
        for entry in root_meta.get("all_draft_store", []):
            if str(entry.get("draft_fold_path", "")).replace("\\", "/").endswith("/ProjectPulsar"):
                entry["draft_name"] = "ProjectPulsar"
                entry["tm_duration"] = total_dur_us
                entry["tm_draft_modified"] = int(time.time() * 1_000_000)
                break
        root_meta_path.write_text(json.dumps(root_meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Mirror full CapCut project inside workspace video/project/ProjectPulsar
    if MIRROR_PROJECT_DIR.exists():
        shutil.rmtree(MIRROR_PROJECT_DIR)
    MIRROR_PROJECT_DIR.mkdir(parents=True, exist_ok=True)
    for fname in ["draft_content.json", "draft_meta_info.json", "draft_cover.jpg", "template-2.tmp", "draft_settings", "key_value.json"]:
        src = CAPCUT_TARGET_DIR / fname
        if src.exists():
            shutil.copy2(src, MIRROR_PROJECT_DIR / fname)

    # Also generate universal FCPXML 1.9 interchange timeline
    fcpxml_path = Path("video/project/ProjectPulsar_timeline.fcpxml")
    export_fcpxml(manifest, fcpxml_path)

    print(
        f"[CAPCUT PROJECT VERIFIED] Updated {CAPCUT_TARGET_DIR} and mirrored to {MIRROR_PROJECT_DIR}\n"
        f"  - Video clips: {len(video_track_segs)} (with {len(mats['transitions'])} Mix transitions)\n"
        f"  - Narration tracks: {len(narration_track_segs)} + Ambient bed: {len(ambient_track_segs)}\n"
        f"  - Editable subtitle segments: {len(text_track_segs)}\n"
        f"  - Total timeline duration: {total_dur_us / 1e6:.2f}s @ {WIDTH}x{HEIGHT} {FPS:.0f}fps\n"
        f"  - Interchange FCPXML: {fcpxml_path}",
        flush=True,
    )


def export_fcpxml(manifest: dict, out_path: Path) -> None:
    root = ET.Element("fcpxml", version="1.9")
    resources = ET.SubElement(root, "resources")
    ET.SubElement(
        resources, "format",
        id="r1", name="FFVideoFormat1440p60",
        frameDuration="100/6000s", width=str(WIDTH), height=str(HEIGHT),
    )

    scenes = manifest["scenes"]
    for idx, sc in enumerate(scenes):
        p = (RAW_DIR / f"scene_{sc['id']}.mp4").resolve()
        dur_frames = int(sc["frames_60fps"])
        ET.SubElement(
            resources, "asset",
            id=f"v{idx+1}", name=p.name,
            src=p.as_uri(), start="0s", duration=f"{dur_frames * 100}/6000s",
            hasVideo="1", format="r1",
        )
        ap = Path(sc["audio_m4a"]).resolve()
        ET.SubElement(
            resources, "asset",
            id=f"a{idx+1}", name=ap.name,
            src=ap.as_uri(), start="0s", duration=f"{dur_frames * 100}/6000s",
            hasAudio="1", audioSources="1", audioChannels="2", audioRate="48000",
        )

    lib = ET.SubElement(root, "library")
    evt = ET.SubElement(lib, "event", name="ProjectPulsar")
    proj = ET.SubElement(evt, "project", name="ProjectPulsar")
    total_frames = int(round(float(manifest["total_duration_s"]) * 60))
    seq = ET.SubElement(proj, "sequence", format="r1", duration=f"{total_frames * 100}/6000s")
    spine = ET.SubElement(seq, "spine")

    for idx, sc in enumerate(scenes):
        start_frames = int(round(float(sc["global_start_s"]) * 60))
        dur_frames = int(sc["frames_60fps"])
        clip = ET.SubElement(
            spine, "asset-clip",
            name=sc["title"], ref=f"v{idx+1}",
            offset=f"{start_frames * 100}/6000s",
            duration=f"{dur_frames * 100}/6000s",
            start="0s",
        )
        ET.SubElement(
            clip, "asset-clip",
            name=f"Narration {idx+1:02d}", ref=f"a{idx+1}",
            lane="-1", offset="0s", duration=f"{dur_frames * 100}/6000s",
        )

    ET.indent(root, space="  ")
    out_path.write_text('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n' + ET.tostring(root, encoding="unicode"), encoding="utf-8")


if __name__ == "__main__":
    build_capcut_project()

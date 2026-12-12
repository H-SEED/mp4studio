import base64
import os
import re
import subprocess
import tempfile
from typing import List, Tuple

from app.schemas import EditItem, SplitLayout
from app.services.packager_bento4 import optimize_with_bento4


def _sanitize_color(color: str) -> str:
    c = (color or "white").strip()
    if c.startswith("#"):
        return c
    return c.replace("'", "")


def _http_input_flags() -> List[str]:
    return [
        "-reconnect",
        "1",
        "-reconnect_streamed",
        "1",
        "-reconnect_delay_max",
        "5",
        "-rw_timeout",
        "15000000",
    ]


def _is_plain_remux(edit_data: List[EditItem], split_layout: SplitLayout) -> bool:
    return not edit_data and split_layout.type == "1"


def _remux_to_mp4(video_url: str, output_path: str, max_duration: int) -> None:
    """편집 없음 — 스트림을 MP4로 리먹스(가능 시 copy, 실패 시 재인코딩)."""
    base = [
        "ffmpeg",
        "-y",
        *_http_input_flags(),
        "-i",
        video_url,
        "-t",
        str(max_duration),
    ]
    copy_cmd = base + [
        "-map",
        "0:v:0?",
        "-map",
        "0:a:0?",
        "-c",
        "copy",
        "-bsf:a",
        "aac_adtstoasc",
        "-movflags",
        "+faststart",
        output_path,
    ]
    result = subprocess.run(copy_cmd, capture_output=True, text=True)
    if (
        result.returncode == 0
        and os.path.isfile(output_path)
        and os.path.getsize(output_path) > 0
    ):
        return

    transcode_cmd = base + [
        "-map",
        "0:v:0?",
        "-map",
        "0:a:0?",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "23",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        output_path,
    ]
    subprocess.run(transcode_cmd, check=True, capture_output=True, text=True)


def _escape_drawtext(text: str) -> str:
    return (
        text.replace("\\", "\\\\")
        .replace(":", "\\:")
        .replace("'", "\\'")
        .replace("%", "\\%")
    )


def _build_split_filter(layout: SplitLayout) -> tuple:
    """Returns (filter_prefix, base_label)."""
    t = layout.type
    bw = max(0, layout.borderWidth)
    area = layout.splitArea

    if t == "2v":
        split_x = f"iw*{area}"
        fc = (
            f"[0:v]crop={split_x}:ih:0:0,pad=iw+{bw}:ih:0:0:color=0x00FF66[left];"
            f"[0:v]crop=iw-{split_x}:ih:{split_x}:0,pad=iw+{bw}:ih:0:0:color=0x00FF66[right];"
            f"[left][right]hstack=inputs=2[split_v];"
        )
        return fc, "[split_v]"

    if t == "2h":
        split_y = f"ih*{area}"
        fc = (
            f"[0:v]crop=iw:{split_y}:0:0,pad=iw:ih+{bw}:0:0:color=0x00FF66[top];"
            f"[0:v]crop=iw:ih-{split_y}:0:{split_y},pad=iw:ih+{bw}:0:0:color=0x00FF66[bot];"
            f"[top][bot]vstack=inputs=2[split_v];"
        )
        return fc, "[split_v]"

    if t == "4":
        fc = (
            "[0:v]split=4[v1][v2][v3][v4];"
            "[v1]scale=iw/2:ih/2[tl];"
            "[v2]scale=iw/2:ih/2[tr];"
            "[v3]scale=iw/2:ih/2[bl];"
            "[v4]scale=iw/2:ih/2[br];"
            "[tl][tr]hstack=inputs=2[top];"
            "[bl][br]hstack=inputs=2[bottom];"
            "[top][bottom]vstack=inputs=2[split_v];"
        )
        return fc, "[split_v]"

    if t == "3":
        fc = (
            "[0:v]split=3[a][b][c];"
            "[a]scale=iw/3:ih[left];"
            "[b]scale=iw/3:ih[mid];"
            "[c]scale=iw/3:ih[right];"
            "[left][mid][right]hstack=inputs=3[split_v];"
        )
        return fc, "[split_v]"

    if t == "pip":
        fc = (
            "[0:v]scale=iw:ih[main];"
            "[0:v]scale=iw/4:ih/4[pip];"
            "[main][pip]overlay=W-w-20:H-h-20[split_v];"
        )
        return fc, "[split_v]"

    return "", "[0:v]"


def probe_duration_sec(media_path: str) -> float:
    """로컬 미디어 실제 재생 길이(초)."""
    try:
        result = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=noprint_wrappers=1:nokey=1",
                media_path,
            ],
            capture_output=True,
            text=True,
            timeout=30,
        )
        if result.returncode == 0:
            return max(0.1, float(result.stdout.strip()))
    except (ValueError, subprocess.TimeoutExpired):
        pass
    return 0.0


def _save_overlay_pngs(
    items: List[EditItem], work_dir: str
) -> List[Tuple[EditItem, str]]:
    saved: List[Tuple[EditItem, str]] = []
    for i, item in enumerate(items):
        b64 = item.overlayPng
        if not b64:
            continue
        path = os.path.join(work_dir, f"overlay_{i}.png")
        with open(path, "wb") as f:
            f.write(base64.b64decode(b64))
        saved.append((item, path))
    return saved


def overlay_png_filters_on_crop(
    entries: List[Tuple[EditItem, str]],
    base_label: str,
    *,
    source_w: int,
    source_h: int,
    crop_x: int,
    crop_y: int,
    crop_w: int,
    crop_h: int,
) -> Tuple[str, str]:
    """Overlay PNG 좌표(원본 영상 0~1)를 크롭·스케일 이후 프레임 기준으로 변환."""
    parts: List[str] = []
    current = base_label
    cw = max(1, crop_w)
    ch = max(1, crop_h)
    for idx, (item, _) in enumerate(entries):
        input_idx = idx + 1
        out = f"[ov{idx}]"
        enable = f"enable='between(t,{item.startTime},{item.endTime})'"
        x_px = float(item.x) * source_w - crop_x
        y_px = float(item.y) * source_h - crop_y
        x = f"trunc({x_px}/{cw}*main_w)"
        y = f"trunc({y_px}/{ch}*main_h)"
        parts.append(
            f"{current}[{input_idx}:v]overlay=x={x}:y={y}:{enable}:"
            f"eof_action=pass:format=auto{out};"
        )
        current = out
    return "".join(parts), current


def _overlay_png_filters(
    entries: List[Tuple[EditItem, str]], base_label: str
) -> Tuple[str, str]:
    parts = []
    current = base_label
    for idx, (item, _) in enumerate(entries):
        input_idx = idx + 1
        out = f"[ov{idx}]"
        enable = f"enable='between(t,{item.startTime},{item.endTime})'"
        x = f"trunc(main_w*{item.x})"
        y = f"trunc(main_h*{item.y})"
        parts.append(
            f"{current}[{input_idx}:v]overlay=x={x}:y={y}:{enable}:"
            f"eof_action=pass:format=auto{out};"
        )
        current = out
    return "".join(parts), current


def render_edited_video(
    input_path: str,
    edit_data: List[EditItem],
    split_layout: SplitLayout,
    output_dir: str,
    *,
    max_duration: int = 120,
) -> str:
    """input_path: materialize_source_mp4 로 만든 로컬 파일."""
    if not os.path.isfile(input_path):
        raise FileNotFoundError(f"입력 영상 없음: {input_path}")

    os.makedirs(output_dir, exist_ok=True)
    raw_path = os.path.join(output_dir, "raw_output.mp4")
    fragmented_path = os.path.join(output_dir, "fragmented_output.mp4")

    overlay_entries = _save_overlay_pngs(edit_data, output_dir)
    split_fc, base = _build_split_filter(split_layout)
    overlay_fc, final_label = _overlay_png_filters(overlay_entries, base)

    overlay_only = bool(overlay_entries) and split_layout.type == "1" and not split_fc

    filter_complex = (split_fc + overlay_fc).strip()
    if not filter_complex:
        map_video = "0:v:0?"
        map_args: List[str] = []
        extra_inputs: List[str] = []
    else:
        label_clean = final_label.strip("[]")
        if label_clean != "outv":
            filter_complex += f"[{label_clean}]format=yuv420p[outv]"
        map_video = "[outv]"
        map_args = ["-filter_complex", filter_complex]
        extra_inputs = []
        for _, png_path in overlay_entries:
            extra_inputs.extend(["-loop", "1", "-framerate", "1", "-i", png_path])

    probed = probe_duration_sec(input_path)
    encode_duration = probed if probed > 0 else float(max_duration)
    encode_duration = min(encode_duration, float(max_duration), 600.0)

    video_preset = "veryfast" if overlay_only else "fast"
    video_crf = "26" if overlay_only else "23"
    audio_codec = ["-c:a", "copy"] if overlay_only else ["-c:a", "aac", "-b:a", "128k"]

    cmd = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-nostdin",
        "-threads",
        "0",
        "-i",
        input_path,
        *extra_inputs,
        *map_args,
        "-map",
        map_video,
        "-map",
        "0:a?",
        "-c:v",
        "libx264",
        "-preset",
        video_preset,
        "-crf",
        video_crf,
        *audio_codec,
        "-movflags",
        "+faststart",
        raw_path,
    ]
    if overlay_entries:
        cmd.extend(["-t", f"{encode_duration:.3f}", "-shortest"])

    subprocess.run(cmd, check=True, capture_output=True, text=True)

    if overlay_only:
        return raw_path
    if optimize_with_bento4(raw_path, fragmented_path):
        return fragmented_path
    return raw_path


def safe_filename(title: str) -> str:
    """플레이어에 표시되는 제목과 최대한 동일한 파일명(불가 문자만 치환)."""
    name = (title or "video").strip()
    name = re.sub(r'[\\/:*?"<>|\r\n]+', "_", name)
    name = re.sub(r"\s+", " ", name).strip() or "video"
    if len(name) > 120:
        name = name[:120].rstrip()
    return f"{name}.mp4" if not name.lower().endswith(".mp4") else name
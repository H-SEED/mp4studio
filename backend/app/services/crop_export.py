from __future__ import annotations

import os
import subprocess
from typing import List, Literal, Optional, Sequence, Tuple

from app.schemas import EditItem
from app.services.encoder_ffmpeg import (
    _save_overlay_pngs,
    overlay_png_filters_on_crop,
    probe_duration_sec,
)

CropRatio = Literal["9:16", "1:1"]


def _run(cmd: List[str], *, timeout: int = 900) -> None:
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if result.returncode != 0:
        err = (result.stderr or result.stdout or "ffmpeg 오류").strip()
        raise RuntimeError(err[:800])


def _even(n: int) -> int:
    n = max(2, int(n))
    return n - (n % 2)


def norm_to_pixels(
    *,
    vw: int,
    vh: int,
    x: float,
    y: float,
    w: float,
    h: float,
) -> Tuple[int, int, int, int]:
    fw = max(1, vw)
    fh = max(1, vh)
    cw = _even(round(fw * w))
    ch = _even(round(fh * h))
    cx = _even(round(fw * x))
    cy = _even(round(fh * y))
    cx = min(max(0, cx), max(0, fw - cw))
    cy = min(max(0, cy), max(0, fh - ch))
    if cx + cw > fw:
        cw = _even(fw - cx)
    if cy + ch > fh:
        ch = _even(fh - cy)
    return cw, ch, cx, cy


def encode_cropped_mp4(
    input_path: str,
    output_path: str,
    *,
    crop_x: int,
    crop_y: int,
    crop_w: int,
    crop_h: int,
    ratio: CropRatio,
    source_w: int,
    source_h: int,
    edit_data: Optional[Sequence[EditItem]] = None,
    work_dir: Optional[str] = None,
) -> None:
    if not os.path.isfile(input_path):
        raise FileNotFoundError(input_path)

    out_scale = "1080:1920" if ratio == "9:16" else "1080:1080"
    base_crop = f"[0:v]crop={crop_w}:{crop_h}:{crop_x}:{crop_y},scale={out_scale}[base]"
    items = list(edit_data or [])
    overlay_dir = work_dir or os.path.dirname(output_path)
    overlay_entries = _save_overlay_pngs(items, overlay_dir)

    cmd: List[str] = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-nostdin",
        "-i",
        input_path,
    ]

    if overlay_entries:
        overlay_fc, final_label = overlay_png_filters_on_crop(
            overlay_entries,
            "[base]",
            source_w=source_w,
            source_h=source_h,
            crop_x=crop_x,
            crop_y=crop_y,
            crop_w=crop_w,
            crop_h=crop_h,
        )
        last = final_label.strip("[]")
        filter_complex = (
            f"{base_crop};{overlay_fc.rstrip(';')};"
            f"[{last}]format=yuv420p[outv]"
        )

        for _, png_path in overlay_entries:
            cmd.extend(["-loop", "1", "-framerate", "1", "-i", png_path])

        dur = probe_duration_sec(input_path)
        encode_t = min(max(dur, 0.5), 600.0)

        cmd.extend(
            [
                "-filter_complex",
                filter_complex,
                "-map",
                "[outv]",
                "-map",
                "0:a?",
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-crf",
                "22",
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-movflags",
                "+faststart",
                "-t",
                f"{encode_t:.3f}",
                "-shortest",
                output_path,
            ]
        )
    else:
        cmd.extend(
            [
                "-vf",
                f"crop={crop_w}:{crop_h}:{crop_x}:{crop_y},scale={out_scale}",
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-crf",
                "22",
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-movflags",
                "+faststart",
                output_path,
            ]
        )

    _run(cmd)

    if not os.path.isfile(output_path) or os.path.getsize(output_path) == 0:
        raise RuntimeError("크롭 영상 생성에 실패했습니다.")
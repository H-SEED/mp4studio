from __future__ import annotations

import os
import subprocess
from typing import List, Literal, Tuple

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
) -> None:
    if not os.path.isfile(input_path):
        raise FileNotFoundError(input_path)

    out_scale = "1080:1920" if ratio == "9:16" else "1080:1080"
    vf = f"crop={crop_w}:{crop_h}:{crop_x}:{crop_y},scale={out_scale}"

    _run(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-nostdin",
            "-i",
            input_path,
            "-vf",
            vf,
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

    if not os.path.isfile(output_path) or os.path.getsize(output_path) == 0:
        raise RuntimeError("크롭 영상 생성에 실패했습니다.")
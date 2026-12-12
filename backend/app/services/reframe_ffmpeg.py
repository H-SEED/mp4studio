from __future__ import annotations

import math
import os
import subprocess
from typing import Dict, List, Tuple


def _parse_aspect(ratio: str) -> Tuple[int, int]:
    raw = (ratio or "9:16").replace(" ", "")
    if raw == "9:18":
        return 9, 18
    parts = raw.split(":")
    if len(parts) == 2:
        try:
            a, b = int(parts[0]), int(parts[1])
            if a > 0 and b > 0:
                return a, b
        except ValueError:
            pass
    return 9, 16


def _interp_cx(points: List[Dict[str, int]], frame_idx: int) -> float:
    if not points:
        return 0.0
    if frame_idx <= points[0]["frame"]:
        return float(points[0]["cx"])
    if frame_idx >= points[-1]["frame"]:
        return float(points[-1]["cx"])
    for i in range(len(points) - 1):
        a, b = points[i], points[i + 1]
        if a["frame"] <= frame_idx <= b["frame"]:
            span = b["frame"] - a["frame"]
            if span <= 0:
                return float(a["cx"])
            t = (frame_idx - a["frame"]) / span
            return a["cx"] + (b["cx"] - a["cx"]) * t
    return float(points[-1]["cx"])


def _build_crop_x_expression(
    points: List[Dict[str, int]],
    fps: float,
    crop_w: int,
    video_w: int,
    duration_sec: float,
    *,
    step_sec: float = 0.25,
) -> str:
    max_x = max(0, video_w - crop_w)
    if duration_sec <= 0:
        duration_sec = max((points[-1]["frame"] / fps) if points else 1.0, 1.0)

    terms: List[str] = []
    t = 0.0
    while t < duration_sec + 1e-6:
        frame_idx = int(round(t * fps))
        cx = _interp_cx(points, frame_idx)
        x = int(round(cx - crop_w / 2))
        x = max(0, min(x, max_x))
        t_end = min(t + step_sec, duration_sec)
        terms.append(f"between(t\\,{t:.3f}\\,{t_end:.3f})*{x}")
        t += step_sec

    if not terms:
        return "0"
    if len(terms) == 1:
        return terms[0].split("*")[-1]
    return "+".join(terms)


def apply_tracking_reframe(
    input_path: str,
    output_path: str,
    *,
    points: List[Dict[str, int]],
    fps: float,
    video_w: int,
    video_h: int,
    aspect_ratio: str = "9:16",
    fix_vertical_center: bool = False,
    max_duration: int = 600,
) -> None:
    if not points:
        raise RuntimeError("추적 좌표가 없습니다.")

    aw, ah = _parse_aspect(aspect_ratio)
    crop_h = video_h
    crop_w = int(round(crop_h * aw / ah))
    crop_w = min(max(2, crop_w), video_w)
    crop_h = min(max(2, crop_h), video_h)

    if aw == 16 and ah == 9:
        crop_w, crop_h = video_w, video_h

    duration_sec = min(max_duration, (points[-1]["frame"] / fps) + 1.0)
    x_expr = _build_crop_x_expression(
        points, fps, crop_w, video_w, duration_sec
    )
    y_pos = 0
    if fix_vertical_center:
        y_pos = max(0, (video_h - crop_h) // 2)

    crop_w -= crop_w % 2
    crop_h -= crop_h % 2

    vf = f"crop={crop_w}:{crop_h}:{x_expr}:{y_pos}"
    cmd = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-nostdin",
        "-i",
        input_path,
        "-vf",
        vf,
        "-t",
        str(int(math.ceil(duration_sec))),
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "23",
        "-c:a",
        "copy",
        "-movflags",
        "+faststart",
        output_path,
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=900)
    if result.returncode != 0:
        err = (result.stderr or result.stdout or "ffmpeg crop 실패").strip()
        raise RuntimeError(err[:800])
    if not os.path.isfile(output_path) or os.path.getsize(output_path) == 0:
        raise RuntimeError("리프레임 결과 파일이 비었습니다.")
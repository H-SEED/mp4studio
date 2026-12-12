from __future__ import annotations

import os
import subprocess
from typing import List, Literal, Sequence, Tuple

GifFormat = Literal["gif", "webp"]


def _run(cmd: List[str], *, timeout: int = 900) -> None:
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    if result.returncode != 0:
        err = (result.stderr or result.stdout or "ffmpeg 오류").strip()
        raise RuntimeError(err[:800])


def _build_hstack_filter(
    segments: Sequence[Tuple[float, float]],
) -> str:
    """segments: (start_sec, duration_sec) per column."""
    n = len(segments)
    if n < 1 or n > 4:
        raise ValueError("분할은 1~4개여야 합니다.")

    parts: List[str] = []
    labels: List[str] = []
    for i, (start, dur) in enumerate(segments):
        end = start + dur
        lbl = f"v{i}"
        # Each column is a full-frame clip at source resolution (no squashing).
        parts.append(
            f"[0:v]trim=start={start:.3f}:end={end:.3f},setpts=PTS-STARTPTS[{lbl}]"
        )
        labels.append(f"[{lbl}]")
    if n == 1:
        # hstack requires at least 2 inputs; 1분할은 trim만 사용.
        start, dur = segments[0]
        end = start + dur
        return (
            f"[0:v]trim=start={start:.3f}:end={end:.3f},setpts=PTS-STARTPTS[outv]"
        )
    parts.append(f"{''.join(labels)}hstack=inputs={n}[outv]")
    return ";".join(parts)


def render_gif_split(
    input_path: str,
    output_path: str,
    *,
    segments: Sequence[Tuple[float, float]],
    fmt: GifFormat = "gif",
    fps: int = 15,
    width: int = 0,
) -> None:
    if not os.path.isfile(input_path):
        raise FileNotFoundError(input_path)

    work = os.path.dirname(output_path)
    os.makedirs(work, exist_ok=True)
    composite = os.path.join(work, "_gif_composite.mp4")
    filter_complex = _build_hstack_filter(segments)

    _run(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-nostdin",
            "-i",
            input_path,
            "-filter_complex",
            filter_complex,
            "-map",
            "[outv]",
            "-an",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-crf",
            "23",
            "-movflags",
            "+faststart",
            composite,
        ]
    )

    vf = f"fps={fps}"
    if width > 0:
        vf += f",scale={max(160, width)}:-2:flags=lanczos"

    if fmt == "webp":
        _run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-nostdin",
                "-i",
                composite,
                "-vf",
                vf,
                "-c:v",
                "libwebp",
                "-lossless",
                "0",
                "-compression_level",
                "4",
                "-quality",
                "82",
                "-loop",
                "0",
                output_path,
            ]
        )
    else:
        _run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-nostdin",
                "-i",
                composite,
                "-vf",
                f"{vf},split[s0][s1];"
                f"[s0]palettegen=stats_mode=single[p];[s1][p]paletteuse=dither=bayer",
                "-loop",
                "0",
                output_path,
            ]
        )

    if os.path.isfile(composite):
        os.remove(composite)

    if not os.path.isfile(output_path) or os.path.getsize(output_path) == 0:
        raise RuntimeError("움짤 파일 생성에 실패했습니다.")
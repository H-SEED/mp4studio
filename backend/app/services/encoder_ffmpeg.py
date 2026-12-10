import os
import re
import subprocess
import tempfile
from typing import List

from app.schemas import EditItem, SplitLayout
from app.services.packager_bento4 import optimize_with_bento4


def _sanitize_color(color: str) -> str:
    c = (color or "white").strip()
    if c.startswith("#"):
        return c
    return c.replace("'", "")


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


def _overlay_filters(items: List[EditItem], base_label: str) -> tuple:
    parts = []
    current = base_label
    idx = 0

    for item in items:
        out = f"[ov{idx}]"
        enable = f"enable='between(t,{item.startTime},{item.endTime})'"
        x_px = f"w*{item.x}"
        y_px = f"h*{item.y}"

        if item.type == "subtitle" and item.content:
            text = _escape_drawtext(item.content)
            color = _sanitize_color(item.color or "white")
            size = item.fontSize or 36
            parts.append(
                f"{current}drawtext=text='{text}':x={x_px}:y={y_px}:fontsize={size}:"
                f"fontcolor={color}:{enable}{out};"
            )
            current = out
            idx += 1
            continue

        if item.type == "emoji" and item.content:
            text = _escape_drawtext(item.content)
            size = (item.fontSize or 48) * int(max(item.scaleX, item.scaleY))
            parts.append(
                f"{current}drawtext=text='{text}':x={x_px}:y={y_px}:fontsize={size}:"
                f"fontcolor=white:{enable}{out};"
            )
            current = out
            idx += 1
            continue

        if item.type == "shape":
            w_ratio = (item.width or 0.1) * item.scaleX
            h_ratio = (item.height or 0.1) * item.scaleY
            color = _sanitize_color(item.color or "#00FF66")
            st = item.shapeType or "rect"

            if st == "rect":
                w_px = f"w*{w_ratio}"
                h_px = f"h*{h_ratio}"
                parts.append(
                    f"{current}drawbox=x={x_px}:y={y_px}:w={w_px}:h={h_px}:"
                    f"color={color}:t=3:{enable}{out};"
                )
            elif st == "circle":
                # 근사: 정사각형 박스 + 큰 border radius 대신 원문자
                r = int(40 * item.scaleX)
                parts.append(
                    f"{current}drawtext=text='●':x={x_px}:y={y_px}:fontsize={r}:"
                    f"fontcolor={color}:{enable}{out};"
                )
            elif st == "line":
                parts.append(
                    f"{current}drawbox=x={x_px}:y={y_px}:w=w*0.3:h=2:"
                    f"color={color}:t=fill:{enable}{out};"
                )
            elif st == "arrow":
                parts.append(
                    f"{current}drawtext=text='➤':x={x_px}:y={y_px}:fontsize=48:"
                    f"fontcolor={color}:{enable}{out};"
                )
            elif st == "triangle":
                parts.append(
                    f"{current}drawtext=text='▲':x={x_px}:y={y_px}:fontsize=48:"
                    f"fontcolor={color}:{enable}{out};"
                )
            elif st == "star":
                parts.append(
                    f"{current}drawtext=text='★':x={x_px}:y={y_px}:fontsize=48:"
                    f"fontcolor={color}:{enable}{out};"
                )
            else:
                w_px = f"w*{w_ratio}"
                h_px = f"h*{h_ratio}"
                parts.append(
                    f"{current}drawbox=x={x_px}:y={y_px}:w={w_px}:h={h_px}:"
                    f"color={color}:t=3:{enable}{out};"
                )

            current = out
            idx += 1

    if not parts:
        return "", current

    return "".join(parts), current


def render_edited_video(
    video_url: str,
    edit_data: List[EditItem],
    split_layout: SplitLayout,
    output_dir: str,
    *,
    max_duration: int = 120,
) -> str:
    os.makedirs(output_dir, exist_ok=True)
    raw_path = os.path.join(output_dir, "raw_output.mp4")
    final_path = os.path.join(output_dir, "final_output.mp4")
    fragmented_path = os.path.join(output_dir, "fragmented_output.mp4")

    split_fc, base = _build_split_filter(split_layout)
    overlay_fc, final_label = _overlay_filters(edit_data, base)

    filter_complex = (split_fc + overlay_fc).strip()
    if not filter_complex:
        map_video = "0:v"
        map_args = []
    else:
        label_clean = final_label.strip("[]")
        if label_clean != "outv":
            filter_complex += f"[{label_clean}]format=yuv420p[outv]"
        map_video = "[outv]"
        map_args = ["-filter_complex", filter_complex]

    cmd = [
        "ffmpeg",
        "-y",
        "-ss",
        "0",
        "-t",
        str(max_duration),
        "-i",
        video_url,
        *map_args,
        "-map",
        map_video,
        "-map",
        "0:a?",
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
        raw_path,
    ]

    subprocess.run(cmd, check=True, capture_output=True, text=True)

    if optimize_with_bento4(raw_path, fragmented_path):
        return fragmented_path
    return raw_path


def safe_filename(title: str) -> str:
    name = re.sub(r"[^\w\s\-가-힣]", "", title).strip() or "video"
    return f"{name[:80]}.mp4"
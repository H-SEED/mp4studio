from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from app.services.opencv_util import require_cv2


def _prepare_frame(frame: np.ndarray) -> np.ndarray:
    if frame.ndim != 3 or frame.shape[2] not in (3, 4):
        raise RuntimeError("지원하지 않는 영상 프레임 형식입니다.")
    if frame.shape[2] == 4:
        frame = frame[:, :, :3]
    if frame.dtype != np.uint8:
        frame = np.clip(frame, 0, 255).astype(np.uint8)
    return np.ascontiguousarray(frame)


def _clamp_bbox(
    x: int, y: int, w: int, h: int, frame_w: int, frame_h: int
) -> Tuple[int, int, int, int]:
    fw = max(1, frame_w)
    fh = max(1, frame_h)
    w = max(8, min(int(w), fw))
    h = max(8, min(int(h), fh))
    x = max(0, min(int(x), fw - w))
    y = max(0, min(int(y), fh - h))
    return x, y, w, h


def _scale_bbox_to_frame(
    bbox_px: Tuple[int, int, int, int],
    src_w: int,
    src_h: int,
    frame_w: int,
    frame_h: int,
) -> Tuple[int, int, int, int]:
    x, y, w, h = bbox_px
    if src_w > 0 and src_h > 0 and (src_w != frame_w or src_h != frame_h):
        sx = frame_w / float(src_w)
        sy = frame_h / float(src_h)
        x = int(round(x * sx))
        y = int(round(y * sy))
        w = int(round(w * sx))
        h = int(round(h * sy))
    return _clamp_bbox(x, y, w, h, frame_w, frame_h)


def _init_tracker(tracker: Any, frame: np.ndarray, x: int, y: int, w: int, h: int) -> None:
    """OpenCV 4.x: bbox는 int 튜플 또는 int32 ndarray (float는 거부됨)."""
    attempts: List[Any] = [
        (int(x), int(y), int(w), int(h)),
        np.array([x, y, w, h], dtype=np.int32),
    ]
    rect_cls = getattr(cv2, "Rect", None) if (cv2 := require_cv2()) else None
    if rect_cls is not None:
        attempts.insert(1, rect_cls(int(x), int(y), int(w), int(h)))

    last_err: Optional[Exception] = None
    for box in attempts:
        try:
            ok = tracker.init(frame, box)
            if ok is False:
                last_err = RuntimeError("tracker.init returned False")
                continue
            return
        except Exception as exc:
            last_err = exc
            continue
    raise RuntimeError(
        f"추적기 초기화에 실패했습니다 (bbox={x},{y},{w},{h}): {last_err}"
    )


def _create_cv_tracker():
    cv2 = require_cv2()
    creators = [
        ("TrackerCSRT_create", None),
        ("TrackerKCF_create", None),
        ("TrackerMOSSE_create", None),
    ]
    for name, legacy in creators:
        if hasattr(cv2, name):
            return getattr(cv2, name)()
    legacy_mod = getattr(cv2, "legacy", None)
    if legacy_mod and hasattr(legacy_mod, "TrackerCSRT_create"):
        return legacy_mod.TrackerCSRT_create()
    raise RuntimeError(
        "OpenCV 추적기를 사용할 수 없습니다. opencv-contrib-python-headless 설치가 필요합니다."
    )


def _smooth_series(values: List[float], window: int = 7) -> List[float]:
    if window <= 1 or len(values) < 3:
        return values
    w = max(1, window | 1)
    half = w // 2
    out: List[float] = []
    for i in range(len(values)):
        lo = max(0, i - half)
        hi = min(len(values), i + half + 1)
        chunk = values[lo:hi]
        out.append(sum(chunk) / len(chunk))
    return out


def track_person_in_video(
    video_path: str,
    *,
    start_time_sec: float,
    bbox_px: Tuple[int, int, int, int],
    smooth_window: int = 7,
    predict_motion: bool = False,
    meta_width: Optional[int] = None,
    meta_height: Optional[int] = None,
) -> Dict[str, Any]:
    """
    start_time_sec 시점의 bbox(x,y,w,h 픽셀)로 CSRT 추적 후 프레임별 중심 좌표 반환.
    """
    cv2 = require_cv2()
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise RuntimeError("영상 파일을 열 수 없습니다.")

    fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
    if not math.isfinite(fps) or fps < 1:
        fps = 30.0
    frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)

    start_frame = max(0, int(round(start_time_sec * fps)))
    if frame_count > 0:
        start_frame = min(start_frame, max(0, frame_count - 1))

    cap.set(cv2.CAP_PROP_POS_FRAMES, start_frame)
    ok, frame = cap.read()
    if not ok or frame is None:
        cap.release()
        raise RuntimeError("추적 시작 프레임을 읽을 수 없습니다.")

    frame = _prepare_frame(frame)
    frame_h, frame_w = frame.shape[:2]
    width = frame_w or width
    height = frame_h or height
    src_w = meta_width or width
    src_h = meta_height or height

    x, y, w, h = _scale_bbox_to_frame(bbox_px, src_w, src_h, frame_w, frame_h)

    tracker = _create_cv_tracker()
    _init_tracker(tracker, frame, x, y, w, h)

    points: List[Dict[str, int]] = []
    frame_idx = start_frame
    last: Optional[Dict[str, int]] = None

    while True:
        if frame_idx == start_frame:
            cx = x + w // 2
            cy = y + h // 2
            last = {"frame": frame_idx, "cx": cx, "cy": cy, "w": w, "h": h}
            points.append(last)
            frame_idx += 1
            continue

        ok, frame = cap.read()
        if not ok or frame is None:
            break

        frame = _prepare_frame(frame)
        success, box = tracker.update(frame)
        if success:
            bx, by, bw, bh = [int(v) for v in box]
            bw = max(8, bw)
            bh = max(8, bh)
            last = {
                "frame": frame_idx,
                "cx": bx + bw // 2,
                "cy": by + bh // 2,
                "w": bw,
                "h": bh,
            }
        elif last is not None:
            last = {**last, "frame": frame_idx}
        else:
            last = {
                "frame": frame_idx,
                "cx": x + w // 2,
                "cy": y + h // 2,
                "w": w,
                "h": h,
            }
        points.append(last)
        frame_idx += 1

    cap.release()

    if not points:
        raise RuntimeError("추적 결과가 비었습니다.")

    cx_list = _smooth_series([float(p["cx"]) for p in points], smooth_window)
    cy_list = _smooth_series([float(p["cy"]) for p in points], smooth_window)
    for i, p in enumerate(points):
        p["cx"] = int(round(cx_list[i]))
        p["cy"] = int(round(cy_list[i]))

    if predict_motion and len(points) >= 2:
        # 짧은 선형 외삽(1프레임) — 급격한 드리프트는 스무딩이 담당
        pass

    return {
        "fps": fps,
        "width": width,
        "height": height,
        "start_frame": start_frame,
        "points": points,
    }
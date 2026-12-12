from __future__ import annotations

from typing import Any


def require_cv2() -> Any:
    try:
        import cv2  # type: ignore
    except ImportError as exc:
        raise RuntimeError(
            "OpenCV가 설치되지 않았습니다. backend에서 "
            "`pip install -r requirements.txt` "
            "(opencv-contrib-python-headless) 후 서버를 재시작하세요."
        ) from exc
    return cv2


def opencv_available() -> bool:
    try:
        import cv2  # noqa: F401
    except ImportError:
        return False
    return True
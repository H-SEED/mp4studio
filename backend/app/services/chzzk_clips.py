import re
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

import httpx


@dataclass
class ChzzkClipExtract:
    source_url: str
    title: str
    thumbnail: Optional[str]
    duration: Optional[float]
    http_headers: Dict[str, str]


CHZZK_CLIP_RE = re.compile(
    r"https?://(?:m\.)?chzzk\.naver\.com/clips/(?P<id>[A-Za-z0-9]+)",
    re.I,
)

_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept": "*/*",
}


def match_chzzk_clip_url(url: str) -> Optional[str]:
    m = CHZZK_CLIP_RE.match(url.strip())
    return m.group("id") if m else None


def _collect_mp4_urls(node: Any) -> List[Tuple[int, str]]:
    found: List[Tuple[int, str]] = []

    if isinstance(node, dict):
        mime = node.get("@mimeType") or node.get("mimeType") or ""
        bandwidth = int(node.get("@bandwidth") or node.get("bandwidth") or 0)
        base = node.get("BaseURL")
        if mime == "video/mp4" and base:
            if isinstance(base, list):
                for item in base:
                    if isinstance(item, str) and item.startswith("http"):
                        found.append((bandwidth, item))
            elif isinstance(base, str) and base.startswith("http"):
                found.append((bandwidth, base))
        for val in node.values():
            found.extend(_collect_mp4_urls(val))
    elif isinstance(node, list):
        for item in node:
            found.extend(_collect_mp4_urls(item))

    return found


def _pick_mp4_url(card_json: Dict[str, Any]) -> str:
    candidates = _collect_mp4_urls(card_json)
    if not candidates:
        raise RuntimeError("치지직 클립 MP4 URL을 찾을 수 없습니다.")
    return max(candidates, key=lambda item: item[0])[1]


def extract_chzzk_clip(page_url: str) -> ChzzkClipExtract:
    clip_id = match_chzzk_clip_url(page_url)
    if not clip_id:
        raise RuntimeError("치지직 클립 URL이 아닙니다.")

    referer = f"https://chzzk.naver.com/clips/{clip_id}"
    headers = {**_HEADERS, "Referer": referer}

    with httpx.Client(timeout=30.0, verify=False, follow_redirects=True) as client:
        detail = client.get(
            f"https://api.chzzk.naver.com/service/v1/clips/{clip_id}/detail",
            params={"optionalProperties": "COMMENT"},
            headers=headers,
        )
        detail.raise_for_status()
        detail_json = detail.json()
        if detail_json.get("code") != 200:
            raise RuntimeError(detail_json.get("message") or "치지직 클립 정보 조회 실패")

        content = detail_json.get("content") or {}
        video_id_naver = content.get("videoId")
        title = content.get("clipTitle") or "chzzk_clip"
        thumbnail = content.get("thumbnailImageUrl")
        duration = content.get("duration")

        if not video_id_naver:
            raise RuntimeError("치지직 videoId를 찾을 수 없습니다.")

        card = client.get(
            "https://api-videohub.naver.com/shortformhub/feeds/v8/card",
            params={
                "serviceType": "CHZZK",
                "seedMediaId": video_id_naver,
                "mediaType": "VOD",
            },
            headers=headers,
        )
        card.raise_for_status()
        card_json = card.json()

    stream_url = _pick_mp4_url(card_json)

    return ChzzkClipExtract(
        source_url=stream_url,
        title=title,
        thumbnail=thumbnail,
        duration=float(duration) if duration is not None else None,
        http_headers=headers,
    )
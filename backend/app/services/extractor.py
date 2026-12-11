import json
import os
import re
import shutil
import subprocess
import uuid
from dataclasses import dataclass
from typing import Any, Dict, Optional, Tuple

from app.services.chzzk_clips import extract_chzzk_clip, match_chzzk_clip_url


@dataclass
class VideoSession:
    video_id: str
    source_url: str
    title: str
    thumbnail: Optional[str]
    duration: Optional[float]
    page_url: str
    stream_kind: str = "progressive"  # progressive | hls
    http_headers: Optional[Dict[str, str]] = None
    cookie: Optional[str] = None
    audio_url: Optional[str] = None  # YouTube 등 분리 오디오
    remux_hls_url: Optional[str] = None  # SOOP 등 — m3u8을 /api/stream에서 ffmpeg 리먹스


SESSIONS: Dict[str, VideoSession] = {}

YT_DLP_BIN = os.environ.get("YT_DLP_PATH") or shutil.which("yt-dlp") or "yt-dlp"
YT_DLP_NO_CHECK_CERT = os.getenv("YT_DLP_NO_CHECK_CERT", "1") != "0"

# HLS보다 직접 MP4(https) 우선 → 브라우저 <video> 재생 안정
YT_DLP_FORMAT = (
    "best[ext=mp4][protocol=https][vcodec!=none][acodec!=none]/"
    "bestvideo[ext=mp4][protocol=https]+bestaudio[ext=m4a][protocol=https]/"
    "bestvideo[protocol=https]+bestaudio[protocol=https]/"
    "best[protocol=https]/best"
)


def normalize_input_url(url: str) -> str:
    u = url.strip()

    yt_shorts = re.match(
        r"https?://(?:www\.)?youtube\.com/shorts/(?P<id>[\w-]+)",
        u,
        re.I,
    )
    if yt_shorts:
        return f"https://www.youtube.com/watch?v={yt_shorts.group('id')}"

    soop_catch = re.match(
        r"(https?://vod\.sooplive\.(?:com|co\.kr)/player/\d+)/catch/?(?:[?#].*)?$",
        u,
        re.I,
    )
    if soop_catch:
        return soop_catch.group(1)

    return u


def is_soop_spkt_hls_url(stream_url: str) -> bool:
    """숲 VOD/캐치 — vod-*-cdn.sooplive.com/spkt/.../manifest.m3u8"""
    low = (stream_url or "").lower()
    return "sooplive" in low and "/spkt/" in low and ".m3u8" in low


def _fmt_is_https(f: Dict[str, Any]) -> bool:
    proto = str(f.get("protocol") or "")
    url = str(f.get("url") or "")
    if "m3u8" in proto or ".m3u8" in url:
        return False
    return proto in ("https", "http") or url.startswith("http")


def pick_stream_from_info(info: Dict[str, Any]) -> Tuple[str, Dict[str, Any], Optional[str]]:
    """Returns (video_url, meta, optional_audio_url)."""
    top_url = info.get("url")
    if top_url and "m3u8" not in str(top_url):
        return top_url, info, None

    requested = info.get("requested_formats") or []
    if len(requested) >= 2:
        video_f = next(
            (
                f
                for f in requested
                if f.get("url")
                and f.get("vcodec") not in (None, "none")
                and f.get("acodec") in (None, "none")
            ),
            None,
        )
        audio_f = next(
            (
                f
                for f in requested
                if f.get("url")
                and f.get("acodec") not in (None, "none")
                and f.get("vcodec") in (None, "none")
            ),
            None,
        )
        if video_f and audio_f:
            return video_f["url"], video_f, audio_f["url"]

    formats = info.get("formats") or []

    combined = [
        f
        for f in formats
        if _fmt_is_https(f)
        and f.get("vcodec") not in (None, "none")
        and f.get("acodec") not in (None, "none")
    ]
    if combined:
        best = max(combined, key=lambda x: (x.get("height") or 0, x.get("tbr") or 0))
        return best["url"], best, None

    video_only = [
        f
        for f in formats
        if _fmt_is_https(f) and f.get("vcodec") not in (None, "none")
    ]
    audio_only = [
        f
        for f in formats
        if _fmt_is_https(f) and f.get("acodec") not in (None, "none")
    ]
    if video_only and audio_only:
        v = max(video_only, key=lambda x: (x.get("height") or 0, x.get("tbr") or 0))
        a = max(audio_only, key=lambda x: (x.get("tbr") or 0))
        return v["url"], v, a["url"]

    hls = [
        f
        for f in formats
        if f.get("url") and "m3u8" in str(f.get("protocol") or "")
    ]
    if hls:
        spkt_hls = [
            f for f in hls if "/spkt/" in str(f.get("url") or "").lower()
        ]
        pool = spkt_hls if spkt_hls else hls
        best = max(pool, key=lambda x: (x.get("height") or 0, x.get("tbr") or 0))
        return best["url"], best, None

    if top_url:
        return top_url, info, None

    for f in reversed(formats):
        if f.get("url"):
            return f["url"], f, None

    manifest = info.get("manifest_url")
    if manifest:
        return manifest, {"url": manifest, "protocol": "m3u8"}, None

    raise RuntimeError("스트림 URL을 찾을 수 없습니다.")


def detect_stream_kind(video_url: str, meta: Dict[str, Any], audio_url: Optional[str]) -> str:
    if audio_url:
        return "progressive"
    protocol = str(meta.get("protocol") or "")
    ext = str(meta.get("ext") or "")
    if (
        "m3u8" in video_url
        or protocol.startswith("m3u8")
        or "m3u8" in protocol
        or ext == "m3u8"
    ):
        return "hls"
    return "progressive"


def extract_video_info(url: str) -> VideoSession:
    page_url = url.strip()

    if match_chzzk_clip_url(page_url):
        clip = extract_chzzk_clip(page_url)
        video_id = str(uuid.uuid4())
        session = VideoSession(
            video_id=video_id,
            source_url=clip.source_url,
            title=clip.title,
            thumbnail=clip.thumbnail,
            duration=clip.duration,
            page_url=page_url,
            stream_kind="progressive",
            http_headers=clip.http_headers,
            cookie=None,
            audio_url=None,
        )
        SESSIONS[video_id] = session
        return session

    fetch_url = normalize_input_url(page_url)

    command = [
        YT_DLP_BIN,
        "-j",
        "--no-playlist",
        "--no-warnings",
    ]
    if YT_DLP_NO_CHECK_CERT:
        command.append("--no-check-certificates")
    command.extend(["-f", YT_DLP_FORMAT, fetch_url])

    result = subprocess.run(command, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        stderr = result.stderr.strip() or result.stdout.strip()
        raise RuntimeError(
            f"yt-dlp 실패: {stderr}\n"
            f"(사용 URL: {fetch_url}, yt-dlp: {YT_DLP_BIN})"
        )

    info = json.loads(result.stdout)
    video_url, fmt_meta, audio_url = pick_stream_from_info(info)
    stream_kind = detect_stream_kind(video_url, {**info, **fmt_meta}, audio_url)

    remux_hls: Optional[str] = None
    page_low = page_url.lower()
    src_low = video_url.lower()
    # 숲 spkt HLS는 CDN m3u8/세그먼트를 /api/hls 로 프록시 (ffmpeg 리먹스는 fMP4에서 실패)
    if (
        stream_kind == "hls"
        and ("sooplive" in page_low or "sooplive" in src_low)
        and not is_soop_spkt_hls_url(video_url)
    ):
        remux_hls = video_url
        stream_kind = "progressive"

    raw_headers = info.get("http_headers") or fmt_meta.get("http_headers") or {}
    http_headers = {str(k): str(v) for k, v in raw_headers.items()}
    cookie = info.get("cookies") or fmt_meta.get("cookies")
    if isinstance(cookie, str) and ";" in cookie and "Domain=" in cookie:
        cookie = cookie.split("; Domain=")[0]

    video_id = str(uuid.uuid4())
    session = VideoSession(
        video_id=video_id,
        source_url=video_url,
        title=info.get("title", "video"),
        thumbnail=info.get("thumbnail"),
        duration=info.get("duration"),
        page_url=page_url,
        stream_kind=stream_kind,
        http_headers=http_headers,
        cookie=cookie if isinstance(cookie, str) else None,
        audio_url=audio_url,
        remux_hls_url=remux_hls,
    )
    SESSIONS[video_id] = session
    return session


def get_session(video_id: str) -> Optional[VideoSession]:
    return SESSIONS.get(video_id)
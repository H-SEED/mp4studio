import re
from typing import Dict, Optional
from urllib.parse import quote, urljoin, urlparse


_URI_ATTR_RE = re.compile(r'URI="([^"]+)"')


def manifest_base_url(manifest_url: str) -> str:
    """manifest.m3u8 가 있는 디렉터리 URL (상대 세그먼트 해석용)."""
    if not manifest_url:
        return manifest_url
    if manifest_url.endswith(".m3u8") or ".m3u8?" in manifest_url:
        base, _, _ = manifest_url.partition(".m3u8")
        return base.rsplit("/", 1)[0] + "/"
    parsed = urlparse(manifest_url)
    path = parsed.path.rsplit("/", 1)[0] + "/"
    return f"{parsed.scheme}://{parsed.netloc}{path}"


def to_absolute(manifest_url: str, reference: str) -> str:
    ref = reference.strip().strip('"')
    if ref.startswith("http://") or ref.startswith("https://"):
        return ref
    return urljoin(manifest_url, ref)


def is_url_allowed(absolute_url: str, allowed_prefixes: list) -> bool:
    for prefix in allowed_prefixes:
        if absolute_url.startswith(prefix):
            return True
    parsed = urlparse(absolute_url)
    return parsed.scheme in ("http", "https") and bool(parsed.netloc)


def rewrite_manifest(
    body: str,
    manifest_url: str,
    video_id: str,
    api_origin: str,
) -> str:
    """세그먼트·중첩 m3u8 URI를 백엔드 프록시 URL로 치환."""

    def proxify_ref(ref: str) -> str:
        absolute = to_absolute(manifest_url, ref)
        encoded = quote(absolute, safe="")
        path_part = absolute.split("?", 1)[0].lower()
        if path_part.endswith(".m3u8"):
            return f"{api_origin}/api/hls/{video_id}/media.m3u8?u={encoded}"
        return f"{api_origin}/api/hls/{video_id}/seg?u={encoded}"

    out_lines = []
    for line in body.splitlines():
        if not line.strip():
            out_lines.append(line)
            continue

        if line.startswith("#"):
            def replace_uri(match: re.Match) -> str:
                inner = match.group(1)
                return f'URI="{proxify_ref(inner)}"'

            out_lines.append(_URI_ATTR_RE.sub(replace_uri, line))
            continue

        # 미디어 세그먼트 URI 라인
        parts = line.split(",", 1)
        if len(parts) == 2:
            out_lines.append(f"{parts[0]},{proxify_ref(parts[1])}")
        else:
            out_lines.append(proxify_ref(line))

    return "\n".join(out_lines) + "\n"


def build_allowed_prefixes(source_url: str, page_url: Optional[str] = None) -> list:
    prefixes = []
    for url in (source_url, page_url):
        if not url:
            continue
        parsed = urlparse(url)
        if parsed.scheme and parsed.netloc:
            prefixes.append(f"{parsed.scheme}://{parsed.netloc}")
    base = manifest_base_url(source_url)
    if base.startswith("http"):
        prefixes.append(base.split("/", 3)[0] + "//" + urlparse(base).netloc)
    return list(dict.fromkeys(prefixes))


def session_request_headers(session, target_url: Optional[str] = None) -> Dict[str, str]:
    headers = dict(getattr(session, "http_headers", None) or {})
    headers.setdefault(
        "User-Agent",
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    )
    headers.setdefault("Accept", "*/*")

    page = (session.page_url or "").lower()
    tgt = (target_url or session.source_url or "").lower()

    if "googlevideo.com" in tgt or "youtube.com" in page:
        headers["Referer"] = "https://www.youtube.com/"
        headers["Origin"] = "https://www.youtube.com"
    elif "chzzk.naver.com" in page or "pstatic.net" in tgt:
        clip_ref = session.page_url or "https://chzzk.naver.com/"
        headers["Referer"] = clip_ref
    elif "sooplive" in page or "sooplive" in tgt:
        headers["Referer"] = session.page_url or "https://vod.sooplive.com/"
    elif session.page_url:
        headers.setdefault("Referer", session.page_url)

    cookie = getattr(session, "cookie", None)
    if cookie:
        headers["Cookie"] = cookie
    return headers


def guess_segment_media_type(target_url: str) -> str:
    low = target_url.lower()
    if ".m3u8" in low:
        return "application/vnd.apple.mpegurl"
    if ".ts" in low.split("?")[0]:
        return "video/mp2t"
    if ".m4s" in low or "/init" in low or "byterange" in low:
        return "video/mp4"
    if "googlevideo.com" in low or "videoplayback" in low:
        return "video/mp4"
    return "application/octet-stream"
import subprocess
from typing import Dict, Iterator, Optional


def _header_block(headers: Dict[str, str]) -> str:
    lines = []
    for key, value in headers.items():
        if key.lower() in ("host", "content-length", "connection"):
            continue
        lines.append(f"{key}: {value}")
    return "\r\n".join(lines) + "\r\n\r\n"


def iter_merged_mp4(
    video_url: str,
    audio_url: str,
    headers: Optional[Dict[str, str]] = None,
) -> Iterator[bytes]:
    """YouTube 등 분리된 video+audio URL을 ffmpeg로 묶어 MP4 스트림 생성."""
    hdr = _header_block(headers or {})
    cmd = [
        "ffmpeg",
        "-loglevel",
        "error",
        "-nostdin",
        "-headers",
        hdr,
        "-i",
        video_url,
        "-headers",
        hdr,
        "-i",
        audio_url,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c",
        "copy",
        "-movflags",
        "frag_keyframe+empty_moov+faststart",
        "-f",
        "mp4",
        "pipe:1",
    ]
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    assert proc.stdout is not None
    try:
        while True:
            chunk = proc.stdout.read(1024 * 256)
            if not chunk:
                break
            yield chunk
        code = proc.wait(timeout=30)
        if code != 0:
            err = (proc.stderr.read() if proc.stderr else b"").decode(errors="replace")
            raise RuntimeError(f"ffmpeg 병합 실패: {err[:500]}")
    finally:
        if proc.poll() is None:
            proc.kill()


def iter_hls_remux(
    m3u8_url: str,
    headers: Optional[Dict[str, str]] = None,
) -> Iterator[bytes]:
    """SOOP 등 fMP4/HLS(m3u8) → 브라우저 재생용 fragmented MP4."""
    hdr = _header_block(headers or {})
    cmd = [
        "ffmpeg",
        "-loglevel",
        "error",
        "-nostdin",
        "-headers",
        hdr,
        "-i",
        m3u8_url,
        "-c",
        "copy",
        "-movflags",
        "frag_keyframe+empty_moov+faststart",
        "-f",
        "mp4",
        "pipe:1",
    ]
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    assert proc.stdout is not None
    try:
        while True:
            chunk = proc.stdout.read(1024 * 256)
            if not chunk:
                break
            yield chunk
        code = proc.wait(timeout=120)
        if code != 0:
            err = (proc.stderr.read() if proc.stderr else b"").decode(errors="replace")
            raise RuntimeError(f"ffmpeg HLS 리먹스 실패: {err[:500]}")
    finally:
        if proc.poll() is None:
            proc.kill()
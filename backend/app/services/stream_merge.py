import subprocess
from typing import Dict, Iterator, Optional


def _header_block(headers: Dict[str, str]) -> str:
    lines = []
    for key, value in headers.items():
        if key.lower() in ("host", "content-length", "connection"):
            continue
        lines.append(f"{key}: {value}")
    return "\r\n".join(lines) + "\r\n\r\n"


def _stop_proc(proc: subprocess.Popen) -> None:
    if proc.poll() is not None:
        return
    proc.kill()
    try:
        proc.wait(timeout=10)
    except subprocess.TimeoutExpired:
        proc.kill()


def _iter_ffmpeg_stdout(
    proc: subprocess.Popen,
    *,
    wait_timeout: int = 120,
    error_label: str,
) -> Iterator[bytes]:
    """ffmpeg pipe stdout → bytes. 시청자 조기 종료(SIGPIPE 등)는 오류로 올리지 않음."""
    assert proc.stdout is not None
    bytes_sent = 0
    client_gone = False
    try:
        while True:
            chunk = proc.stdout.read(1024 * 256)
            if not chunk:
                break
            bytes_sent += len(chunk)
            yield chunk
    except GeneratorExit:
        client_gone = True
        raise
    finally:
        _stop_proc(proc)
        if client_gone:
            return

        code = proc.returncode
        if code is None:
            try:
                code = proc.wait(timeout=wait_timeout)
            except subprocess.TimeoutExpired:
                _stop_proc(proc)
                code = proc.returncode

        if code == 0:
            return

        err = ""
        if proc.stderr:
            err = proc.stderr.read().decode(errors="replace").strip()

        # 클라이언트가 스트림을 끊으면 stderr가 비고 exit != 0 인 경우가 많음
        if bytes_sent > 0 and not err:
            return
        if code in (141, 224, 255) and bytes_sent > 0:
            return

        msg = err[:500] if err else f"exit code {code}"
        raise RuntimeError(f"{error_label}: {msg}")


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
    yield from _iter_ffmpeg_stdout(proc, wait_timeout=30, error_label="ffmpeg 병합 실패")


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
    yield from _iter_ffmpeg_stdout(
        proc, wait_timeout=120, error_label="ffmpeg HLS 리먹스 실패"
    )
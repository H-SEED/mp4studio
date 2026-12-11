import os
import subprocess
from typing import Dict, Optional

from app.services.extractor import (
    YT_DLP_BIN,
    YT_DLP_NO_CHECK_CERT,
    VideoSession,
    is_soop_spkt_hls_url,
    normalize_input_url,
)
from app.services.hls_proxy import session_request_headers
from app.services.stream_merge import _header_block


def _resolve_input_url(session: VideoSession, api_origin: str) -> str:
    if session.remux_hls_url:
        return session.remux_hls_url
    if session.stream_kind == "hls":
        base = api_origin.rstrip("/")
        return f"{base}/api/hls/{session.video_id}/index.m3u8"
    return session.source_url


def _ytdlp_soop_to_file(
    session: VideoSession,
    output_path: str,
    max_duration: int,
) -> None:
    """숲 spkt fMP4 HLS는 ffmpeg -i m3u8가 깨지므로 yt-dlp로 MP4 확보."""
    fetch_url = normalize_input_url(session.page_url)
    cmd = [
        YT_DLP_BIN,
        "--no-playlist",
        "--no-warnings",
        "-f",
        "bestvideo*+bestaudio/best",
        "--merge-output-format",
        "mp4",
        "-o",
        output_path,
    ]
    if YT_DLP_NO_CHECK_CERT:
        cmd.append("--no-check-certificates")
    cmd.append(fetch_url)

    result = subprocess.run(cmd, capture_output=True, text=True, timeout=900)
    if result.returncode != 0:
        err = (result.stderr or result.stdout or "yt-dlp 오류").strip()
        raise RuntimeError(err[:800])

    if max_duration > 0 and os.path.isfile(output_path):
        trimmed = output_path + ".trim.mp4"
        trim_cmd = [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-nostdin",
            "-i",
            output_path,
            "-t",
            str(int(max_duration)),
            "-c",
            "copy",
            "-movflags",
            "+faststart",
            trimmed,
        ]
        trim_result = subprocess.run(
            trim_cmd, capture_output=True, text=True, timeout=300
        )
        if (
            trim_result.returncode == 0
            and os.path.isfile(trimmed)
            and os.path.getsize(trimmed) > 0
        ):
            os.replace(trimmed, output_path)
        elif os.path.isfile(trimmed):
            os.remove(trimmed)


def _run_ffmpeg(cmd: list, *, timeout: int = 900) -> None:
    result = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    if result.returncode != 0:
        err = (result.stderr or result.stdout or "ffmpeg 오류").strip()
        raise RuntimeError(err[:800])


def _ffmpeg_input_to_file(
    input_url: str,
    headers: Dict[str, str],
    output_path: str,
    max_duration: int,
) -> None:
    hdr = _header_block(headers)
    base = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-nostdin",
        "-headers",
        hdr,
        "-i",
        input_url,
        "-t",
        str(max_duration),
    ]
    copy_cmd = base + [
        "-map",
        "0:v:0?",
        "-map",
        "0:a:0?",
        "-c",
        "copy",
        "-bsf:a",
        "aac_adtstoasc",
        "-max_muxing_queue_size",
        "4096",
        "-movflags",
        "+faststart",
        output_path,
    ]
    result = subprocess.run(copy_cmd, capture_output=True, text=True, timeout=900)
    if (
        result.returncode == 0
        and os.path.isfile(output_path)
        and os.path.getsize(output_path) > 0
    ):
        return

    transcode_cmd = base + [
        "-map",
        "0:v:0?",
        "-map",
        "0:a:0?",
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
        output_path,
    ]
    _run_ffmpeg(transcode_cmd)


def _ffmpeg_merge_to_file(
    video_url: str,
    audio_url: str,
    headers: Dict[str, str],
    output_path: str,
    max_duration: int,
) -> None:
    hdr = _header_block(headers)
    cmd = [
        "ffmpeg",
        "-y",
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
        "-t",
        str(max_duration),
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c",
        "copy",
        "-movflags",
        "+faststart",
        output_path,
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=900)
    if (
        result.returncode == 0
        and os.path.isfile(output_path)
        and os.path.getsize(output_path) > 0
    ):
        return

    transcode_cmd = [
        "ffmpeg",
        "-y",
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
        "-t",
        str(max_duration),
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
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
        output_path,
    ]
    _run_ffmpeg(transcode_cmd)


def materialize_source_mp4(
    session: VideoSession,
    work_dir: str,
    max_duration: int,
    *,
    api_origin: str,
) -> str:
    """재생용 HTTP 스트림 대신, 내보내기용 로컬 MP4를 한 번에 생성."""
    os.makedirs(work_dir, exist_ok=True)
    out = os.path.join(work_dir, "source.mp4")
    if is_soop_spkt_hls_url(session.source_url):
        _ytdlp_soop_to_file(session, out, max_duration)
    elif session.audio_url:
        input_url = _resolve_input_url(session, api_origin)
        headers = session_request_headers(session, input_url)
        _ffmpeg_merge_to_file(
            session.source_url,
            session.audio_url,
            headers,
            out,
            max_duration,
        )
    else:
        input_url = _resolve_input_url(session, api_origin)
        headers = session_request_headers(session, input_url)
        _ffmpeg_input_to_file(input_url, headers, out, max_duration)

    if not os.path.isfile(out) or os.path.getsize(out) == 0:
        raise RuntimeError("다운로드용 소스 MP4를 만들지 못했습니다.")
    return out
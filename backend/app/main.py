import asyncio
import os
import shutil
import tempfile
import uuid
from pathlib import Path
from typing import Dict, Iterable

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response, StreamingResponse
from urllib.parse import quote, unquote

from app.schemas import ExportRequest, ExportResponse, ExtractRequest, ExtractResponse
from app.services.encoder_ffmpeg import probe_duration_sec, render_edited_video, safe_filename
from app.services.export_source import materialize_source_mp4
from app.services.packager_bento4 import optimize_with_bento4
from app.services.extractor import extract_video_info, get_session
from app.services.stream_merge import iter_hls_remux, iter_merged_mp4
from app.services.hls_proxy import (
    build_allowed_prefixes,
    guess_segment_media_type,
    is_url_allowed,
    rewrite_manifest,
    session_request_headers,
)

EXPORT_JOBS: Dict[str, Dict[str, str]] = {}

app = FastAPI(title="Video Editor API", version="1.0.0")

frontend_origin = os.getenv("FRONTEND_ORIGIN", "http://localhost:3000")
api_public_origin = os.getenv("API_PUBLIC_ORIGIN", "http://localhost:8000")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[frontend_origin, "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    """브라우저에서 :8000을 열었을 때 404 대신 안내 (웹 UI는 프론트엔드 :3000)."""
    return {
        "service": "Video Editor API",
        "message": "웹 UI는 FastAPI가 아니라 Next.js 프론트엔드입니다.",
        "open_ui": frontend_origin,
        "api_docs": "/docs",
        "health": "/health",
    }


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/api/extract", response_model=ExtractResponse)
def api_extract(body: ExtractRequest):
    try:
        session = extract_video_info(body.url.strip())
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    if session.stream_kind == "hls" and not session.remux_hls_url:
        stream_path = f"/api/hls/{session.video_id}/index.m3u8"
    else:
        stream_path = f"/api/stream/{session.video_id}"

    return ExtractResponse(
        video_id=session.video_id,
        title=session.title,
        thumbnail=session.thumbnail,
        duration=session.duration,
        stream_url=stream_path,
    )


@app.get("/api/hls/{video_id}/index.m3u8")
async def api_hls_manifest(video_id: str):
    session = get_session(video_id)
    if not session:
        raise HTTPException(status_code=404, detail="세션을 찾을 수 없습니다.")

    body = await _fetch_hls_text(session, session.source_url)
    rewritten = rewrite_manifest(
        body,
        session.source_url,
        video_id,
        api_public_origin.rstrip("/"),
    )
    return Response(
        content=rewritten,
        media_type="application/vnd.apple.mpegurl",
        headers={"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"},
    )


async def _fetch_hls_text(session, manifest_url: str) -> str:
    headers = session_request_headers(session, manifest_url)
    verify = "pstatic.net" not in manifest_url
    async with httpx.AsyncClient(
        timeout=60.0, follow_redirects=True, verify=verify
    ) as client:
        resp = await client.get(manifest_url, headers=headers)
    if resp.status_code >= 400:
        raise HTTPException(
            status_code=502,
            detail=f"HLS manifest 로드 실패 ({resp.status_code})",
        )
    return resp.text


@app.get("/api/hls/{video_id}/media.m3u8")
async def api_hls_sub_manifest(video_id: str, u: str):
    session = get_session(video_id)
    if not session:
        raise HTTPException(status_code=404, detail="세션을 찾을 수 없습니다.")

    manifest_url = unquote(u)
    allowed = build_allowed_prefixes(session.source_url, session.page_url)
    if not is_url_allowed(manifest_url, allowed):
        raise HTTPException(status_code=403, detail="허용되지 않은 manifest URL")

    body = await _fetch_hls_text(session, manifest_url)
    rewritten = rewrite_manifest(
        body,
        manifest_url,
        video_id,
        api_public_origin.rstrip("/"),
    )
    return Response(
        content=rewritten,
        media_type="application/vnd.apple.mpegurl",
        headers={
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "no-store",
        },
    )


@app.get("/api/hls/{video_id}/seg")
async def api_hls_segment(video_id: str, u: str):
    session = get_session(video_id)
    if not session:
        raise HTTPException(status_code=404, detail="세션을 찾을 수 없습니다.")

    target = unquote(u)
    allowed = build_allowed_prefixes(session.source_url, session.page_url)
    if not is_url_allowed(target, allowed):
        raise HTTPException(status_code=403, detail="허용되지 않은 세그먼트 URL")

    headers = session_request_headers(session, target)
    verify = "pstatic.net" not in target
    # 숲 spkt fMP4 세그먼트 — 스트리밍 프록시 시 ReadError가 나서 버퍼링
    buffer_segment = "/spkt/" in target.lower()

    if buffer_segment:
        timeout = httpx.Timeout(120.0, connect=30.0)
        async with httpx.AsyncClient(
            timeout=timeout, follow_redirects=True, verify=verify
        ) as client:
            upstream = await client.get(target, headers=headers)
        if upstream.status_code >= 400:
            raise HTTPException(
                status_code=502,
                detail=f"세그먼트 로드 실패 ({upstream.status_code})",
            )
        media = guess_segment_media_type(target)
        return Response(
            content=upstream.content,
            media_type=media,
            headers={
                "Access-Control-Allow-Origin": "*",
                "Cache-Control": "no-store",
                "Accept-Ranges": "bytes",
                "Content-Length": str(len(upstream.content)),
            },
        )

    async with httpx.AsyncClient(
        timeout=None, follow_redirects=True, verify=verify
    ) as client:
        req = client.build_request("GET", target, headers=headers)
        upstream = await client.send(req, stream=True)
        if upstream.status_code >= 400:
            await upstream.aclose()
            raise HTTPException(
                status_code=502,
                detail=f"세그먼트 로드 실패 ({upstream.status_code})",
            )

        async def iter_bytes():
            try:
                async for chunk in upstream.aiter_bytes(chunk_size=1024 * 256):
                    yield chunk
            finally:
                await upstream.aclose()

    media = guess_segment_media_type(target)
    return StreamingResponse(
        iter_bytes(),
        media_type=media,
        headers={
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "no-store",
            "Accept-Ranges": "bytes",
        },
    )


def _use_buffered_mp4_proxy(session) -> bool:
    """치지직·숲 등 Range(206) 연속 요청 → 요청마다 짧게 프록시 (끊김 오류 방지)."""
    src = session.source_url.lower()
    page = (session.page_url or "").lower()
    if session.audio_url:
        return False
    if "pstatic.net" in src:
        return True
    if "chzzk.naver.com" in page:
        return True
    if "sooplive" in page or "sooplive" in src:
        return True
    if "afreeca" in page:
        return True
    return False


async def _buffered_upstream_get(
    session,
    request: Request,
) -> Response:
    headers = session_request_headers(session, session.source_url)
    range_hdr = request.headers.get("range")
    if range_hdr:
        headers["Range"] = range_hdr

    verify_tls = "pstatic.net" not in session.source_url
    timeout = httpx.Timeout(120.0, connect=30.0)
    async with httpx.AsyncClient(
        timeout=timeout, follow_redirects=True, verify=verify_tls
    ) as client:
        upstream = await client.get(session.source_url, headers=headers)

    if upstream.status_code >= 400:
        raise HTTPException(
            status_code=502,
            detail=f"업스트림 스트림 오류 ({upstream.status_code})",
        )

    cors = {"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"}
    out_headers = {**cors, "Accept-Ranges": "bytes"}
    if upstream.headers.get("content-range"):
        out_headers["Content-Range"] = upstream.headers["content-range"]
    if upstream.headers.get("content-length"):
        out_headers["Content-Length"] = upstream.headers["content-length"]

    return Response(
        content=upstream.content,
        status_code=upstream.status_code,
        media_type=upstream.headers.get("content-type") or "video/mp4",
        headers=out_headers,
    )


@app.head("/api/stream/{video_id}")
async def api_stream_head(video_id: str, request: Request):
    session = get_session(video_id)
    if not session:
        raise HTTPException(status_code=404, detail="세션을 찾을 수 없습니다.")
    if session.audio_url:
        return Response(
            status_code=200,
            headers={
                "Access-Control-Allow-Origin": "*",
                "Accept-Ranges": "bytes",
                "Content-Type": "video/mp4",
            },
        )
    headers = session_request_headers(session, session.source_url)
    headers["Range"] = "bytes=0-0"
    verify_tls = "pstatic.net" not in session.source_url
    async with httpx.AsyncClient(timeout=30.0, verify=verify_tls) as client:
        upstream = await client.get(session.source_url, headers=headers)
    if upstream.status_code >= 400:
        raise HTTPException(status_code=502, detail="업스트림 HEAD 실패")
    out = {
        "Access-Control-Allow-Origin": "*",
        "Accept-Ranges": "bytes",
        "Content-Type": upstream.headers.get("content-type") or "video/mp4",
    }
    if upstream.headers.get("content-range"):
        # bytes=0-0 응답에서 전체 길이 추정은 content-range 파싱 필요
        out["Content-Range"] = upstream.headers["content-range"]
    return Response(status_code=upstream.status_code, headers=out)


@app.get("/api/stream/{video_id}")
async def api_stream(video_id: str, request: Request):
    session = get_session(video_id)
    if not session:
        raise HTTPException(status_code=404, detail="세션을 찾을 수 없습니다.")

    cors = {"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"}

    if session.remux_hls_url:
        headers = session_request_headers(session, session.remux_hls_url)

        def hls_remux_iter() -> Iterable[bytes]:
            try:
                yield from iter_hls_remux(session.remux_hls_url, headers)
            except (BrokenPipeError, ConnectionResetError):
                return

        return StreamingResponse(
            hls_remux_iter(),
            media_type="video/mp4",
            headers={**cors, "Accept-Ranges": "bytes"},
        )

    if _use_buffered_mp4_proxy(session):
        return await _buffered_upstream_get(session, request)

    if session.audio_url:
        headers = session_request_headers(session, session.source_url)

        def merged_iter() -> Iterable[bytes]:
            try:
                yield from iter_merged_mp4(
                    session.source_url,
                    session.audio_url,
                    headers,
                )
            except (BrokenPipeError, ConnectionResetError):
                return

        return StreamingResponse(
            merged_iter(),
            media_type="video/mp4",
            headers={**cors, "Accept-Ranges": "bytes"},
        )

    headers = session_request_headers(session, session.source_url)
    if request.headers.get("range"):
        headers["Range"] = request.headers["range"]

    verify_tls = "pstatic.net" not in session.source_url

    async with httpx.AsyncClient(
        timeout=None, follow_redirects=True, verify=verify_tls
    ) as client:
        upstream = await client.send(
            client.build_request("GET", session.source_url, headers=headers),
            stream=True,
        )
        if upstream.status_code >= 400:
            await upstream.aclose()
            raise HTTPException(
                status_code=502,
                detail=f"업스트림 스트림 오류 ({upstream.status_code})",
            )

        async def iter_bytes():
            try:
                async for chunk in upstream.aiter_bytes(chunk_size=1024 * 256):
                    yield chunk
            except (httpx.ReadError, httpx.StreamError, asyncio.CancelledError):
                pass
            finally:
                await upstream.aclose()

        out_headers = {**cors, "Accept-Ranges": "bytes"}
        if upstream.headers.get("content-range"):
            out_headers["Content-Range"] = upstream.headers["content-range"]
        if upstream.headers.get("content-length"):
            out_headers["Content-Length"] = upstream.headers["content-length"]

        return StreamingResponse(
            iter_bytes(),
            status_code=upstream.status_code,
            media_type=upstream.headers.get("content-type") or "video/mp4",
            headers=out_headers,
        )


@app.post("/api/export", response_model=ExportResponse)
def api_export(body: ExportRequest):
    session = get_session(body.video_id)
    if not session:
        raise HTTPException(status_code=404, detail="영상 세션을 찾을 수 없습니다.")

    job_id = str(uuid.uuid4())
    work_dir = tempfile.mkdtemp(prefix="video_export_")

    try:
        meta_dur = float(session.duration) if session.duration else 0.0
        cap_dur = int(min(meta_dur + 5, 600)) if meta_dur > 0 else 125
        source_path = materialize_source_mp4(
            session,
            work_dir,
            cap_dur,
            api_origin=api_public_origin,
        )
        probed = probe_duration_sec(source_path)
        max_dur = int(probed + 1) if probed > 0 else cap_dur
        if meta_dur > 0:
            max_dur = min(max_dur, int(meta_dur) + 2)
        has_png = any(it.overlayPng for it in body.edit_data)
        plain = body.split_layout.type == "1" and not has_png
        if plain:
            output_path = source_path
            frag_path = os.path.join(work_dir, "fragmented_output.mp4")
            if optimize_with_bento4(source_path, frag_path):
                output_path = frag_path
        else:
            output_path = render_edited_video(
                source_path,
                body.edit_data,
                body.split_layout,
                work_dir,
                max_duration=max_dur,
            )
        filename = safe_filename(session.title)
        EXPORT_JOBS[job_id] = {"path": output_path, "filename": filename}

        return ExportResponse(
            download_url=f"/api/download/{job_id}",
            filename=filename,
        )
    except Exception as e:
        shutil.rmtree(work_dir, ignore_errors=True)
        raise HTTPException(status_code=500, detail=f"인코딩 실패: {e}") from e


def _attachment_disposition(filename: str) -> str:
    ascii_fallback = filename.encode("ascii", "ignore").decode().strip() or "video.mp4"
    return (
        f'attachment; filename="{ascii_fallback}"; filename*=UTF-8\'\'{quote(filename)}'
    )


@app.get("/api/download/{job_id}")
def api_download(job_id: str):
    job = EXPORT_JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="다운로드 파일을 찾을 수 없습니다.")
    path = job.get("path", "")
    filename = job.get("filename") or "video.mp4"
    if not path or not Path(path).is_file():
        raise HTTPException(status_code=404, detail="다운로드 파일을 찾을 수 없습니다.")

    return FileResponse(
        path,
        media_type="video/mp4",
        filename=filename,
        headers={"Content-Disposition": _attachment_disposition(filename)},
    )


@app.on_event("shutdown")
def shutdown_cleanup():
    for job in EXPORT_JOBS.values():
        parent = Path(job.get("path", "")).parent
        if parent.exists():
            shutil.rmtree(parent, ignore_errors=True)
    EXPORT_JOBS.clear()
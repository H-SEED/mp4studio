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

from app.schemas import (
    ExportRequest,
    ExportResponse,
    ExtractRequest,
    ExtractResponse,
    TrackRequest,
    CropExportRequest,
    GifExportRequest,
    TrackResponse,
    TrackingPoint,
)
from app.services.encoder_ffmpeg import probe_duration_sec, render_edited_video, safe_filename
from app.services.crop_export import encode_cropped_mp4, norm_to_pixels
from app.services.gif_export import render_gif_split
from app.services.export_source import materialize_source_mp4
from app.services.packager_bento4 import optimize_with_bento4
from app.services.reframe_ffmpeg import apply_tracking_reframe
from app.services.opencv_util import opencv_available, require_cv2, tracking_available
from app.services.tracker import track_person_in_video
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
    return {
        "status": "ok",
        "tracking": {
            "opencv": opencv_available(),
            "tracker": tracking_available(),
        },
    }


def _probe_video_dims(media_path: str) -> tuple[int, int]:
    if opencv_available():
        try:
            cv2 = require_cv2()
            cap = cv2.VideoCapture(media_path)
            w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
            h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
            cap.release()
            if w > 0 and h > 0:
                return w, h
        except Exception:
            pass

    import subprocess

    try:
        result = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=width,height",
                "-of",
                "csv=p=0:s=x",
                media_path,
            ],
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
        if result.returncode == 0 and "x" in result.stdout:
            w_str, h_str = result.stdout.strip().split("x", 1)
            w, h = int(w_str), int(h_str)
            if w > 0 and h > 0:
                return w, h
    except Exception:
        pass
    return 0, 0


@app.post("/api/track", response_model=TrackResponse)
def api_track(body: TrackRequest):
    session = get_session(body.video_id)
    if not session:
        raise HTTPException(status_code=404, detail="영상 세션을 찾을 수 없습니다.")

    if not tracking_available():
        raise HTTPException(
            status_code=503,
            detail=(
                "인물 추적에 opencv-contrib-python-headless가 필요합니다. "
                "backend에서 `python3 -m venv .venv && source .venv/bin/activate && "
                "pip install -r requirements.txt` 후 "
                "`.venv/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port 8000` "
                "으로 서버를 실행하세요. (시스템 python의 opencv-python만으로는 CSRT 추적기가 없습니다.)"
            ),
        )

    work_dir = tempfile.mkdtemp(prefix="track_work_")
    try:
        meta_dur = float(session.duration) if session.duration else 0.0
        cap_dur = int(min(meta_dur + 5, 600)) if meta_dur > 0 else 125
        source_path = materialize_source_mp4(
            session,
            work_dir,
            cap_dur,
            api_origin=api_public_origin,
        )
        vw, vh = _probe_video_dims(source_path)
        if vw <= 0 or vh <= 0:
            raise HTTPException(status_code=500, detail="영상 해상도를 확인할 수 없습니다.")

        bx = max(0, round(body.bbox.x * vw))
        by = max(0, round(body.bbox.y * vh))
        bw = max(8, round(body.bbox.w * vw))
        bh = max(8, round(body.bbox.h * vh))
        bx = min(bx, max(0, vw - bw))
        by = min(by, max(0, vh - bh))

        tracked = track_person_in_video(
            source_path,
            start_time_sec=body.time_sec,
            bbox_px=(int(bx), int(by), int(bw), int(bh)),
            meta_width=vw,
            meta_height=vh,
            smooth_window=9 if body.smooth_boundary else 1,
            predict_motion=body.predict_motion,
        )
        points = [TrackingPoint(**p) for p in tracked["points"]]
        return TrackResponse(
            fps=float(tracked["fps"]),
            width=int(tracked["width"]),
            height=int(tracked["height"]),
            start_frame=int(tracked["start_frame"]),
            points=points,
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"추적 실패: {e}") from e
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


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
        reframe = body.reframe
        has_reframe = bool(
            reframe
            and reframe.enabled
            and reframe.points
            and reframe.aspect_ratio != "16:9"
        )
        plain = body.split_layout.type == "1" and not has_png and not has_reframe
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

        if has_reframe and reframe is not None:
            reframed_path = os.path.join(work_dir, "reframed_output.mp4")
            vw = reframe.video_width or _probe_video_dims(output_path)[0]
            vh = reframe.video_height or _probe_video_dims(output_path)[1]
            if vw <= 0 or vh <= 0:
                vw, vh = _probe_video_dims(source_path)
            apply_tracking_reframe(
                output_path,
                reframed_path,
                points=[p.model_dump() for p in reframe.points],
                fps=reframe.fps or 30.0,
                video_w=vw,
                video_h=vh,
                aspect_ratio=reframe.aspect_ratio,
                fix_vertical_center=reframe.fix_center,
                max_duration=max_dur,
            )
            output_path = reframed_path

        filename = safe_filename(session.title)
        EXPORT_JOBS[job_id] = {"path": output_path, "filename": filename}

        return ExportResponse(
            download_url=f"/api/download/{job_id}",
            filename=filename,
        )
    except Exception as e:
        shutil.rmtree(work_dir, ignore_errors=True)
        raise HTTPException(status_code=500, detail=f"인코딩 실패: {e}") from e


def _gif_filename(title: str, fmt: str) -> str:
    base = safe_filename(title).replace(".mp4", "").replace(".MP4", "")
    ext = "webp" if fmt == "webp" else "gif"
    return f"{base}_clips.{ext}"


@app.post("/api/export/gif", response_model=ExportResponse)
def api_export_gif(body: GifExportRequest):
    session = get_session(body.video_id)
    if not session:
        raise HTTPException(status_code=404, detail="영상 세션을 찾을 수 없습니다.")

    job_id = str(uuid.uuid4())
    work_dir = tempfile.mkdtemp(prefix="gif_export_")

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
        max_t = probed if probed > 0 else float(cap_dur)

        seg_pairs: list[tuple[float, float]] = []
        for seg in body.segments:
            start = max(0.0, float(seg.start_time))
            dur = float(seg.duration)
            if start + dur > max_t:
                dur = max(0.5, max_t - start)
            seg_pairs.append((start, dur))

        ext = body.format
        out_path = os.path.join(work_dir, f"output.{ext}")
        render_gif_split(
            source_path,
            out_path,
            segments=seg_pairs,
            fmt=body.format,
            fps=body.fps,
            width=body.width,
        )
        filename = _gif_filename(session.title, ext)
        media = "image/webp" if ext == "webp" else "image/gif"
        EXPORT_JOBS[job_id] = {
            "path": out_path,
            "filename": filename,
            "media_type": media,
        }
        return ExportResponse(
            download_url=f"/api/download/{job_id}",
            filename=filename,
        )
    except Exception as e:
        shutil.rmtree(work_dir, ignore_errors=True)
        raise HTTPException(status_code=500, detail=f"움짤 생성 실패: {e}") from e


@app.post("/api/export/crop", response_model=ExportResponse)
def api_export_crop(body: CropExportRequest):
    session = get_session(body.video_id)
    if not session:
        raise HTTPException(status_code=404, detail="영상 세션을 찾을 수 없습니다.")

    job_id = str(uuid.uuid4())
    work_dir = tempfile.mkdtemp(prefix="crop_export_")

    try:
        meta_dur = float(session.duration) if session.duration else 0.0
        cap_dur = int(min(meta_dur + 5, 600)) if meta_dur > 0 else 125
        source_path = materialize_source_mp4(
            session,
            work_dir,
            cap_dur,
            api_origin=api_public_origin,
        )
        vw, vh = _probe_video_dims(source_path)
        if vw <= 0 or vh <= 0:
            raise HTTPException(status_code=500, detail="영상 해상도를 확인할 수 없습니다.")

        c = body.crop
        cw, ch, cx, cy = norm_to_pixels(
            vw=vw,
            vh=vh,
            x=c.x,
            y=c.y,
            w=c.w,
            h=c.h,
        )
        out_path = os.path.join(work_dir, "cropped_output.mp4")
        encode_cropped_mp4(
            source_path,
            out_path,
            crop_x=cx,
            crop_y=cy,
            crop_w=cw,
            crop_h=ch,
            ratio=body.ratio,
            source_w=vw,
            source_h=vh,
            edit_data=body.edit_data,
            work_dir=work_dir,
        )
        base = safe_filename(session.title).replace(".mp4", "").replace(".MP4", "")
        tag = "9x16" if body.ratio == "9:16" else "1x1"
        filename = f"{base}_crop_{tag}.mp4"
        EXPORT_JOBS[job_id] = {
            "path": out_path,
            "filename": filename,
            "media_type": "video/mp4",
        }
        return ExportResponse(
            download_url=f"/api/download/{job_id}",
            filename=filename,
        )
    except HTTPException:
        shutil.rmtree(work_dir, ignore_errors=True)
        raise
    except Exception as e:
        shutil.rmtree(work_dir, ignore_errors=True)
        raise HTTPException(status_code=500, detail=f"크롭 인코딩 실패: {e}") from e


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

    media_type = job.get("media_type") or "video/mp4"

    return FileResponse(
        path,
        media_type=media_type,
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
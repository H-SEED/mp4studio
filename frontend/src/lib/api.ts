import { formatApiDetail } from "@/lib/apiErrors";
import { clampNormBbox } from "@/lib/bbox";
import type {
  CropRatio,
  EditItem,
  GifClipSegment,
  GifExportFormat,
  NormBbox,
  ReframeConfig,
  SplitLayout,
  TrackingResult,
  TrackingSettings,
  VideoMeta,
} from "@/types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export async function extractVideo(url: string): Promise<VideoMeta> {
  const res = await fetch(`${API_BASE}/api/extract`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(formatApiDetail(err.detail));
  }
  const data = await res.json();
  return {
    videoId: data.video_id,
    title: data.title,
    thumbnail: data.thumbnail,
    duration: data.duration,
    streamUrl: `${API_BASE}${data.stream_url}`,
  };
}

export async function trackPerson(
  videoId: string,
  timeSec: number,
  bbox: NormBbox,
  settings: Pick<
    TrackingSettings,
    "autoTrack" | "predictMotion" | "smoothBoundary"
  >
): Promise<TrackingResult> {
  const safeTime = Number.isFinite(timeSec) && timeSec >= 0 ? timeSec : 0;
  const safeBbox = clampNormBbox(bbox);

  const res = await fetch(`${API_BASE}/api/track`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      video_id: videoId,
      time_sec: safeTime,
      bbox: safeBbox,
      auto_track: settings.autoTrack,
      predict_motion: settings.predictMotion,
      smooth_boundary: settings.smoothBoundary,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(formatApiDetail(err.detail));
  }
  const data = await res.json();
  return {
    fps: data.fps,
    width: data.width,
    height: data.height,
    startFrame: data.start_frame,
    points: data.points,
  };
}

export async function exportCropVideo(
  videoId: string,
  crop: NormBbox,
  ratio: CropRatio,
  editData: EditItem[] = []
): Promise<{ downloadUrl: string; filename: string }> {
  const res = await fetch(`${API_BASE}/api/export/crop`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      video_id: videoId,
      ratio,
      crop: { x: crop.x, y: crop.y, w: crop.w, h: crop.h },
      edit_data: editData.map((item) => ({
        id: item.id,
        type: item.type,
        content: item.content,
        shapeType: item.shapeType,
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        scaleX: item.scaleX,
        scaleY: item.scaleY,
        angle: item.angle ?? 0,
        color: item.color,
        fontSize: item.fontSize,
        startTime: item.startTime,
        endTime: item.endTime,
        overlayPng: item.overlayPng,
      })),
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(formatApiDetail(err.detail));
  }
  const data = await res.json();
  return {
    downloadUrl: `${API_BASE}${data.download_url}`,
    filename: data.filename,
  };
}

export async function exportGifClip(
  videoId: string,
  segments: GifClipSegment[],
  format: GifExportFormat
): Promise<{ downloadUrl: string; filename: string }> {
  const res = await fetch(`${API_BASE}/api/export/gif`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      video_id: videoId,
      format,
      segments: segments.map((s) => ({
        start_time: s.startTime,
        duration: s.duration,
      })),
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(formatApiDetail(err.detail));
  }
  const data = await res.json();
  return {
    downloadUrl: `${API_BASE}${data.download_url}`,
    filename: data.filename,
  };
}

export async function exportVideo(
  videoId: string,
  editData: EditItem[],
  splitLayout: SplitLayout,
  reframe?: ReframeConfig | null
): Promise<{ downloadUrl: string; filename: string }> {
  const res = await fetch(`${API_BASE}/api/export`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      video_id: videoId,
      reframe: reframe?.enabled
        ? {
            enabled: true,
            aspect_ratio: reframe.aspectRatio,
            fps: reframe.fps,
            video_width: reframe.videoWidth,
            video_height: reframe.videoHeight,
            points: reframe.points,
            fix_center: reframe.fixCenter,
            smooth_boundary: reframe.smoothBoundary,
            predict_motion: reframe.predictMotion,
          }
        : null,
      edit_data: editData.map((item) => ({
        id: item.id,
        type: item.type,
        content: item.content,
        shapeType: item.shapeType,
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        scaleX: item.scaleX,
        scaleY: item.scaleY,
        angle: item.angle ?? 0,
        color: item.color,
        fontSize: item.fontSize,
        startTime: item.startTime,
        endTime: item.endTime,
        overlayPng: item.overlayPng,
      })),
      split_layout: {
        type: splitLayout.type,
        borderWidth: splitLayout.borderWidth,
        aspectRatio: splitLayout.aspectRatio,
        splitArea: splitLayout.splitArea,
      },
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(formatApiDetail(err.detail));
  }
  const data = await res.json();
  return {
    downloadUrl: `${API_BASE}${data.download_url}`,
    filename: data.filename,
  };
}
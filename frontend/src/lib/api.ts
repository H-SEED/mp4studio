import type { EditItem, SplitLayout, VideoMeta } from "@/types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export async function extractVideo(url: string): Promise<VideoMeta> {
  const res = await fetch(`${API_BASE}/api/extract`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail ?? "영상 정보를 가져오지 못했습니다.");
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

export async function exportVideo(
  videoId: string,
  editData: EditItem[],
  splitLayout: SplitLayout
): Promise<{ downloadUrl: string; filename: string }> {
  const res = await fetch(`${API_BASE}/api/export`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      video_id: videoId,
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
    throw new Error(err.detail ?? "내보내기에 실패했습니다.");
  }
  const data = await res.json();
  return {
    downloadUrl: `${API_BASE}${data.download_url}`,
    filename: data.filename,
  };
}
import type { CropAspectRatio, TrackingPoint } from "@/types";

export function parseAspect(ratio: CropAspectRatio): { w: number; h: number } {
  switch (ratio) {
    case "1:1":
      return { w: 1, h: 1 };
    case "3:4":
      return { w: 3, h: 4 };
    case "16:9":
      return { w: 16, h: 9 };
    case "9:16":
    default:
      return { w: 9, h: 16 };
  }
}

export function frameAtTime(timeSec: number, fps: number): number {
  if (!Number.isFinite(timeSec) || timeSec < 0) return 0;
  return Math.max(0, Math.round(timeSec * fps));
}

export function pointAtFrame(
  points: TrackingPoint[],
  frame: number
): TrackingPoint | null {
  if (!points.length) return null;
  if (frame <= points[0].frame) return points[0];
  if (frame >= points[points.length - 1].frame) {
    return points[points.length - 1];
  }
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (a.frame <= frame && frame <= b.frame) {
      const span = b.frame - a.frame;
      if (span <= 0) return a;
      const t = (frame - a.frame) / span;
      return {
        frame,
        cx: Math.round(a.cx + (b.cx - a.cx) * t),
        cy: Math.round(a.cy + (b.cy - a.cy) * t),
        w: Math.round(a.w + (b.w - a.w) * t),
        h: Math.round(a.h + (b.h - a.h) * t),
      };
    }
  }
  return points[points.length - 1];
}

export function cropRectForPoint(
  videoW: number,
  videoH: number,
  point: TrackingPoint,
  aspect: CropAspectRatio,
  fixCenter: boolean
): { x: number; y: number; w: number; h: number } {
  if (aspect === "16:9") {
    return { x: 0, y: 0, w: videoW, h: videoH };
  }
  const { w: aw, h: ah } = parseAspect(aspect);
  const cropH = videoH;
  let cropW = Math.round(cropH * (aw / ah));
  cropW = Math.min(cropW, videoW);

  let x = Math.round(point.cx - cropW / 2);
  let y = fixCenter ? Math.round((videoH - cropH) / 2) : 0;
  x = Math.max(0, Math.min(x, videoW - cropW));
  y = Math.max(0, Math.min(y, videoH - cropH));
  return { x, y, w: cropW, h: cropH };
}

export function outputLabel(aspect: CropAspectRatio): string {
  switch (aspect) {
    case "9:16":
      return "1080x1920 (9:16)";
    case "1:1":
      return "1080x1080 (1:1)";
    case "3:4":
      return "1080x1440 (3:4)";
    case "16:9":
      return "원본 (16:9)";
    default:
      return aspect;
  }
}
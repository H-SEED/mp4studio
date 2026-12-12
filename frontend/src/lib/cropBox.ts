import { clampNormBbox } from "@/lib/bbox";
import type { CropRatio, NormBbox } from "@/types";

/** 크롭 박스 width / height (표시 좌표 기준) */
export function cropAspectRatio(ratio: CropRatio): number {
  return ratio === "9:16" ? 9 / 16 : 1;
}

export function defaultCropNorm(ratio: CropRatio): NormBbox {
  const ar = cropAspectRatio(ratio);
  let h = 0.82;
  let w = h * ar;
  if (w > 0.88) {
    w = 0.88;
    h = w / ar;
  }
  return clampNormBbox({
    x: (1 - w) / 2,
    y: (1 - h) / 2,
    w,
    h,
  });
}

export function normToCanvasRect(
  norm: NormBbox,
  cw: number,
  ch: number
): { left: number; top: number; width: number; height: number } {
  return {
    left: norm.x * cw,
    top: norm.y * ch,
    width: norm.w * cw,
    height: norm.h * ch,
  };
}

export function canvasRectToNorm(
  left: number,
  top: number,
  width: number,
  height: number,
  cw: number,
  ch: number
): NormBbox {
  if (!cw || !ch) {
    return defaultCropNorm("9:16");
  }
  return clampNormBbox({
    x: left / cw,
    y: top / ch,
    w: width / cw,
    h: height / ch,
  });
}

export function clampCanvasRect(
  left: number,
  top: number,
  width: number,
  height: number,
  cw: number,
  ch: number
): { left: number; top: number; width: number; height: number } {
  const w = Math.min(width, cw);
  const h = Math.min(height, ch);
  let l = Math.max(0, Math.min(left, cw - w));
  let t = Math.max(0, Math.min(top, ch - h));
  return { left: l, top: t, width: w, height: h };
}

export function outputResolutionLabel(ratio: CropRatio): string {
  return ratio === "9:16" ? "1080×1920 (9:16)" : "1080×1080 (1:1)";
}
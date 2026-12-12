import type { NormBbox } from "@/types";

/** API 전송 전 0~1 정규화 박스 보정 (422 방지) */
export function clampNormBbox(bbox: NormBbox): NormBbox {
  let w = Math.min(Math.max(bbox.w, 0.02), 1);
  let h = Math.min(Math.max(bbox.h, 0.02), 1);
  let x = Math.min(Math.max(bbox.x, 0), 1 - w);
  let y = Math.min(Math.max(bbox.y, 0), 1 - h);

  if (!Number.isFinite(x + y + w + h)) {
    return { x: 0.25, y: 0.2, w: 0.35, h: 0.55 };
  }

  return { x, y, w, h };
}
import { fabric } from "fabric";

import type { EditItem, EditItemType, ShapeType } from "@/types";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("PNG 미리보기 로드 실패"));
    img.src = src;
  });
}

/** 투명 영역을 잘라 PNG 용량 최소화 */
function trimCanvasAlpha(source: HTMLCanvasElement): {
  canvas: HTMLCanvasElement;
  offsetX: number;
  offsetY: number;
} {
  const ctx = source.getContext("2d");
  if (!ctx || source.width === 0 || source.height === 0) {
    return { canvas: source, offsetX: 0, offsetY: 0 };
  }

  const { width, height } = source;
  const data = ctx.getImageData(0, 0, width, height).data;
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3];
      if (a > 8) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { canvas: source, offsetX: 0, offsetY: 0 };
  }

  const pad = 1;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);

  const cw = maxX - minX + 1;
  const ch = maxY - minY + 1;
  const out = document.createElement("canvas");
  out.width = cw;
  out.height = ch;
  const octx = out.getContext("2d");
  if (!octx) return { canvas: source, offsetX: 0, offsetY: 0 };
  octx.drawImage(source, minX, minY, cw, ch, 0, 0, cw, ch);
  return { canvas: out, offsetX: minX, offsetY: minY };
}

function dataUrlToBase64(dataUrl: string): string {
  const comma = dataUrl.indexOf(",");
  return comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

async function rasterizeObject(
  obj: fabric.Object,
  videoW: number,
  videoH: number,
  canvasW: number,
  canvasH: number
): Promise<{
  overlayPng: string;
  x: number;
  y: number;
  width: number;
  height: number;
}> {
  const bound = obj.getBoundingRect(true, true);
  const multiplier = videoW / canvasW;

  const dataUrl = obj.toDataURL({
    format: "png",
    multiplier,
    enableRetinaScaling: false,
  });

  const img = await loadImage(dataUrl);
  const scratch = document.createElement("canvas");
  scratch.width = img.width;
  scratch.height = img.height;
  const sctx = scratch.getContext("2d");
  if (!sctx) throw new Error("캔버스 컨텍스트 없음");
  sctx.drawImage(img, 0, 0);

  const { canvas: trimmed, offsetX, offsetY } = trimCanvasAlpha(scratch);
  const pngDataUrl = trimmed.toDataURL("image/png");

  const xNorm = bound.left / canvasW + offsetX / videoW;
  const yNorm = bound.top / canvasH + offsetY / videoH;

  return {
    overlayPng: dataUrlToBase64(pngDataUrl),
    x: clamp01(xNorm),
    y: clamp01(yNorm),
    width: clamp01(trimmed.width / videoW),
    height: clamp01(trimmed.height / videoH),
  };
}

export async function buildExportEditItems(
  canvas: fabric.Canvas,
  video: HTMLVideoElement,
  fullDurationSec: number
): Promise<EditItem[]> {
  const canvasW = canvas.getWidth();
  const canvasH = canvas.getHeight();
  if (!canvasW || !canvasH) return [];

  const videoW = video.videoWidth || canvasW;
  const videoH = video.videoHeight || canvasH;

  const objects = canvas.getObjects();
  const items: EditItem[] = [];

  for (const obj of objects) {
    const data = (obj as fabric.Object & { data?: Record<string, unknown> })
      .data;
    const type = (data?.editType as EditItemType) ?? "shape";
    const raster = await rasterizeObject(obj, videoW, videoH, canvasW, canvasH);

    items.push({
      id: String(data?.id ?? crypto.randomUUID()),
      type,
      content: data?.content as string | undefined,
      shapeType: data?.shapeType as ShapeType | undefined,
      x: raster.x,
      y: raster.y,
      width: raster.width,
      height: raster.height,
      scaleX: 1,
      scaleY: 1,
      angle: 0,
      color:
        typeof obj.fill === "string"
          ? obj.fill
          : (data?.color as string | undefined),
      fontSize: data?.fontSize as number | undefined,
      startTime: 0,
      endTime: fullDurationSec,
      overlayPng: raster.overlayPng,
    });
  }

  return items;
}
"use client";

import type { fabric } from "fabric";
import { useEffect, useRef, useState } from "react";

import type { CropRatio, NormBbox } from "@/types";

interface ManualCropPreviewProps {
  video: HTMLVideoElement | null;
  cropNorm: NormBbox;
  ratio: CropRatio;
  overlayCanvas: fabric.Canvas | null;
}

export function ManualCropPreview({
  video,
  cropNorm,
  ratio,
  overlayCanvas,
}: ManualCropPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [overlayRevision, setOverlayRevision] = useState(0);

  useEffect(() => {
    const fc = overlayCanvas;
    if (!fc) return;
    const bump = () => setOverlayRevision((n) => n + 1);
    fc.on("object:added", bump);
    fc.on("object:removed", bump);
    fc.on("object:modified", bump);
    fc.on("text:changed", bump);
    return () => {
      fc.off("object:added", bump);
      fc.off("object:removed", bump);
      fc.off("object:modified", bump);
      fc.off("text:changed", bump);
    };
  }, [overlayCanvas]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !video) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const draw = () => {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) return;

      const displayW = canvas.clientWidth || 280;
      const displayH =
        canvas.clientHeight ||
        Math.round(displayW * (ratio === "9:16" ? 16 / 9 : 1));
      canvas.width = displayW;
      canvas.height = displayH;

      const sx = cropNorm.x * vw;
      const sy = cropNorm.y * vh;
      const sw = cropNorm.w * vw;
      const sh = cropNorm.h * vh;

      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      try {
        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      } catch {
        /* not ready */
      }

      const fc = overlayCanvas;
      if (fc && fc.getObjects().length > 0) {
        const cW = fc.getWidth();
        const cH = fc.getHeight();
        if (cW > 0 && cH > 0) {
          fc.renderAll();
          const layer =
            (fc as fabric.Canvas & { lowerCanvasEl?: HTMLCanvasElement })
              .lowerCanvasEl ?? fc.getElement();
          const fx = cropNorm.x * cW;
          const fy = cropNorm.y * cH;
          const fw = cropNorm.w * cW;
          const fh = cropNorm.h * cH;
          try {
            ctx.drawImage(
              layer,
              fx,
              fy,
              fw,
              fh,
              0,
              0,
              canvas.width,
              canvas.height
            );
          } catch {
            /* layer not ready */
          }
        }
      }
    };

    let raf = 0;
    const loop = () => {
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    video.addEventListener("timeupdate", draw);
    video.addEventListener("seeked", draw);
    video.addEventListener("loadeddata", draw);

    return () => {
      cancelAnimationFrame(raf);
      video.removeEventListener("timeupdate", draw);
      video.removeEventListener("seeked", draw);
      video.removeEventListener("loadeddata", draw);
    };
  }, [video, cropNorm, ratio, overlayCanvas, overlayRevision]);

  const ratioClass =
    ratio === "9:16"
      ? "aspect-[9/16] max-h-[420px] w-full max-w-[240px]"
      : "aspect-square w-full max-w-[280px]";

  return (
    <canvas
      ref={canvasRef}
      className={`mx-auto block rounded-xl border border-[#00D2FF]/30 bg-black shadow-neon-sm ${ratioClass}`}
    />
  );
}
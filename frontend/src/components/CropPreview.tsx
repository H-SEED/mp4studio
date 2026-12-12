"use client";

import { useEffect, useRef } from "react";

import {
  cropRectForPoint,
  frameAtTime,
  pointAtFrame,
} from "@/lib/tracking";
import type { CropAspectRatio, TrackingPoint } from "@/types";

interface CropPreviewProps {
  video: HTMLVideoElement | null;
  points: TrackingPoint[];
  fps: number;
  videoWidth: number;
  videoHeight: number;
  aspectRatio: CropAspectRatio;
  fixCenter: boolean;
}

export function CropPreview({
  video,
  points,
  fps,
  videoWidth,
  videoHeight,
  aspectRatio,
  fixCenter,
}: CropPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !video || !points.length || !videoWidth || !videoHeight) {
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { w: aw, h: ah } =
      aspectRatio === "16:9"
        ? { w: 16, h: 9 }
        : aspectRatio === "1:1"
          ? { w: 1, h: 1 }
          : aspectRatio === "3:4"
            ? { w: 3, h: 4 }
            : { w: 9, h: 16 };

    const displayW = canvas.clientWidth || 280;
    const displayH = Math.round(displayW * (ah / aw));
    canvas.width = displayW;
    canvas.height = displayH;

    const draw = () => {
      if (!video.videoWidth || !video.videoHeight) return;
      const frame = frameAtTime(video.currentTime, fps);
      const pt = pointAtFrame(points, frame);
      if (!pt) return;
      const crop = cropRectForPoint(
        videoWidth,
        videoHeight,
        pt,
        aspectRatio,
        fixCenter
      );
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      try {
        ctx.drawImage(
          video,
          crop.x,
          crop.y,
          crop.w,
          crop.h,
          0,
          0,
          canvas.width,
          canvas.height
        );
      } catch {
        /* cross-origin or not ready */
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
    draw();

    return () => {
      cancelAnimationFrame(raf);
      video.removeEventListener("timeupdate", draw);
      video.removeEventListener("seeked", draw);
      video.removeEventListener("loadeddata", draw);
    };
  }, [
    video,
    points,
    fps,
    videoWidth,
    videoHeight,
    aspectRatio,
    fixCenter,
  ]);

  const ratioClass =
    aspectRatio === "9:16" || aspectRatio === "3:4"
      ? "aspect-[9/16] max-h-[420px] w-full max-w-[240px]"
      : aspectRatio === "1:1"
        ? "aspect-square w-full max-w-[280px]"
        : "aspect-video w-full";

  return (
    <canvas
      ref={canvasRef}
      className={`mx-auto block rounded-xl border border-neon/25 bg-black shadow-neon-sm ${ratioClass}`}
    />
  );
}
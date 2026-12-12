"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { clampNormBbox } from "@/lib/bbox";
import { getVideoContentRect } from "@/lib/videoContentRect";
import { frameAtTime, pointAtFrame } from "@/lib/tracking";
import type { NormBbox, TrackingPoint } from "@/types";

interface TrackingOverlayProps {
  video: HTMLVideoElement | null;
  playbackTime: number;
  assignMode: boolean;
  points: TrackingPoint[];
  fps: number;
  videoWidth: number;
  videoHeight: number;
  targetBbox: NormBbox | null;
  onBboxChange: (bbox: NormBbox | null) => void;
}

export function TrackingOverlay({
  video,
  playbackTime,
  assignMode,
  points,
  fps,
  videoWidth,
  videoHeight,
  targetBbox,
  onBboxChange,
}: TrackingOverlayProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);

  const contentRect = video ? getVideoContentRect(video) : null;

  const displayBox =
    assignMode && drag && contentRect
      ? (() => {
          const n = normalizeDrag(drag, contentRect);
          return { left: n.x, top: n.y, w: n.w, h: n.h };
        })()
      : targetBbox && contentRect
        ? toDisplay(targetBbox, contentRect)
        : null;

  const livePoint =
    points.length && videoWidth && videoHeight
      ? pointAtFrame(points, frameAtTime(playbackTime, fps))
      : null;

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!assignMode || !contentRect?.width) return;
      const rect = layerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (
        x < contentRect.left ||
        y < contentRect.top ||
        x > contentRect.left + contentRect.width ||
        y > contentRect.top + contentRect.height
      ) {
        return;
      }
      setDrag({ x0: x, y0: y, x1: x, y1: y });
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    },
    [assignMode, contentRect]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!drag) return;
      const rect = layerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setDrag({
        ...drag,
        x1: e.clientX - rect.left,
        y1: e.clientY - rect.top,
      });
    },
    [drag]
  );

  const onPointerUp = useCallback(() => {
    if (!drag || !contentRect?.width || !video?.videoWidth) {
      setDrag(null);
      return;
    }
    const norm = normalizeDrag(drag, contentRect);
    const w = norm.w / contentRect.width;
    const h = norm.h / contentRect.height;
    if (w < 0.02 || h < 0.02) {
      setDrag(null);
      return;
    }
    onBboxChange(
      clampNormBbox({
        x: norm.x / contentRect.width,
        y: norm.y / contentRect.height,
        w,
        h,
      })
    );
    setDrag(null);
  }, [drag, contentRect, video, onBboxChange]);

  useEffect(() => {
    if (!assignMode) setDrag(null);
  }, [assignMode]);

  if (!video) return null;

  return (
    <div
      ref={layerRef}
      className={`absolute inset-0 z-20 ${assignMode ? "cursor-crosshair" : "pointer-events-none"}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {displayBox ? (
        <TargetBox
          style={displayBox}
          label="[Person #1: Tracking Target]"
        />
      ) : null}
      {livePoint && contentRect && videoWidth ? (
        <TargetBox
          style={pointToDisplay(livePoint, contentRect, videoWidth, videoHeight)}
          trail
        />
      ) : null}
      {points.length > 1 && contentRect && videoWidth ? (
        <TrailSvg
          points={points}
          contentRect={contentRect}
          videoWidth={videoWidth}
          videoHeight={videoHeight}
        />
      ) : null}
    </div>
  );
}

function TargetBox({
  style,
  label,
  trail,
}: {
  style: { left: number; top: number; w: number; h: number };
  label?: string;
  trail?: boolean;
}) {
  return (
    <div
      className={`absolute border-2 ${
        trail ? "border-sky-400/80" : "border-sky-400"
      } bg-sky-500/10`}
      style={{
        left: style.left,
        top: style.top,
        width: style.w,
        height: style.h,
      }}
    >
      {label ? (
        <span className="absolute -top-6 left-0 whitespace-nowrap rounded bg-sky-950/90 px-1.5 py-0.5 text-[10px] text-sky-200">
          {label}
        </span>
      ) : null}
    </div>
  );
}

function TrailSvg({
  points,
  contentRect,
  videoWidth,
  videoHeight,
}: {
  points: TrackingPoint[];
  contentRect: { left: number; top: number; width: number; height: number };
  videoWidth: number;
  videoHeight: number;
}) {
  const step = Math.max(1, Math.floor(points.length / 40));
  const sampled = points.filter((_, i) => i % step === 0);
  const d = sampled
    .map((p, i) => {
      const x =
        contentRect.left +
        (p.cx / videoWidth) * contentRect.width;
      const y =
        contentRect.top +
        (p.cy / videoHeight) * contentRect.height;
      return `${i === 0 ? "M" : "L"} ${x} ${y}`;
    })
    .join(" ");
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
      <path
        d={d}
        fill="none"
        stroke="rgba(56,189,248,0.55)"
        strokeWidth={2}
        strokeDasharray="4 4"
      />
    </svg>
  );
}

function toDisplay(
  bbox: NormBbox,
  rect: { left: number; top: number; width: number; height: number }
) {
  return {
    left: rect.left + bbox.x * rect.width,
    top: rect.top + bbox.y * rect.height,
    w: bbox.w * rect.width,
    h: bbox.h * rect.height,
  };
}

function pointToDisplay(
  p: TrackingPoint,
  rect: { left: number; top: number; width: number; height: number },
  vw: number,
  vh: number
) {
  const w = (p.w / vw) * rect.width;
  const h = (p.h / vh) * rect.height;
  return {
    left: rect.left + (p.cx / vw) * rect.width - w / 2,
    top: rect.top + (p.cy / vh) * rect.height - h / 2,
    w,
    h,
  };
}

function normalizeDrag(
  drag: { x0: number; y0: number; x1: number; y1: number },
  rect: { left: number; top: number; width: number; height: number }
) {
  const x0 = Math.max(
    rect.left,
    Math.min(drag.x0, rect.left + rect.width)
  );
  const y0 = Math.max(
    rect.top,
    Math.min(drag.y0, rect.top + rect.height)
  );
  const x1 = Math.max(
    rect.left,
    Math.min(drag.x1, rect.left + rect.width)
  );
  const y1 = Math.max(
    rect.top,
    Math.min(drag.y1, rect.top + rect.height)
  );
  return {
    x: Math.min(x0, x1),
    y: Math.min(y0, y1),
    w: Math.abs(x1 - x0),
    h: Math.abs(y1 - y0),
  };
}
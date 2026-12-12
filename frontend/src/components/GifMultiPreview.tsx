"use client";

import { useEffect, useRef } from "react";

import type { GifClipSegment } from "@/types";

interface GifMultiPreviewProps {
  videoSrc: string | null;
  segments: GifClipSegment[];
}

export function GifMultiPreview({ videoSrc, segments }: GifMultiPreviewProps) {
  const refs = useRef<(HTMLVideoElement | null)[]>([]);
  const n = Math.min(4, Math.max(1, segments.length));

  useEffect(() => {
    if (!videoSrc || segments.length === 0) return;

    let raf = 0;
    const clipDur = segments[0]?.duration ?? 2.5;
    const start = performance.now();

    const tick = () => {
      const elapsed = (performance.now() - start) / 1000;
      const phase = elapsed % clipDur;
      segments.forEach((seg, i) => {
        const v = refs.current[i];
        if (!v) return;
        const target = seg.startTime + phase;
        if (Math.abs(v.currentTime - target) > 0.12) {
          try {
            v.currentTime = target;
          } catch {
            /* seek during load */
          }
        }
        if (v.paused) void v.play().catch(() => undefined);
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [videoSrc, segments]);

  if (!videoSrc || segments.length === 0) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-dashed border-neon/20 bg-black/40 text-xs text-gray-500">
        구간을 캡처하면 미리보기가 표시됩니다
      </div>
    );
  }

  return (
    <div
      className="grid h-48 w-full gap-0.5 overflow-hidden rounded-xl border border-neon/20 bg-black sm:h-56"
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
    >
      {segments.slice(0, n).map((seg, i) => (
        <div key={`${seg.markerTime}-${i}`} className="relative bg-black">
          <span className="absolute left-1 top-1 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-neon text-[10px] font-bold text-black">
            {i + 1}
          </span>
          <video
            ref={(el) => {
              refs.current[i] = el;
            }}
            src={videoSrc}
            muted
            playsInline
            className="h-full w-full object-contain"
          />
        </div>
      ))}
    </div>
  );
}
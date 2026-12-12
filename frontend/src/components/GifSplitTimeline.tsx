"use client";

import { Film } from "lucide-react";

import { formatTime } from "@/lib/formatTime";
import type { GifClipSegment } from "@/types";

interface GifSplitTimelineProps {
  visible: boolean;
  segments: GifClipSegment[];
}

export function GifSplitTimeline({ visible, segments }: GifSplitTimelineProps) {
  if (!visible) return null;

  const slots = [1, 2, 3, 4];

  return (
    <section className="panel-glass mx-auto mt-4 w-full max-w-5xl px-4 py-4">
      <header className="mb-3 flex items-center gap-2 text-sm font-medium">
        <Film className="h-4 w-4 text-neon" />
        움짤 분할 타임라인
      </header>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {slots.map((n) => {
          const seg = segments[n - 1];
          const active = !!seg;
          return (
            <div
              key={n}
              className={`rounded-xl border px-3 py-3 text-center text-sm transition ${
                active
                  ? "border-neon/50 bg-neon/10 text-neon shadow-neon-sm"
                  : "border-white/10 bg-black/30 text-gray-500"
              }`}
            >
              <div className="font-semibold">{n}분할</div>
              <div className="mt-1 text-xs tabular-nums">
                {active ? formatTime(seg.markerTime) : "--:--"}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
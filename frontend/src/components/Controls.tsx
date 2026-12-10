"use client";

import { Maximize, Pause, Play, Volume2 } from "lucide-react";

interface ControlsProps {
  playing: boolean;
  currentTime: number;
  duration: number;
  onTogglePlay: () => void;
  onSeek: (t: number) => void;
  onToggleMute: () => void;
  muted: boolean;
  onFullscreen: () => void;
}

function formatTime(sec: number) {
  if (!Number.isFinite(sec)) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function Controls({
  playing,
  currentTime,
  duration,
  onTogglePlay,
  onSeek,
  onToggleMute,
  muted,
  onFullscreen,
}: ControlsProps) {
  const safeDuration =
    Number.isFinite(duration) && duration > 0 ? duration : 0;
  const safeCurrent = Math.max(0, currentTime);
  const displayDuration = Math.max(safeDuration, safeCurrent);
  const pct =
    displayDuration > 0
      ? Math.min(100, (safeCurrent / displayDuration) * 100)
      : 0;

  return (
    <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-4 pb-3 pt-10">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onTogglePlay}
          className="shrink-0 rounded-lg p-2 text-neon transition hover:bg-neon/10"
        >
          {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
        </button>

        <div className="relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/10">
          <input
            type="range"
            min={0}
            max={displayDuration || 100}
            step={0.1}
            value={Math.min(safeCurrent, displayDuration || safeCurrent)}
            onChange={(e) => onSeek(parseFloat(e.target.value))}
            className="absolute inset-0 z-10 w-full cursor-pointer opacity-0"
          />
          <div
            className="pointer-events-none absolute left-0 top-0 h-full max-w-full rounded-full bg-neon shadow-neon-sm"
            style={{ width: `${pct}%` }}
          />
          <div
            className="pointer-events-none absolute top-1/2 h-3 w-3 max-w-full -translate-y-1/2 rounded-full bg-neon shadow-neon-sm"
            style={{ left: `clamp(0px, calc(${pct}% - 6px), calc(100% - 12px))` }}
          />
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          className="shrink-0 rounded-lg p-2 text-gray-300 transition hover:text-neon"
        >
          <Volume2 className={`h-5 w-5 ${muted ? "opacity-40" : ""}`} />
        </button>
        <button
          type="button"
          onClick={onFullscreen}
          className="shrink-0 rounded-lg p-2 text-gray-300 transition hover:text-neon"
        >
          <Maximize className="h-5 w-5" />
        </button>
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-gray-500">
        <span>{formatTime(currentTime)}</span>
        <span>{formatTime(displayDuration)}</span>
      </div>
    </div>
  );
}
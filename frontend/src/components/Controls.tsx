"use client";

import { Clapperboard, Maximize, Pause, Play, Volume2 } from "lucide-react";

import { formatTime } from "@/lib/formatTime";

interface ControlsProps {
  playing: boolean;
  currentTime: number;
  duration: number;
  onTogglePlay: () => void;
  onSeek: (t: number) => void;
  onToggleMute: () => void;
  muted: boolean;
  onFullscreen: () => void;
  gifMode?: boolean;
  gifMarkers?: number[];
  onCaptureGif?: () => void;
  gifCaptureDisabled?: boolean;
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
  gifMode = false,
  gifMarkers = [],
  onCaptureGif,
  gifCaptureDisabled = false,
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
    <div className="pointer-events-auto absolute inset-x-0 bottom-0 z-[40] bg-gradient-to-t from-black/90 via-black/50 to-transparent px-4 pb-3 pt-10">
      <div className="flex items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onTogglePlay}
          className="shrink-0 rounded-lg p-2 text-neon transition hover:bg-neon/10"
        >
          {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
        </button>

        <div className="relative h-2 min-w-0 flex-1 overflow-visible rounded-full bg-white/10">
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
            className="pointer-events-none absolute left-0 top-1/2 h-1.5 w-full -translate-y-1/2 overflow-hidden rounded-full bg-white/10"
          >
            <div
              className="h-full max-w-full rounded-full bg-neon shadow-neon-sm"
              style={{ width: `${pct}%` }}
            />
          </div>
          {gifMode && displayDuration > 0
            ? gifMarkers.map((t, i) => {
                const left = Math.min(100, Math.max(0, (t / displayDuration) * 100));
                return (
                  <span
                    key={`${t}-${i}`}
                    className="pointer-events-none absolute top-1/2 z-[5] flex h-4 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-neon text-[9px] font-bold text-black shadow-neon-sm"
                    style={{ left: `${left}%` }}
                  >
                    {i + 1}
                  </span>
                );
              })
            : null}
          <div
            className="pointer-events-none absolute top-1/2 h-3 w-3 max-w-full -translate-y-1/2 rounded-full bg-neon shadow-neon-sm"
            style={{ left: `clamp(0px, calc(${pct}% - 6px), calc(100% - 12px))` }}
          />
        </div>

        {gifMode ? (
          <button
            type="button"
            disabled={gifCaptureDisabled}
            onClick={onCaptureGif}
            className="btn-neon shrink-0 rounded-lg px-2.5 py-1.5 text-[10px] font-semibold sm:px-3 sm:text-xs disabled:opacity-40"
          >
            <span className="inline-flex items-center gap-1">
              <Clapperboard className="h-3.5 w-3.5" />
              움짤 시작
            </span>
          </button>
        ) : null}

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
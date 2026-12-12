"use client";

import {
  Crosshair,
  Loader2,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  UserRound,
} from "lucide-react";

import type { CropAspectRatio, NormBbox, TrackingSettings } from "@/types";

interface TrackingBarProps {
  visible: boolean;
  settings: TrackingSettings;
  onChange: (next: TrackingSettings) => void;
  assignMode: boolean;
  onToggleAssign: () => void;
  hasTarget: boolean;
  analyzing: boolean;
  onAnalyze: () => void;
  targetBbox: NormBbox | null;
}

const aspects: { id: CropAspectRatio; label: string; sub?: string }[] = [
  { id: "9:16", label: "9:16", sub: "Shorts/Reels" },
  { id: "1:1", label: "1:1", sub: "Square" },
  { id: "3:4", label: "3:4", sub: "Portrait" },
  { id: "16:9", label: "16:9", sub: "Original" },
];

export function TrackingBar({
  visible,
  settings,
  onChange,
  assignMode,
  onToggleAssign,
  hasTarget,
  analyzing,
  onAnalyze,
}: TrackingBarProps) {
  if (!visible) return null;

  return (
    <section className="panel-glass mx-auto mt-4 w-full max-w-5xl px-4 py-4">
      <header className="mb-3 flex items-center gap-2 border-b border-neon/10 pb-2 text-sm font-medium">
        <UserRound className="h-4 w-4 text-neon" />
        인물 추적 · 크롭
      </header>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-3">
          <SchemaRow
            label="자동 인물 추적"
            control={
              <button
                type="button"
                onClick={() =>
                  onChange({ ...settings, autoTrack: !settings.autoTrack })
                }
                className="text-neon"
                aria-pressed={settings.autoTrack}
              >
                {settings.autoTrack ? (
                  <ToggleRight className="h-7 w-7" />
                ) : (
                  <ToggleLeft className="h-7 w-7 text-gray-500" />
                )}
              </button>
            }
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onToggleAssign}
              className={`btn-ghost-neon inline-flex items-center gap-1.5 text-xs ${
                assignMode ? "border-neon bg-neon/10" : ""
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              + 타겟 지정
            </button>
            <span
              className={`inline-flex items-center rounded-lg border px-3 py-1.5 text-xs ${
                hasTarget
                  ? "border-sky-500/50 bg-sky-950/30 text-sky-300"
                  : "border-white/10 text-gray-500"
              }`}
            >
              인물 #1 {hasTarget ? "(추적)" : "(미지정)"}
            </span>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">
            출력 비율 (크롭 비율)
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {aspects.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() =>
                  onChange({ ...settings, aspectRatio: a.id })
                }
                className={`rounded-xl border px-2 py-2 text-left text-[11px] transition ${
                  settings.aspectRatio === a.id
                    ? "border-neon bg-neon/10 text-neon shadow-neon-sm"
                    : "border-white/10 text-gray-400 hover:border-neon/30"
                }`}
              >
                <span className="block font-semibold">{a.label}</span>
                {a.sub ? (
                  <span className="text-[9px] text-gray-500">{a.sub}</span>
                ) : null}
              </button>
            ))}
          </div>
          <span className="text-[10px] text-gray-600">
            Size and percentage of the cropped area
          </span>
        </div>

        <div className="flex flex-col gap-2 lg:items-end">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-gray-400">
            <input
              type="checkbox"
              checked={settings.fixCenter}
              onChange={(e) =>
                onChange({ ...settings, fixCenter: e.target.checked })
              }
              className="accent-neon"
            />
            화면 중앙 고정
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-gray-400">
            <input
              type="checkbox"
              checked={settings.smoothBoundary}
              onChange={(e) =>
                onChange({ ...settings, smoothBoundary: e.target.checked })
              }
              className="accent-neon"
            />
            경계선 자동 보정
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-gray-400">
            <input
              type="checkbox"
              checked={settings.predictMotion}
              onChange={(e) =>
                onChange({ ...settings, predictMotion: e.target.checked })
              }
              className="accent-neon"
            />
            움직임 예측
          </label>
          <button
            type="button"
            disabled={!hasTarget || analyzing}
            onClick={onAnalyze}
            className="btn-neon mt-1 flex items-center justify-center gap-2 rounded-xl px-6 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-40"
          >
            {analyzing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            추적 분석 시작
          </button>
        </div>
      </div>
    </section>
  );
}

function SchemaRow({
  label,
  control,
}: {
  label: string;
  control: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-xs text-gray-400">{label}</span>
      {control}
    </div>
  );
}
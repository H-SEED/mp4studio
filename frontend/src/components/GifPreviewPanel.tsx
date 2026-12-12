"use client";

import { Clapperboard, Loader2, RotateCcw, Save } from "lucide-react";

import { GifMultiPreview } from "@/components/GifMultiPreview";
import type { GifClipSegment, GifExportFormat } from "@/types";

interface GifPreviewPanelProps {
  visible: boolean;
  videoSrc: string | null;
  segments: GifClipSegment[];
  format: GifExportFormat;
  onFormatChange: (f: GifExportFormat) => void;
  onReset: () => void;
  onSave: () => void;
  saving: boolean;
}

export function GifPreviewPanel({
  visible,
  videoSrc,
  segments,
  format,
  onFormatChange,
  onReset,
  onSave,
  saving,
}: GifPreviewPanelProps) {
  const count = segments.length;
  const tabs = [1, 2, 3, 4] as const;

  return (
    <aside
      className={`panel-glass flex h-full shrink-0 flex-col overflow-hidden transition-all duration-300 ease-out ${
        visible
          ? "w-72 translate-x-0 opacity-100 lg:w-80"
          : "pointer-events-none w-0 min-w-0 max-w-0 border-0 opacity-0"
      }`}
    >
      <header className="border-b border-neon/10 px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Clapperboard className="h-4 w-4 text-neon" />
          움짤 미리보기
        </div>
        <p className="mt-1 text-[11px] text-gray-500">
          1분할: 1화면 · 2분할: 좌우 · 3~4분할: 다열 합성
        </p>
      </header>

      <div className="flex gap-1 border-b border-neon/10 px-3 py-2">
        {tabs.map((n) => {
          const active = count === n;
          const enabled = count >= n;
          return (
            <button
              key={n}
              type="button"
              disabled={!enabled && count > 0 && n !== count}
              className={`flex-1 rounded-lg py-1.5 text-[11px] font-semibold transition ${
                active
                  ? "bg-neon text-black shadow-neon-sm"
                  : enabled
                    ? "text-neon/80 hover:bg-neon/10"
                    : "text-gray-600"
              }`}
            >
              {n}분할
            </button>
          );
        })}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <GifMultiPreview videoSrc={videoSrc} segments={segments} />

        <GifExportSettings
          format={format}
          onFormatChange={onFormatChange}
          onReset={onReset}
          hasSegments={count > 0}
        />
      </div>

      <footer className="border-t border-neon/10 p-4">
        <button
          type="button"
          disabled={count === 0 || saving}
          onClick={onSave}
          className="btn-neon flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm disabled:cursor-not-allowed disabled:opacity-40"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          움짤 저장 (GIF / WebP)
        </button>
      </footer>
    </aside>
  );
}

function GifExportSettings({
  format,
  onFormatChange,
  onReset,
  hasSegments,
}: {
  format: GifExportFormat;
  onFormatChange: (f: GifExportFormat) => void;
  onReset: () => void;
  hasSegments: boolean;
}) {
  return (
    <div className="space-y-3">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">
        포맷
      </p>
      <div className="flex rounded-xl border border-white/10 p-1">
        {(["gif", "webp"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => onFormatChange(f)}
            className={`flex-1 rounded-lg py-2 text-xs font-semibold uppercase transition ${
              format === f
                ? "bg-neon text-black"
                : "text-gray-400 hover:text-neon"
            }`}
          >
            {f}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={onReset}
        disabled={!hasSegments}
        className="btn-ghost-neon flex w-full items-center justify-center gap-2 text-xs disabled:opacity-40"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        초기화
      </button>
    </div>
  );
}
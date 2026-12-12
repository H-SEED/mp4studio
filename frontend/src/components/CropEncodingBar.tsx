"use client";

import { Loader2, Maximize2, Smartphone, Sparkles, Square } from "lucide-react";

import type { CropRatio, CropUiSettings } from "@/types";

interface CropEncodingBarProps {
  visible: boolean;
  settings: CropUiSettings;
  onChange: (next: CropUiSettings) => void;
  encoding: boolean;
  onStartEncode: () => void;
}

export function CropEncodingBar({
  visible,
  settings,
  onChange,
  encoding,
  onStartEncode,
}: CropEncodingBarProps) {
  if (!visible) return null;

  const onRatioClick = (ratio: CropRatio) => {
    if (settings.ratio === ratio && settings.boxActive) {
      onChange({ ...settings, boxActive: false });
      return;
    }
    onChange({ ...settings, ratio, boxActive: true });
  };

  return (
    <div className="panel-glass mx-auto mt-4 w-full max-w-5xl px-4 py-4">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-neon">
        <Maximize2 className="h-4 w-4" />
        영역 크롭 · 인코딩
      </h3>

      <p className="mb-2 text-[11px] font-medium text-gray-400">
        크롭 사각형 선택 (마우스 드래그 이동)
      </p>
      <div className="mb-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onRatioClick("9:16")}
          className={`flex flex-1 min-w-[10rem] items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs transition ${
            settings.ratio === "9:16" && settings.boxActive
              ? "border-neon bg-neon/10 text-neon shadow-neon-sm"
              : "border-white/10 bg-black/40 text-gray-400 hover:border-neon/30"
          }`}
        >
          <Smartphone className="h-5 w-5 shrink-0" />
          <span>
            <span className="block font-semibold">9:16 사각형</span>
            <span className="text-[10px] opacity-80">Shorts / Reels</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => onRatioClick("1:1")}
          className={`flex flex-1 min-w-[10rem] items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs transition ${
            settings.ratio === "1:1" && settings.boxActive
              ? "border-neon bg-neon/10 text-neon shadow-neon-sm"
              : "border-white/10 bg-black/40 text-gray-400 hover:border-neon/30"
          }`}
        >
          <Square className="h-5 w-5 shrink-0" />
          <span>
            <span className="block font-semibold">1:1 사각형</span>
            <span className="text-[10px] opacity-80">Square</span>
          </span>
        </button>
      </div>

      <p className="mb-3 text-[11px] text-gray-500">
        마우스로 플레이어 화면 내 사각형을 드래그하여 이동 및 크기 조절
      </p>

      <div className="mb-4 flex flex-wrap gap-4 text-xs text-gray-300">
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={settings.allowDrag}
            onChange={(e) =>
              onChange({ ...settings, allowDrag: e.target.checked })
            }
            className="accent-neon"
          />
          마우스 드래그 이동
        </label>
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={settings.showGuides}
            onChange={(e) =>
              onChange({ ...settings, showGuides: e.target.checked })
            }
            className="accent-neon"
          />
          경계선 가이드 표시
        </label>
        <label className="flex cursor-pointer items-center gap-2">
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
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={encoding}
          onClick={onStartEncode}
          className="btn-neon inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm shadow-neon-sm disabled:opacity-50"
        >
          {encoding ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          크롭 인코딩 시작
        </button>
      </div>
    </div>
  );
}
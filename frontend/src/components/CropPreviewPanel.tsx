"use client";

import { Download, Loader2, ScanEye } from "lucide-react";

import type { fabric } from "fabric";

import { ManualCropPreview } from "@/components/ManualCropPreview";
import { outputResolutionLabel } from "@/lib/cropBox";
import type { CropUiSettings, NormBbox } from "@/types";

interface CropPreviewPanelProps {
  visible: boolean;
  video: HTMLVideoElement | null;
  overlayCanvas: fabric.Canvas | null;
  cropNorm: NormBbox;
  settings: CropUiSettings;
  encoding: boolean;
  cropReady: boolean;
  onDownloadCrop: () => void;
}

export function CropPreviewPanel({
  visible,
  video,
  overlayCanvas,
  cropNorm,
  settings,
  encoding,
  cropReady,
  onDownloadCrop,
}: CropPreviewPanelProps) {
  const subtitle =
    settings.ratio === "9:16"
      ? "9:16 숏폼 크롭"
      : "1:1 정사각형 크롭";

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
          <ScanEye className="h-4 w-4 text-[#00D2FF]" />
          실시간 크롭 미리보기
        </div>
        <p className="mt-1 text-[11px] text-gray-500">{subtitle}</p>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {settings.boxActive ? (
          <ManualCropPreview
            video={video}
            cropNorm={cropNorm}
            ratio={settings.ratio}
            overlayCanvas={overlayCanvas}
          />
        ) : (
          <div className="flex aspect-[9/16] max-h-[420px] w-full max-w-[240px] items-center justify-center rounded-xl border border-dashed border-white/15 bg-black/50 text-center text-[11px] text-gray-500">
            크롭 사각형이 꺼져 있습니다.
            <br />
            9:16 또는 1:1 버튼을 눌러 활성화하세요.
          </div>
        )}
        <p className="text-center text-[10px] text-gray-500">
          출력: {outputResolutionLabel(settings.ratio)} | 상태:{" "}
          {encoding
            ? "인코딩 중…"
            : cropReady
              ? "다운로드 준비 완료"
              : settings.boxActive
                ? "실시간 크롭 중"
                : "크롭 박스 비활성"}
        </p>
      </div>

      <footer className="border-t border-neon/10 p-4">
        <button
          type="button"
          disabled={!cropReady || encoding}
          onClick={onDownloadCrop}
          className="btn-ghost-neon flex w-full items-center justify-center gap-2 rounded-xl border-neon/50 py-3 text-sm text-neon disabled:cursor-not-allowed disabled:opacity-40"
        >
          {encoding ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          크롭 결과물 다운로드
        </button>
      </footer>
    </aside>
  );
}
"use client";

import { ScanFace } from "lucide-react";

import { CropPreview } from "@/components/CropPreview";
import { outputLabel } from "@/lib/tracking";
import type { CropAspectRatio, TrackingPoint, TrackingSettings } from "@/types";

interface TrackingPanelProps {
  visible: boolean;
  video: HTMLVideoElement | null;
  points: TrackingPoint[];
  fps: number;
  videoWidth: number;
  videoHeight: number;
  settings: TrackingSettings;
  trackingReady: boolean;
  analyzing: boolean;
}

export function TrackingPanel({
  visible,
  video,
  points,
  fps,
  videoWidth,
  videoHeight,
  settings,
  trackingReady,
  analyzing,
}: TrackingPanelProps) {
  const status = analyzing
    ? "분석 중…"
    : trackingReady
      ? "실시간 추적중"
      : "타겟을 지정하고 분석을 시작하세요";

  const subtitle = subtitleForAspect(settings.aspectRatio);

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
          <ScanFace className="h-4 w-4 text-neon" />
          실시간 크롭 미리보기
        </div>
        <p className="mt-1 text-[11px] text-gray-500">{subtitle}</p>
      </header>

      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-4">
        {trackingReady && points.length > 0 ? (
          <CropPreview
            video={video}
            points={points}
            fps={fps}
            videoWidth={videoWidth}
            videoHeight={videoHeight}
            aspectRatio={settings.aspectRatio}
            fixCenter={settings.fixCenter}
          />
        ) : (
          <div className="flex aspect-[9/16] w-full max-w-[240px] items-center justify-center rounded-xl border border-dashed border-neon/20 bg-black/50 text-center text-xs text-gray-500">
            추적 분석 후
            <br />
            크롭 미리보기가 표시됩니다
          </div>
        )}
        <p className="text-center text-[11px] text-gray-500">
          출력: {outputLabel(settings.aspectRatio)} | 상태: {status}
        </p>
        <p className="text-center text-[10px] leading-relaxed text-gray-600">
          최종 저장은 플레이어 상단의 <span className="text-neon">다운로드</span>
          를 사용하세요.
        </p>
      </div>
    </aside>
  );
}

function subtitleForAspect(aspect: CropAspectRatio): string {
  switch (aspect) {
    case "9:16":
      return "9:16 Shorts Cropping (Auto-Reframe)";
    case "1:1":
      return "1:1 Square Cropping (Auto-Reframe)";
    case "3:4":
      return "3:4 Portrait Cropping (Auto-Reframe)";
    case "16:9":
      return "원본 비율 유지";
    default:
      return "Auto-Reframe";
  }
}
"use client";

import { fabric } from "fabric";
import Hls from "hls.js";
import { Check, Clapperboard, Download, Film, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Controls } from "@/components/Controls";
import { CropFabricOverlay } from "@/components/CropFabricOverlay";
import { getVideoContentRect } from "@/lib/videoContentRect";
import type {
  CropUiSettings,
  EditSubMode,
  NormBbox,
  SplitLayout,
} from "@/types";

interface VideoPlayerProps {
  videoSrc: string | null;
  isEditing: boolean;
  hasEdited: boolean;
  exporting?: boolean;
  splitLayout: SplitLayout;
  onToggleEdit: () => void;
  onDownload: () => void;
  onRegisterCanvas: (canvas: fabric.Canvas | null) => void;
  onRegisterVideo: (video: HTMLVideoElement | null) => void;
  /** API 메타 duration — 스트리밍 MP4에서 video.duration이 짧게 잡힐 때 보정 */
  metaDuration?: number;
  editSubMode?: EditSubMode;
  onEnterSplitMode?: () => void;
  onEnterCropMode?: () => void;
  cropSettings?: CropUiSettings;
  cropNorm?: NormBbox;
  onCropChange?: (bbox: NormBbox) => void;
  isGifMode?: boolean;
  onToggleGifMode?: () => void;
  gifMarkers?: number[];
  onCaptureGif?: () => void;
  gifCaptureDisabled?: boolean;
}

export function VideoPlayer({
  videoSrc,
  isEditing,
  hasEdited,
  exporting,
  splitLayout,
  onToggleEdit,
  onDownload,
  onRegisterCanvas,
  onRegisterVideo,
  metaDuration,
  editSubMode = "crop",
  onEnterSplitMode,
  onEnterCropMode,
  cropSettings,
  cropNorm,
  onCropChange,
  isGifMode = false,
  onToggleGifMode,
  gifMarkers = [],
  onCaptureGif,
  gifCaptureDisabled = false,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fabricRef = useRef<fabric.Canvas | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);

  const syncCanvasSize = useCallback(() => {
    const video = videoRef.current;
    const canvas = fabricRef.current;
    const wrap = canvasWrapRef.current;
    if (!video || !canvas || !wrap) return;
    const rect = getVideoContentRect(video);
    if (!rect.width || !rect.height) return;
    wrap.style.left = `${rect.left}px`;
    wrap.style.top = `${rect.top}px`;
    wrap.style.width = `${rect.width}px`;
    wrap.style.height = `${rect.height}px`;
    canvas.setWidth(rect.width);
    canvas.setHeight(rect.height);
    canvas.renderAll();
  }, []);

  useEffect(() => {
    const el = videoRef.current;
    setVideoEl(el);
    onRegisterVideo(el);
    return () => {
      setVideoEl(null);
      onRegisterVideo(null);
    };
  }, [onRegisterVideo, videoSrc]);

  const resolveDuration = useCallback(
    (video: HTMLVideoElement) => {
      let best = metaDuration && metaDuration > 0 ? metaDuration : 0;
      if (Number.isFinite(video.duration) && video.duration > 0) {
        best = Math.max(best, video.duration);
      }
      if (video.seekable.length > 0) {
        const end = video.seekable.end(video.seekable.length - 1);
        if (Number.isFinite(end) && end > 0) {
          best = Math.max(best, end);
        }
      }
      return Math.max(best, video.currentTime);
    },
    [metaDuration]
  );

  useEffect(() => {
    setCurrentTime(0);
    setDuration(metaDuration && metaDuration > 0 ? metaDuration : 0);
    setPlaying(false);
  }, [videoSrc, metaDuration]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !videoSrc) return;

    const isHls =
      videoSrc.includes(".m3u8") || videoSrc.includes("/api/hls/");

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    video.removeAttribute("src");
    video.load();

    if (isHls) {
      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 90,
        });
        hlsRef.current = hls;
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) {
            console.error("HLS fatal error", data.type, data.details);
          }
        });
        hls.loadSource(videoSrc);
        hls.attachMedia(video);
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = videoSrc;
      }
    } else {
      video.src = videoSrc;
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [videoSrc]);

  useEffect(() => {
    if (!canvasRef.current || !videoRef.current) return;

    const canvas = new fabric.Canvas(canvasRef.current, {
      selection: true,
      preserveObjectStacking: true,
    });
    fabricRef.current = canvas;
    onRegisterCanvas(canvas);
    syncCanvasSize();

    const video = videoRef.current;
    const onVideoMeta = () => syncCanvasSize();
    video?.addEventListener("loadedmetadata", onVideoMeta);
    video?.addEventListener("resize", onVideoMeta);

    const ro = new ResizeObserver(() => syncCanvasSize());
    if (containerRef.current) ro.observe(containerRef.current);
    if (video) ro.observe(video);

    return () => {
      video?.removeEventListener("loadedmetadata", onVideoMeta);
      video?.removeEventListener("resize", onVideoMeta);
      ro.disconnect();
      onRegisterCanvas(null);
      canvas.dispose();
      fabricRef.current = null;
    };
  }, [onRegisterCanvas, syncCanvasSize, videoSrc]);

  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    canvas.selection = isEditing;
    canvas.forEachObject((obj) => {
      obj.selectable = isEditing;
      obj.evented = isEditing;
    });
    canvas.renderAll();
  }, [isEditing]);

  useEffect(() => {
    if (!isEditing) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;

      const canvas = fabricRef.current;
      if (!canvas) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      const active = canvas.getActiveObject();
      if (!active) return;

      if (active instanceof fabric.IText && active.isEditing) return;

      e.preventDefault();

      if (active instanceof fabric.ActiveSelection) {
        active.getObjects().forEach((obj) => canvas.remove(obj));
      } else {
        canvas.remove(active);
      }
      canvas.discardActiveObject();
      canvas.requestRenderAll();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isEditing]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const syncDuration = () => {
      setDuration((prev) => Math.max(prev, resolveDuration(video)));
    };

    const onTime = () => {
      setCurrentTime(video.currentTime);
      syncDuration();
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);

    video.addEventListener("timeupdate", onTime);
    video.addEventListener("loadedmetadata", syncDuration);
    video.addEventListener("durationchange", syncDuration);
    video.addEventListener("progress", syncDuration);
    video.addEventListener("ended", syncDuration);
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    syncDuration();
    return () => {
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("loadedmetadata", syncDuration);
      video.removeEventListener("durationchange", syncDuration);
      video.removeEventListener("progress", syncDuration);
      video.removeEventListener("ended", syncDuration);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
    };
  }, [videoSrc, resolveDuration]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play();
    else video.pause();
  };

  const seek = (t: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = t;
    setCurrentTime(t);
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  };

  const fullscreen = () => {
    containerRef.current?.requestFullscreen?.();
  };

  return (
    <div className="relative mx-auto w-full max-w-5xl px-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="min-w-[7rem]">
          {videoSrc ? (
            <button
              type="button"
              onClick={onDownload}
              disabled={exporting}
              className="btn-ghost-neon inline-flex items-center gap-2 border-neon/50 text-neon shadow-neon-sm"
            >
              {exporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              다운로드
            </button>
          ) : null}
        </div>
        {videoSrc ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {isEditing ? (
              <>
                <button
                  type="button"
                  onClick={() => onToggleGifMode?.()}
                  className={`btn-ghost-neon inline-flex items-center gap-1.5 text-xs sm:text-sm ${
                    isGifMode ? "border-neon bg-neon/10 shadow-neon-sm" : ""
                  }`}
                >
                  <Film className="h-4 w-4" />
                  움짤 편집
                </button>
                <button
                  type="button"
                  onClick={() =>
                    editSubMode === "split"
                      ? onEnterCropMode?.()
                      : onEnterSplitMode?.()
                  }
                  className={`btn-ghost-neon inline-flex items-center gap-1.5 text-xs sm:text-sm ${
                    editSubMode === "split"
                      ? "border-neon bg-neon/10 shadow-neon-sm"
                      : ""
                  }`}
                >
                  <Clapperboard className="h-4 w-4" />
                  {editSubMode === "split" ? "영역 크롭" : "분할 편집"}
                </button>
                {editSubMode === "crop" && !isGifMode ? (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-neon bg-neon/15 px-2.5 py-1.5 text-[11px] font-semibold text-neon shadow-neon-sm sm:text-xs">
                    <Check className="h-3.5 w-3.5" />
                    영역 크롭 편집 진행중
                  </span>
                ) : null}
              </>
            ) : null}
            <button
              type="button"
              onClick={() => {
                if (isEditing && isGifMode) {
                  onToggleGifMode?.();
                } else {
                  onToggleEdit();
                }
              }}
              className={`btn-ghost-neon inline-flex items-center gap-1.5 text-xs sm:text-sm ${
                isEditing && editSubMode === "split"
                  ? "border-neon bg-neon/10 shadow-neon-sm"
                  : ""
              }`}
            >
              {isEditing ? (
                <Check className="h-4 w-4" />
              ) : (
                <Clapperboard className="h-4 w-4" />
              )}
              {isEditing ? (isGifMode ? "편집 완료" : "편집 완료") : "편집"}
            </button>
          </div>
        ) : (
          <span className="h-10" />
        )}
      </div>

      <div
        ref={containerRef}
        className={`player-shell panel-glass relative aspect-video w-full overflow-hidden border-neon/20 ${
          !videoSrc ? "flex items-center justify-center" : ""
        }`}
      >
        {!videoSrc ? (
          <p className="text-sm text-gray-500">
            URL을 검색하면 플레이어에 영상이 표시됩니다
          </p>
        ) : (
          <>
            <div className="relative h-full w-full">
              <video
                ref={videoRef}
                className="split-video h-full w-full object-contain"
                playsInline
                onClick={togglePlay}
              />
              {!isEditing ? <SplitOverlay layout={splitLayout} /> : null}
            </div>

            {isEditing &&
            editSubMode === "crop" &&
            !isGifMode &&
            cropSettings &&
            cropNorm &&
            onCropChange ? (
              <CropFabricOverlay
                video={videoEl}
                active
                settings={cropSettings}
                cropNorm={cropNorm}
                onCropChange={onCropChange}
              />
            ) : null}

            <div
              ref={canvasWrapRef}
              className={`absolute z-[15] ${
                isEditing && editSubMode === "split" && !isGifMode
                  ? "pointer-events-auto"
                  : "pointer-events-none"
              }`}
            >
              <canvas ref={canvasRef} className="block h-full w-full" />
            </div>

            <Controls
              playing={playing}
              currentTime={currentTime}
              duration={duration}
              onTogglePlay={togglePlay}
              onSeek={seek}
              onToggleMute={toggleMute}
              muted={muted}
              onFullscreen={fullscreen}
              gifMode={isEditing && isGifMode}
              gifMarkers={gifMarkers}
              onCaptureGif={onCaptureGif}
              gifCaptureDisabled={gifCaptureDisabled}
            />
          </>
        )}
      </div>

    </div>
  );
}

function SplitOverlay({ layout }: { layout: SplitLayout }) {
  const bw = Math.max(1, layout.borderWidth);
  const area = layout.splitArea;
  const line = "absolute bg-neon/40 shadow-neon-sm pointer-events-none";

  switch (layout.type) {
    case "2v":
      return (
        <div
          className={`${line} inset-y-0`}
          style={{ left: `${area * 100}%`, width: bw }}
        />
      );
    case "2h":
      return (
        <div
          className={`${line} inset-x-0`}
          style={{ top: `${area * 100}%`, height: bw }}
        />
      );
    case "3":
      return (
        <>
          <div className={`${line} inset-y-0 w-px`} style={{ left: "33.33%" }} />
          <div className={`${line} inset-y-0 w-px`} style={{ left: "66.66%" }} />
        </>
      );
    case "4":
      return (
        <>
          <div className={`${line} inset-y-0 w-px`} style={{ left: "50%" }} />
          <div className={`${line} inset-x-0 h-px`} style={{ top: "50%" }} />
        </>
      );
    case "pip":
      return (
        <div
          className="pointer-events-none absolute rounded-lg border-2 border-neon/60 shadow-neon-sm"
          style={{
            right: 16,
            bottom: 56,
            width: "26%",
            height: "26%",
          }}
        />
      );
    default:
      return null;
  }
}
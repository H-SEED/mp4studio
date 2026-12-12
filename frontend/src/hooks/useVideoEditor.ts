"use client";

import { fabric } from "fabric";
import { useCallback, useRef, useState } from "react";

import { formatApiDetail } from "@/lib/apiErrors";
import { exportGifClip, exportVideo, extractVideo, trackPerson } from "@/lib/api";
import { buildExportEditItems } from "@/lib/exportOverlays";
import type {
  EditItem,
  GifClipSegment,
  GifExportFormat,
  NormBbox,
  ReframeConfig,
  ShapeType,
  SplitLayout,
  SubtitlePreset,
  TrackingResult,
  TrackingSettings,
  VideoMeta,
} from "@/types";
import { GIF_CLIP_DURATION_SEC } from "@/types";

const defaultSplit: SplitLayout = {
  type: "1",
  borderWidth: 2,
  aspectRatio: "16:9",
  splitArea: 0.5,
};

const defaultTrackingSettings: TrackingSettings = {
  autoTrack: true,
  fixCenter: false,
  smoothBoundary: true,
  predictMotion: false,
  aspectRatio: "9:16",
};

function uuid() {
  return crypto.randomUUID();
}

export function useVideoEditor() {
  const fabricRef = useRef<fabric.Canvas | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [urlInput, setUrlInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [videoMeta, setVideoMeta] = useState<VideoMeta | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [hasEdited, setHasEdited] = useState(false);
  const [elementPlacementPending, setElementPlacementPending] = useState(false);
  const [editData, setEditData] = useState<EditItem[]>([]);
  const [splitLayout, setSplitLayout] = useState<SplitLayout>(defaultSplit);
  const [appliedSplit, setAppliedSplit] = useState<SplitLayout>(defaultSplit);
  const [linkedVideo, setLinkedVideo] = useState<HTMLVideoElement | null>(null);
  const [trackingSettings, setTrackingSettings] =
    useState<TrackingSettings>(defaultTrackingSettings);
  const [trackingResult, setTrackingResult] = useState<TrackingResult | null>(
    null
  );
  const [targetBbox, setTargetBbox] = useState<NormBbox | null>(null);
  const [assignTargetMode, setAssignTargetMode] = useState(false);
  const [trackingAnalyzing, setTrackingAnalyzing] = useState(false);
  const [isGifMode, setIsGifMode] = useState(false);
  const [gifSegments, setGifSegments] = useState<GifClipSegment[]>([]);
  const [gifFormat, setGifFormat] = useState<GifExportFormat>("webp");
  const [gifSaving, setGifSaving] = useState(false);

  const registerCanvas = useCallback((canvas: fabric.Canvas | null) => {
    fabricRef.current = canvas;
  }, []);

  const registerVideo = useCallback((video: HTMLVideoElement | null) => {
    videoRef.current = video;
    setLinkedVideo(video);
  }, []);

  const handleSearch = async () => {
    if (!urlInput.trim()) return;
    setLoading(true);
    setError(null);
    setVideoMeta(null);
    setHasEdited(false);
    setIsEditing(false);
    setEditData([]);
    setElementPlacementPending(false);
    setTrackingResult(null);
    setTargetBbox(null);
    setAssignTargetMode(false);
    setTrackingSettings(defaultTrackingSettings);
    setIsGifMode(false);
    setGifSegments([]);
    try {
      const meta = await extractVideo(urlInput.trim());
      setVideoMeta(meta);
    } catch (e) {
      setError(e instanceof Error ? e.message : "검색 실패");
      setVideoMeta(null);
    } finally {
      setLoading(false);
    }
  };

  const videoDurationForExport = useCallback((): number | undefined => {
    const video = videoRef.current;
    if (video && Number.isFinite(video.duration) && video.duration > 0) {
      return video.duration;
    }
    return undefined;
  }, []);

  const ensureEditing = useCallback(() => {
    setIsEditing(true);
  }, []);

  const attachObjectData = useCallback(
    (obj: fabric.Object, data: Record<string, unknown>) => {
      (obj as fabric.Object & { data?: Record<string, unknown> }).data = data;
    },
    []
  );

  const exportDurationSec = useCallback(() => {
    return (
      videoDurationForExport() ??
      (videoMeta?.duration && videoMeta.duration > 0
        ? videoMeta.duration
        : 3600)
    );
  }, [videoDurationForExport, videoMeta?.duration]);

  const finalizeEditItems = useCallback(
    (items: EditItem[]) => {
      const dur = exportDurationSec();
      return items.map((item) => ({
        ...item,
        startTime: 0,
        endTime: dur,
      }));
    },
    [exportDurationSec]
  );

  const collectExportItems = useCallback(async (): Promise<EditItem[]> => {
    const canvas = fabricRef.current;
    const video = videoRef.current;
    if (!canvas || !video || canvas.getObjects().length === 0) {
      return [];
    }
    const dur = exportDurationSec();
    return finalizeEditItems(
      await buildExportEditItems(canvas, video, dur)
    );
  }, [exportDurationSec, finalizeEditItems]);

  const handleToggleEdit = useCallback(async () => {
    if (isEditing) {
      const items = await collectExportItems();
      setEditData(items);
      setElementPlacementPending(false);
      setIsEditing(false);
      setIsGifMode(false);
      setHasEdited(true);
      fabricRef.current?.discardActiveObject();
      fabricRef.current?.renderAll();
    } else {
      setAssignTargetMode(false);
      setIsEditing(true);
    }
  }, [collectExportItems, isEditing]);

  const toggleAssignTarget = useCallback(() => {
    setAssignTargetMode((v) => !v);
  }, []);

  const toggleGifMode = useCallback(() => {
    setIsGifMode((prev) => {
      const next = !prev;
      if (next) {
        setIsEditing(true);
        setAssignTargetMode(false);
      }
      return next;
    });
  }, []);

  const captureGifSplit = useCallback(() => {
    const video = videoRef.current;
    if (!video || gifSegments.length >= 4) return;

    const marker = video.currentTime;
    const maxDur = exportDurationSec();
    let start = marker;
    let dur = GIF_CLIP_DURATION_SEC;
    if (start + dur > maxDur) {
      start = Math.max(0, maxDur - dur);
      dur = Math.min(dur, Math.max(0.5, maxDur - start));
    }

    setGifSegments((prev) => [
      ...prev,
      { markerTime: marker, startTime: start, duration: dur },
    ]);
    setHasEdited(true);
  }, [exportDurationSec, gifSegments.length]);

  const resetGifClips = useCallback(() => {
    setGifSegments([]);
  }, []);

  const saveGifClip = useCallback(async () => {
    if (!videoMeta || gifSegments.length === 0) return;
    setGifSaving(true);
    setError(null);
    try {
      const { downloadUrl, filename } = await exportGifClip(
        videoMeta.videoId,
        gifSegments,
        gifFormat
      );
      const res = await fetch(downloadUrl);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(formatApiDetail(err.detail));
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "움짤 저장 실패");
    } finally {
      setGifSaving(false);
    }
  }, [videoMeta, gifSegments, gifFormat]);

  const runTrackingAnalysis = useCallback(async () => {
    if (!videoMeta || !targetBbox || !videoRef.current) {
      setError("먼저 플레이어에서 인물 영역을 드래그해 지정하세요.");
      return;
    }
    setTrackingAnalyzing(true);
    setError(null);
    try {
      const result = await trackPerson(
        videoMeta.videoId,
        videoRef.current.currentTime,
        targetBbox,
        {
          autoTrack: trackingSettings.autoTrack,
          predictMotion: trackingSettings.predictMotion,
          smoothBoundary: trackingSettings.smoothBoundary,
        }
      );
      setTrackingResult(result);
      setAssignTargetMode(false);
      setHasEdited(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "추적 분석 실패");
    } finally {
      setTrackingAnalyzing(false);
    }
  }, [videoMeta, targetBbox, trackingSettings]);

  const addSubtitle = useCallback(
    (text: string, preset: SubtitlePreset = "basic") => {
      const canvas = fabricRef.current;
      if (!canvas) return;
      ensureEditing();
      setElementPlacementPending(true);
      const id = uuid();
      const video = videoRef.current;
      const styles: Record<SubtitlePreset, Partial<fabric.ITextOptions>> = {
        basic: {
          fill: "#ffffff",
          fontSize: 28,
          fontFamily: "Pretendard, sans-serif",
          fontWeight: "500",
        },
        emphasis: {
          fill: "#00FF66",
          fontSize: 36,
          fontFamily: "Pretendard, sans-serif",
          fontWeight: "700",
          stroke: "#003311",
          strokeWidth: 1,
        },
        bubble: {
          fill: "#001a0a",
          fontSize: 26,
          fontFamily: "Pretendard, sans-serif",
          backgroundColor: "rgba(0,255,102,0.85)",
          padding: 12,
        },
      };

      const cw = canvas.getWidth() || 640;
      const ch = canvas.getHeight() || 360;
      const textObj = new fabric.IText(text, {
        left: cw * 0.1,
        top: ch * 0.75,
        ...styles[preset],
        selectable: true,
        evented: true,
        hasControls: true,
        hasBorders: true,
      }) as fabric.IText;

      attachObjectData(textObj, {
        id,
        editType: "subtitle",
        content: text,
        fontSize: styles[preset].fontSize,
        color:
          typeof styles[preset].fill === "string" ? styles[preset].fill : "#ffffff",
        startTime: video?.currentTime ?? 0,
        endTime: (video?.currentTime ?? 0) + 30,
      });

      canvas.add(textObj);
      canvas.setActiveObject(textObj);
      canvas.selection = true;
      canvas.renderAll();
    },
    [attachObjectData, ensureEditing]
  );

  const finishElementPlacement = useCallback(() => {
    setElementPlacementPending(false);
    fabricRef.current?.discardActiveObject();
    fabricRef.current?.renderAll();
  }, []);

  const startElementPlacement = useCallback(() => {
    ensureEditing();
    addSubtitle("새 요소", "basic");
    setElementPlacementPending(true);
  }, [addSubtitle, ensureEditing]);

  const addEmoji = useCallback(
    (emoji: string) => {
      const canvas = fabricRef.current;
      if (!canvas) return;
      ensureEditing();
      setElementPlacementPending(true);
      const id = uuid();
      const video = videoRef.current;
      const cw = canvas.getWidth() || 640;
      const ch = canvas.getHeight() || 360;

      const textObj = new fabric.IText(emoji, {
        left: cw * 0.4,
        top: ch * 0.4,
        fontSize: 56,
        fill: "#ffffff",
        selectable: true,
        evented: true,
        hasControls: true,
        hasBorders: true,
      }) as fabric.IText;

      attachObjectData(textObj, {
        id,
        editType: "emoji",
        content: emoji,
        fontSize: 56,
        startTime: video?.currentTime ?? 0,
        endTime: (video?.currentTime ?? 0) + 30,
      });

      canvas.add(textObj);
      canvas.setActiveObject(textObj);
      canvas.selection = true;
      canvas.renderAll();
    },
    [attachObjectData, ensureEditing]
  );

  const addShape = useCallback(
    (shapeType: ShapeType) => {
      const canvas = fabricRef.current;
      if (!canvas) return;
      ensureEditing();
      setElementPlacementPending(true);
      const id = uuid();
      const video = videoRef.current;
      const cw = canvas.getWidth() || 640;
      const ch = canvas.getHeight() || 360;
      const objectData = {
        id,
        editType: "shape" as const,
        shapeType,
        color: "#00FF66",
        startTime: video?.currentTime ?? 0,
        endTime: (video?.currentTime ?? 0) + 30,
      };
      const common: fabric.IObjectOptions = {
        left: cw * 0.35,
        top: ch * 0.35,
        fill: "transparent",
        stroke: "#00FF66",
        strokeWidth: 3,
        selectable: true,
        evented: true,
        hasControls: true,
        hasBorders: true,
      };

    let obj: fabric.Object;
    switch (shapeType) {
      case "circle":
        obj = new fabric.Circle({ ...common, radius: 48 });
        break;
      case "rect":
        obj = new fabric.Rect({ ...common, width: 120, height: 80 });
        break;
      case "triangle":
        obj = new fabric.Triangle({ ...common, width: 100, height: 100 });
        break;
      case "line":
        obj = new fabric.Line([0, 0, 160, 0], common);
        break;
      case "arrow":
        obj = new fabric.IText("➤", {
          ...common,
          fill: "#00FF66",
          stroke: undefined,
          fontSize: 48,
        });
        break;
      case "star":
        obj = new fabric.IText("★", {
          ...common,
          fill: "#00FF66",
          stroke: undefined,
          fontSize: 48,
        });
        break;
      default:
        obj = new fabric.Rect({ ...common, width: 100, height: 60 });
    }

      attachObjectData(obj, objectData);
      canvas.add(obj);
      canvas.setActiveObject(obj);
      canvas.selection = true;
      canvas.renderAll();
    },
    [attachObjectData, ensureEditing]
  );

  const applySplitLayout = useCallback(() => {
    setAppliedSplit({ ...splitLayout });
  }, [splitLayout]);

  const handleDownload = async () => {
    if (!videoMeta) return;
    setExporting(true);
    setError(null);
    try {
      const live = await collectExportItems();
      const payload = live.length > 0 ? live : hasEdited ? editData : live;
      const reframe: ReframeConfig | null =
        trackingResult &&
        trackingResult.points.length > 0 &&
        trackingSettings.aspectRatio !== "16:9"
          ? {
              enabled: true,
              aspectRatio: trackingSettings.aspectRatio,
              fps: trackingResult.fps,
              videoWidth: trackingResult.width,
              videoHeight: trackingResult.height,
              points: trackingResult.points,
              fixCenter: trackingSettings.fixCenter,
              smoothBoundary: trackingSettings.smoothBoundary,
              predictMotion: trackingSettings.predictMotion,
            }
          : null;

      const { downloadUrl, filename } = await exportVideo(
        videoMeta.videoId,
        payload,
        appliedSplit,
        reframe
      );
      const res = await fetch(downloadUrl);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(
          (err as { detail?: string }).detail ?? "다운로드 파일을 받지 못했습니다."
        );
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = filename || `${videoMeta.title || "video"}.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "다운로드 실패");
    } finally {
      setExporting(false);
    }
  };

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setUrlInput(text);
    } catch {
      setError("클립보드 접근이 거부되었습니다.");
    }
  };

  return {
    urlInput,
    setUrlInput,
    loading,
    exporting,
    error,
    videoMeta,
    isEditing,
    hasEdited,
    editData,
    splitLayout,
    setSplitLayout,
    appliedSplit,
    handleSearch,
    handleToggleEdit,
    handleDownload,
    pasteFromClipboard,
    addSubtitle,
    addEmoji,
    addShape,
    applySplitLayout,
    elementPlacementPending,
    startElementPlacement,
    finishElementPlacement,
    registerCanvas,
    registerVideo,
    linkedVideo,
    trackingSettings,
    setTrackingSettings,
    trackingResult,
    targetBbox,
    setTargetBbox,
    assignTargetMode,
    toggleAssignTarget,
    trackingAnalyzing,
    runTrackingAnalysis,
    isGifMode,
    toggleGifMode,
    gifSegments,
    gifFormat,
    setGifFormat,
    captureGifSplit,
    resetGifClips,
    saveGifClip,
    gifSaving,
  };
}
"use client";

import { fabric } from "fabric";
import { useCallback, useRef, useState } from "react";

import { exportVideo, extractVideo } from "@/lib/api";
import type {
  EditItem,
  ShapeType,
  SplitLayout,
  SubtitlePreset,
  VideoMeta,
} from "@/types";

const defaultSplit: SplitLayout = {
  type: "1",
  borderWidth: 2,
  aspectRatio: "16:9",
  splitArea: 0.5,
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

  const registerCanvas = useCallback((canvas: fabric.Canvas | null) => {
    fabricRef.current = canvas;
  }, []);

  const registerVideo = useCallback((video: HTMLVideoElement | null) => {
    videoRef.current = video;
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

  const canvasToEditItems = useCallback((): EditItem[] => {
    const canvas = fabricRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return [];

    const cw = canvas.getWidth();
    const ch = canvas.getHeight();
    const current = video.currentTime;

    return canvas.getObjects().map((obj) => {
      const data = (obj as fabric.Object & { data?: Record<string, unknown> })
        .data;
      const type = (data?.editType as EditItem["type"]) ?? "shape";
      const left = obj.left ?? 0;
      const top = obj.top ?? 0;
      const scaleX = obj.scaleX ?? 1;
      const scaleY = obj.scaleY ?? 1;
      let w = (obj.width ?? 0) * scaleX;
      let h = (obj.height ?? 0) * scaleY;
      if (obj instanceof fabric.Circle) {
        const r = obj.radius ?? 0;
        w = r * 2 * scaleX;
        h = r * 2 * scaleY;
      } else if (obj instanceof fabric.Line) {
        const x1 = obj.x1 ?? 0;
        const y1 = obj.y1 ?? 0;
        const x2 = obj.x2 ?? 0;
        const y2 = obj.y2 ?? 0;
        w = Math.hypot(x2 - x1, y2 - y1) * scaleX;
        h = Math.max(2, Math.abs(y2 - y1) * scaleY);
      }

      return {
        id: String(data?.id ?? uuid()),
        type,
        content: data?.content as string | undefined,
        shapeType: data?.shapeType as ShapeType | undefined,
        x: left / cw,
        y: top / ch,
        width: w / cw,
        height: h / ch,
        scaleX,
        scaleY,
        angle: obj.angle ?? 0,
        color:
          typeof obj.fill === "string"
            ? obj.fill
            : (data?.color as string | undefined),
        fontSize: data?.fontSize as number | undefined,
        startTime: (data?.startTime as number) ?? 0,
        endTime: (data?.endTime as number) ?? current + 3600,
      };
    });
  }, []);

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

  const finalizeEditItems = useCallback(
    (items: EditItem[]) => {
      const dur =
        videoDurationForExport() ??
        (videoMeta?.duration && videoMeta.duration > 0
          ? videoMeta.duration
          : 3600);
      return items.map((item) => ({
        ...item,
        startTime: Math.max(0, item.startTime ?? 0),
        endTime: dur,
      }));
    },
    [videoDurationForExport, videoMeta?.duration]
  );

  const handleToggleEdit = useCallback(() => {
    if (isEditing) {
      const items = finalizeEditItems(canvasToEditItems());
      setEditData(items);
      setElementPlacementPending(false);
      setIsEditing(false);
      setHasEdited(true);
      fabricRef.current?.discardActiveObject();
      fabricRef.current?.renderAll();
    } else {
      setIsEditing(true);
    }
  }, [canvasToEditItems, finalizeEditItems, isEditing]);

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
      const live = finalizeEditItems(canvasToEditItems());
      const payload = live.length > 0 ? live : hasEdited ? editData : live;
      const { downloadUrl, filename } = await exportVideo(
        videoMeta.videoId,
        payload,
        appliedSplit
      );
      const a = document.createElement("a");
      a.href = downloadUrl;
      a.download = filename;
      a.click();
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
  };
}
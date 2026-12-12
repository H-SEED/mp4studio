"use client";

import { fabric } from "fabric";
import { useCallback, useEffect, useRef } from "react";

import {
  canvasRectToNorm,
  clampCanvasRect,
  cropAspectRatio,
  normToCanvasRect,
} from "@/lib/cropBox";
import { getVideoContentRect } from "@/lib/videoContentRect";
import type { CropRatio, CropUiSettings, NormBbox } from "@/types";

interface CropFabricOverlayProps {
  video: HTMLVideoElement | null;
  active: boolean;
  settings: CropUiSettings;
  cropNorm: NormBbox;
  onCropChange: (bbox: NormBbox) => void;
}

export function CropFabricOverlay({
  video,
  active,
  settings,
  cropNorm,
  onCropChange,
}: CropFabricOverlayProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasElRef = useRef<HTMLCanvasElement>(null);
  const fabricRef = useRef<fabric.Canvas | null>(null);
  const rectRef = useRef<fabric.Rect | null>(null);
  const suppressSync = useRef(false);
  const ratioRef = useRef(settings.ratio);
  ratioRef.current = settings.ratio;

  const syncLayout = useCallback(() => {
    const videoEl = video;
    const wrap = wrapRef.current;
    const canvas = fabricRef.current;
    if (!videoEl || !wrap || !canvas) return;
    const rect = getVideoContentRect(videoEl);
    if (!rect.width || !rect.height) return;
    wrap.style.left = `${rect.left}px`;
    wrap.style.top = `${rect.top}px`;
    wrap.style.width = `${rect.width}px`;
    wrap.style.height = `${rect.height}px`;
    canvas.setWidth(rect.width);
    canvas.setHeight(rect.height);
    canvas.renderAll();
  }, [video]);

  const applyRectFromNorm = useCallback(
    (norm: NormBbox) => {
      const canvas = fabricRef.current;
      const rectObj = rectRef.current;
      if (!canvas || !rectObj) return;
      const cw = canvas.getWidth();
      const ch = canvas.getHeight();
      if (!cw || !ch) return;
      const r = normToCanvasRect(norm, cw, ch);
      suppressSync.current = true;
      rectObj.set({
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
        scaleX: 1,
        scaleY: 1,
      });
      rectObj.setCoords();
      canvas.renderAll();
      suppressSync.current = false;
    },
    []
  );

  const emitNormFromRect = useCallback(() => {
    if (suppressSync.current) return;
    const canvas = fabricRef.current;
    const rectObj = rectRef.current;
    if (!canvas || !rectObj) return;
    const cw = canvas.getWidth();
    const ch = canvas.getHeight();
    const w = (rectObj.width ?? 0) * (rectObj.scaleX ?? 1);
    const h = (rectObj.height ?? 0) * (rectObj.scaleY ?? 1);
    const clamped = clampCanvasRect(rectObj.left ?? 0, rectObj.top ?? 0, w, h, cw, ch);
    if (settings.fixCenter) {
      clamped.left = (cw - clamped.width) / 2;
      clamped.top = (ch - clamped.height) / 2;
    }
    suppressSync.current = true;
    rectObj.set({
      left: clamped.left,
      top: clamped.top,
      width: clamped.width,
      height: clamped.height,
      scaleX: 1,
      scaleY: 1,
    });
    rectObj.setCoords();
    canvas.renderAll();
    suppressSync.current = false;
    onCropChange(canvasRectToNorm(clamped.left, clamped.top, clamped.width, clamped.height, cw, ch));
  }, [onCropChange, settings.fixCenter]);

  useEffect(() => {
    if (!active || !canvasElRef.current) return;

    const canvas = new fabric.Canvas(canvasElRef.current, {
      selection: false,
      preserveObjectStacking: true,
    });
    fabricRef.current = canvas;

    const cropRect = new fabric.Rect({
      fill: "rgba(0, 210, 255, 0.08)",
      stroke: "#00D2FF",
      strokeWidth: 2,
      cornerColor: "#00D2FF",
      cornerSize: 11,
      cornerStyle: "circle",
      transparentCorners: false,
      lockRotation: true,
      hasRotatingPoint: false,
      borderColor: "#00D2FF",
    });
    rectRef.current = cropRect;
    canvas.add(cropRect);
    canvas.setActiveObject(cropRect);

    const onScaling = (e: fabric.IEvent<Event>) => {
      const obj = e.target as fabric.Rect;
      if (!obj) return;
      const ar = cropAspectRatio(ratioRef.current);
      const baseW = (obj.width ?? 1) * (obj.scaleX ?? 1);
      const newH = baseW / ar;
      obj.set({
        scaleX: baseW / (obj.width ?? 1),
        scaleY: newH / (obj.height ?? 1),
      });
    };

    const onModified = () => emitNormFromRect();

    canvas.on("object:scaling", onScaling);
    canvas.on("object:moving", onModified);
    canvas.on("object:scaling", onModified);
    canvas.on("object:modified", onModified);

    syncLayout();
    applyRectFromNorm(cropNorm);

    const videoEl = video;
    const onResize = () => {
      syncLayout();
      applyRectFromNorm(cropNorm);
    };
    window.addEventListener("resize", onResize);
    videoEl?.addEventListener("loadedmetadata", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      videoEl?.removeEventListener("loadedmetadata", onResize);
      canvas.off("object:scaling", onScaling);
      canvas.off("object:moving", onModified);
      canvas.off("object:modified", onModified);
      canvas.dispose();
      fabricRef.current = null;
      rectRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- init once per active
  }, [active, video]);

  useEffect(() => {
    const rectObj = rectRef.current;
    const canvas = fabricRef.current;
    if (!active || !rectObj || !canvas) return;
    rectObj.set({
      lockMovementX: !settings.allowDrag || settings.fixCenter,
      lockMovementY: !settings.allowDrag || settings.fixCenter,
    });
    canvas.renderAll();
  }, [active, settings.allowDrag, settings.fixCenter]);

  useEffect(() => {
    if (!active) return;
    syncLayout();
    applyRectFromNorm(cropNorm);
  }, [active, cropNorm, settings.ratio, syncLayout, applyRectFromNorm]);

  const ratioLabel =
    settings.ratio === "9:16"
      ? "9:16 크롭 영역 (마우스 드래그로 이동)"
      : "1:1 크롭 영역 (마우스 드래그로 이동)";

  if (!active || !video) return null;

  const content = video ? getVideoContentRect(video) : null;

  return (
    <div ref={shellRef} className="pointer-events-none absolute inset-0 z-[18]">
      {settings.showGuides && content?.width ? (
        <div
          className="pointer-events-none absolute rounded-sm border border-dashed border-[#00D2FF]/40"
          style={{
            left: content.left,
            top: content.top,
            width: content.width,
            height: content.height,
          }}
        />
      ) : null}
      <div ref={wrapRef} className="pointer-events-auto absolute cursor-move">
        <canvas ref={canvasElRef} className="block h-full w-full" />
        <div className="pointer-events-none absolute -top-7 left-0 max-w-full truncate rounded-md bg-[#00D2FF]/15 px-2 py-0.5 text-[10px] font-medium text-[#7de9ff]">
          {ratioLabel}
        </div>
      </div>
    </div>
  );
}
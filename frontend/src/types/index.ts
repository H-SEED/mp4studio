export type EditItemType = "subtitle" | "emoji" | "shape";
export type ShapeType =
  | "circle"
  | "rect"
  | "triangle"
  | "arrow"
  | "line"
  | "star";

export interface EditItem {
  id: string;
  type: EditItemType;
  content?: string;
  shapeType?: ShapeType;
  x: number;
  y: number;
  width?: number;
  height?: number;
  scaleX: number;
  scaleY: number;
  angle?: number;
  color?: string;
  fontSize?: number;
  startTime: number;
  endTime: number;
  /** base64 PNG (알파), FFmpeg overlay용 */
  overlayPng?: string;
}

export type SplitLayoutType = "1" | "2h" | "2v" | "3" | "4" | "pip";

export interface SplitLayout {
  type: SplitLayoutType;
  borderWidth: number;
  aspectRatio: string;
  splitArea: number;
}

export interface VideoMeta {
  videoId: string;
  title: string;
  thumbnail?: string;
  duration?: number;
  streamUrl: string;
}

export type SubtitlePreset = "basic" | "emphasis" | "bubble";

export type CropAspectRatio = "9:16" | "1:1" | "3:4" | "16:9";

/** 수동 영역 크롭 UI 비율 */
export type CropRatio = "9:16" | "1:1";

export interface CropUiSettings {
  ratio: CropRatio;
  /** 플레이어 크롭 사각형 표시 여부 (같은 비율 버튼 재클릭 시 false) */
  boxActive: boolean;
  allowDrag: boolean;
  showGuides: boolean;
  fixCenter: boolean;
}

export type EditSubMode = "crop" | "gif";

export interface TrackingPoint {
  frame: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export interface TrackingResult {
  fps: number;
  width: number;
  height: number;
  startFrame: number;
  points: TrackingPoint[];
}

export interface NormBbox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TrackingSettings {
  autoTrack: boolean;
  fixCenter: boolean;
  smoothBoundary: boolean;
  predictMotion: boolean;
  aspectRatio: CropAspectRatio;
}

export const GIF_CLIP_DURATION_SEC = 2.5;

export interface GifClipSegment {
  /** 캡처 시점(마커 표시용) */
  markerTime: number;
  startTime: number;
  duration: number;
}

export type GifExportFormat = "gif" | "webp";

export interface ReframeConfig {
  enabled: boolean;
  aspectRatio: CropAspectRatio;
  fps: number;
  videoWidth: number;
  videoHeight: number;
  points: TrackingPoint[];
  fixCenter: boolean;
  smoothBoundary: boolean;
  predictMotion: boolean;
}
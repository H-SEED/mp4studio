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
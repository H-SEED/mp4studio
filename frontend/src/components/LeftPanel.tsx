"use client";

import {
  Circle,
  Hexagon,
  Minus,
  MoveUpRight,
  Pencil,
  Square,
  Star,
  Triangle,
  Type,
} from "lucide-react";

import type { ShapeType, SubtitlePreset } from "@/types";

const EMOJIS = ["😀", "😂", "🔥", "👍", "❤️", "🎉", "😎", "💯", "✨", "🚀"];

interface LeftPanelProps {
  visible: boolean;
  elementPlacementPending: boolean;
  onStartElementPlacement: () => void;
  onFinishElementPlacement: () => void;
  onAddSubtitle: (text: string, preset: SubtitlePreset) => void;
  onAddEmoji: (emoji: string) => void;
  onAddShape: (type: ShapeType) => void;
}

const shapes: { type: ShapeType; label: string; icon: React.ReactNode }[] = [
  { type: "circle", label: "원", icon: <Circle className="h-5 w-5" /> },
  { type: "rect", label: "사각형", icon: <Square className="h-5 w-5" /> },
  { type: "triangle", label: "삼각형", icon: <Triangle className="h-5 w-5" /> },
  { type: "arrow", label: "화살표", icon: <MoveUpRight className="h-5 w-5" /> },
  { type: "line", label: "선", icon: <Minus className="h-5 w-5" /> },
  { type: "star", label: "별", icon: <Star className="h-5 w-5" /> },
];

export function LeftPanel({
  visible,
  elementPlacementPending,
  onStartElementPlacement,
  onFinishElementPlacement,
  onAddSubtitle,
  onAddEmoji,
  onAddShape,
}: LeftPanelProps) {
  return (
    <aside
      className={`panel-glass flex h-full shrink-0 flex-col overflow-hidden transition-all duration-300 ease-out ${
        visible
          ? "w-72 translate-x-0 opacity-100"
          : "pointer-events-none w-0 min-w-0 max-w-0 border-0 opacity-0"
      }`}
    >
      <header className="flex items-center justify-between border-b border-neon/10 px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-medium text-gray-100">
          <Type className="h-4 w-4 text-neon" />
          자막 · 이모티콘 · 도형
        </div>
        <Pencil className="h-4 w-4 text-gray-500" />
      </header>

      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
            자막
          </h3>
          <button
            type="button"
            onClick={() => onAddSubtitle("새 자막", "basic")}
            className="btn-ghost-neon mb-3 w-full justify-center text-center"
          >
            + 자막 추가
          </button>
          <div className="grid grid-cols-1 gap-2">
            {(
              [
                ["basic", "기본 스타일"],
                ["emphasis", "강조 스타일"],
                ["bubble", "말풍선 자막"],
              ] as const
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                onClick={() => onAddSubtitle(label, preset)}
                className="rounded-xl border border-white/5 bg-black/40 px-3 py-2 text-left text-xs text-gray-300 transition hover:border-neon/30"
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
            이모티콘
          </h3>
          <div className="grid grid-cols-5 gap-2">
            {EMOJIS.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => onAddEmoji(e)}
                className="flex aspect-square items-center justify-center rounded-full border border-neon/10 bg-black/50 text-xl transition hover:border-neon/40 hover:shadow-neon-sm"
              >
                {e}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
            도형
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {shapes.map((s) => (
              <button
                key={s.type}
                type="button"
                onClick={() => onAddShape(s.type)}
                className="flex flex-col items-center gap-1 rounded-xl border border-neon/10 bg-black/40 py-3 text-[10px] text-gray-400 transition hover:border-neon/40 hover:text-neon"
              >
                {s.icon}
                {s.label}
              </button>
            ))}
          </div>
        </section>
      </div>

      <footer className="border-t border-neon/10 p-4">
        <button
          type="button"
          className={`btn-ghost-neon flex w-full items-center justify-center gap-2 ${
            elementPlacementPending
              ? "border-neon bg-neon/10 text-neon shadow-neon-sm"
              : ""
          }`}
          onClick={
            elementPlacementPending
              ? onFinishElementPlacement
              : onStartElementPlacement
          }
        >
          <Hexagon className="h-4 w-4" />
          {elementPlacementPending ? "요소 추가 완료" : "+ 요소 추가"}
        </button>
      </footer>
    </aside>
  );
}
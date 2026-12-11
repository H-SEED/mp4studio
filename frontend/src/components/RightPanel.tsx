"use client";

import {
  Columns2,
  Grid2x2,
  LayoutGrid,
  LayoutTemplate,
  Monitor,
  PictureInPicture2,
  Rows2,
  Sparkles,
} from "lucide-react";

import type { SplitLayout, SplitLayoutType } from "@/types";

interface RightPanelProps {
  visible: boolean;
  layout: SplitLayout;
  onChange: (next: SplitLayout) => void;
  onApply: () => void;
}

const layouts: {
  type: SplitLayoutType;
  label: string;
  icon: React.ReactNode;
}[] = [
  { type: "1", label: "1화면", icon: <Monitor className="h-5 w-5" /> },
  {
    type: "2v",
    label: "2분할 (좌우)",
    icon: <Columns2 className="h-5 w-5" />,
  },
  {
    type: "2h",
    label: "2분할 (상하)",
    icon: <Rows2 className="h-5 w-5" />,
  },
  { type: "3", label: "3분할", icon: <LayoutGrid className="h-5 w-5" /> },
  { type: "4", label: "4분할", icon: <Grid2x2 className="h-5 w-5" /> },
  {
    type: "pip",
    label: "PIP",
    icon: <PictureInPicture2 className="h-5 w-5" />,
  },
];

const ratios = [
  { id: "1:1", label: "1:1" },
  { id: "16:9", label: "16:9" },
  { id: "9:16", label: "9:16" },
];

export function RightPanel({
  visible,
  layout,
  onChange,
  onApply,
}: RightPanelProps) {
  return (
    <aside
      className={`panel-glass flex h-full shrink-0 flex-col overflow-hidden transition-all duration-300 ease-out ${
        visible
          ? "w-72 translate-x-0 opacity-100"
          : "pointer-events-none w-0 min-w-0 max-w-0 border-0 opacity-0"
      }`}
    >
      <header className="flex items-center gap-2 border-b border-neon/10 px-4 py-3 text-sm font-medium">
        <LayoutTemplate className="h-4 w-4 text-neon" />
        화면 분할
      </header>

      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        <section>
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-gray-500">
            분할 레이아웃
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {layouts.map((item) => {
              const active = layout.type === item.type;
              return (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => onChange({ ...layout, type: item.type })}
                  className={`flex flex-col items-center gap-2 rounded-xl border px-2 py-3 text-[10px] transition ${
                    active
                      ? "border-neon bg-neon/10 text-neon shadow-neon-sm"
                      : "border-neon/10 bg-black/40 text-gray-400 hover:border-neon/30"
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
            화면 비율
          </h3>
          <div className="flex gap-2">
            {ratios.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onChange({ ...layout, aspectRatio: r.id })}
                className={`flex-1 rounded-lg border py-2 text-xs ${
                  layout.aspectRatio === r.id
                    ? "border-neon text-neon"
                    : "border-white/10 text-gray-500"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </section>

        <section>
          <label className="mb-2 flex justify-between text-xs text-gray-500">
            <span>테두리 두께</span>
            <span className="text-neon">{layout.borderWidth}px</span>
          </label>
          <input
            type="range"
            min={0}
            max={12}
            value={layout.borderWidth}
            onChange={(e) =>
              onChange({ ...layout, borderWidth: Number(e.target.value) })
            }
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-neon"
          />
        </section>

        <section>
          <label className="mb-2 flex justify-between text-xs text-gray-500">
            <span>분할 영역</span>
            <span className="text-neon">
              {Math.round(layout.splitArea * 100)}%
            </span>
          </label>
          <input
            type="range"
            min={0.2}
            max={0.8}
            step={0.01}
            value={layout.splitArea}
            onChange={(e) =>
              onChange({ ...layout, splitArea: Number(e.target.value) })
            }
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-neon"
          />
        </section>
      </div>

      <footer className="border-t border-neon/10 p-4">
        <button
          type="button"
          onClick={onApply}
          className="btn-neon flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm"
        >
          <Sparkles className="h-4 w-4" />
          레이아웃 적용
        </button>
      </footer>
    </aside>
  );
}
"use client";

import { ClipboardPaste, Loader2, Search } from "lucide-react";

interface URLBarProps {
  value: string;
  onChange: (v: string) => void;
  onSearch: () => void;
  onPaste: () => void;
  loading?: boolean;
}

export function URLBar({
  value,
  onChange,
  onSearch,
  onPaste,
  loading,
}: URLBarProps) {
  return (
    <div className="mx-auto w-full max-w-4xl px-4">
      <div className="input-pill group focus-within:border-neon/50 focus-within:shadow-neon-sm">
        <Search className="h-5 w-5 shrink-0 text-neon/70" aria-hidden />
        <input
          type="url"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onSearch()}
          placeholder="스트리밍 또는 영상 링크를 붙여넣으세요..."
          className="min-w-0 flex-1 bg-transparent text-gray-200 placeholder:text-gray-500 focus:outline-none"
        />
        <button
          type="button"
          onClick={onPaste}
          className="rounded-lg p-2 text-gray-400 transition hover:bg-neon/10 hover:text-neon"
          title="붙여넣기"
        >
          <ClipboardPaste className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={onSearch}
          disabled={loading}
          className="btn-neon flex h-10 shrink-0 items-center gap-2 rounded-full px-6 text-sm disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          검색
        </button>
      </div>
    </div>
  );
}
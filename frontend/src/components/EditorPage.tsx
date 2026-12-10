"use client";

import { LeftPanel } from "@/components/LeftPanel";
import { RightPanel } from "@/components/RightPanel";
import { URLBar } from "@/components/URLBar";
import { VideoPlayer } from "@/components/VideoPlayer";
import { useVideoEditor } from "@/hooks/useVideoEditor";

export default function EditorPage() {
  const editor = useVideoEditor();

  return (
    <main className="flex min-h-screen flex-col">
      <section className="flex min-h-[16.666vh] shrink-0 items-center border-b border-neon/5 py-6">
        <URLBar
          value={editor.urlInput}
          onChange={editor.setUrlInput}
          onSearch={editor.handleSearch}
          onPaste={editor.pasteFromClipboard}
          loading={editor.loading}
        />
      </section>

      {editor.error ? (
        <div className="mx-auto mt-4 max-w-4xl rounded-xl border border-red-500/30 bg-red-950/30 px-4 py-2 text-sm text-red-300">
          {editor.error}
        </div>
      ) : null}

      <section className="flex flex-1 flex-col gap-4 py-6 lg:flex-row lg:items-stretch lg:justify-center lg:gap-6 lg:px-2">
        <LeftPanel
          visible={editor.isEditing}
          elementPlacementPending={editor.elementPlacementPending}
          onStartElementPlacement={editor.startElementPlacement}
          onFinishElementPlacement={editor.finishElementPlacement}
          onAddSubtitle={editor.addSubtitle}
          onAddEmoji={editor.addEmoji}
          onAddShape={editor.addShape}
        />

        <div className="flex min-w-0 flex-1 flex-col justify-center">
          <VideoPlayer
            key={editor.videoMeta?.videoId ?? "empty"}
            videoSrc={editor.videoMeta?.streamUrl ?? null}
            isEditing={editor.isEditing}
            hasEdited={editor.hasEdited}
            exporting={editor.exporting}
            splitLayout={editor.appliedSplit}
            onToggleEdit={editor.handleToggleEdit}
            onDownload={editor.handleDownload}
            onRegisterCanvas={editor.registerCanvas}
            onRegisterVideo={editor.registerVideo}
            metaDuration={editor.videoMeta?.duration}
          />
          {editor.videoMeta?.title ? (
            <p className="mx-auto mt-3 max-w-5xl truncate px-4 text-center text-xs text-gray-500">
              {editor.videoMeta.title}
            </p>
          ) : null}
        </div>

        <RightPanel
          visible={editor.isEditing}
          layout={editor.splitLayout}
          onChange={editor.setSplitLayout}
          onApply={editor.applySplitLayout}
        />
      </section>
    </main>
  );
}
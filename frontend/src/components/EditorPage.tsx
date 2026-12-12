"use client";

import { CropEncodingBar } from "@/components/CropEncodingBar";
import { CropPreviewPanel } from "@/components/CropPreviewPanel";
import { GifPreviewPanel } from "@/components/GifPreviewPanel";
import { GifSplitTimeline } from "@/components/GifSplitTimeline";
import { LeftPanel } from "@/components/LeftPanel";
import { RightPanel } from "@/components/RightPanel";
import { URLBar } from "@/components/URLBar";
import { VideoPlayer } from "@/components/VideoPlayer";
import { useVideoEditor } from "@/hooks/useVideoEditor";

export default function EditorPage() {
  const editor = useVideoEditor();
  const gifMarkers = editor.gifSegments.map((s) => s.markerTime);
  const cropMode =
    editor.isEditing && !editor.isGifMode && editor.editSubMode === "crop";
  const splitMode =
    editor.isEditing && !editor.isGifMode && editor.editSubMode === "split";

  return (
    <main className="flex min-h-screen flex-col overflow-x-hidden">
      <section className="flex shrink-0 items-center border-b border-neon/5 py-4">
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

      <section className="flex w-full min-w-0 max-w-[100vw] flex-col items-start gap-4 overflow-x-hidden pb-8 pt-4 lg:flex-row lg:justify-center lg:gap-6 lg:px-2">
        <LeftPanel
          visible={editor.isEditing}
          elementPlacementPending={editor.elementPlacementPending}
          onStartElementPlacement={editor.startElementPlacement}
          onFinishElementPlacement={editor.finishElementPlacement}
          onAddSubtitle={editor.addSubtitle}
          onAddEmoji={editor.addEmoji}
          onAddShape={editor.addShape}
        />

        <div className="flex w-full min-w-0 flex-1 flex-col justify-start lg:max-w-5xl">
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
            editSubMode={editor.editSubMode}
            onEnterSplitMode={editor.enterSplitMode}
            onEnterCropMode={editor.enterCropMode}
            cropSettings={editor.cropSettings}
            cropNorm={editor.cropNorm}
            onCropChange={editor.setCropArea}
            isGifMode={editor.isGifMode}
            onToggleGifMode={editor.toggleGifMode}
            gifMarkers={gifMarkers}
            onCaptureGif={editor.captureGifSplit}
            gifCaptureDisabled={editor.gifSegments.length >= 4}
          />
          <GifSplitTimeline
            visible={editor.isEditing && editor.isGifMode}
            segments={editor.gifSegments}
          />
          <CropEncodingBar
            visible={cropMode}
            settings={editor.cropSettings}
            onChange={editor.updateCropSettings}
            encoding={editor.cropEncoding}
            onStartEncode={editor.startCropEncode}
          />
          {editor.videoMeta?.title ? (
            <p className="mx-auto mt-3 max-w-5xl truncate px-4 text-center text-xs text-gray-500">
              {editor.videoMeta.title}
            </p>
          ) : null}
        </div>

        <GifPreviewPanel
          visible={editor.isEditing && editor.isGifMode}
          videoSrc={editor.videoMeta?.streamUrl ?? null}
          segments={editor.gifSegments}
          format={editor.gifFormat}
          onFormatChange={editor.setGifFormat}
          onReset={editor.resetGifClips}
          onSave={editor.saveGifClip}
          saving={editor.gifSaving}
        />

        <CropPreviewPanel
          visible={cropMode}
          video={editor.linkedVideo}
          cropNorm={editor.cropNorm}
          settings={editor.cropSettings}
          encoding={editor.cropEncoding}
          cropReady={editor.cropExportReady}
          onDownloadCrop={editor.downloadCropResult}
        />

        <RightPanel
          visible={splitMode}
          layout={editor.splitLayout}
          onChange={editor.setSplitLayout}
          onApply={editor.applySplitLayout}
        />
      </section>
    </main>
  );
}
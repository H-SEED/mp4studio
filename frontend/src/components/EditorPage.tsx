"use client";

import { GifPreviewPanel } from "@/components/GifPreviewPanel";
import { GifSplitTimeline } from "@/components/GifSplitTimeline";
import { LeftPanel } from "@/components/LeftPanel";
import { TrackingBar } from "@/components/TrackingBar";
import { TrackingPanel } from "@/components/TrackingPanel";
import { URLBar } from "@/components/URLBar";
import { VideoPlayer } from "@/components/VideoPlayer";
import { useVideoEditor } from "@/hooks/useVideoEditor";

export default function EditorPage() {
  const editor = useVideoEditor();
  const gifMarkers = editor.gifSegments.map((s) => s.markerTime);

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
            trackingAssignMode={editor.assignTargetMode}
            trackingPoints={editor.trackingResult?.points ?? []}
            trackingFps={editor.trackingResult?.fps ?? 30}
            trackingVideoWidth={editor.trackingResult?.width ?? 0}
            trackingVideoHeight={editor.trackingResult?.height ?? 0}
            targetBbox={editor.targetBbox}
            onTargetBboxChange={editor.setTargetBbox}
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
          <TrackingBar
            visible={editor.isEditing && !editor.isGifMode}
            settings={editor.trackingSettings}
            onChange={editor.setTrackingSettings}
            assignMode={editor.assignTargetMode}
            onToggleAssign={editor.toggleAssignTarget}
            hasTarget={!!editor.targetBbox}
            analyzing={editor.trackingAnalyzing}
            onAnalyze={editor.runTrackingAnalysis}
            targetBbox={editor.targetBbox}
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

        <TrackingPanel
          visible={editor.isEditing && !editor.isGifMode}
          video={editor.linkedVideo}
          points={editor.trackingResult?.points ?? []}
          fps={editor.trackingResult?.fps ?? 30}
          videoWidth={editor.trackingResult?.width ?? 0}
          videoHeight={editor.trackingResult?.height ?? 0}
          settings={editor.trackingSettings}
          trackingReady={
            !!editor.trackingResult && editor.trackingResult.points.length > 0
          }
          analyzing={editor.trackingAnalyzing}
        />
      </section>
    </main>
  );
}
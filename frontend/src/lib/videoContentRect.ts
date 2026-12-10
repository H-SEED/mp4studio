export type ContentRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/** object-contain으로 그려진 실제 영상 영역 (플레이어 컨테이너 기준) */
export function getVideoContentRect(video: HTMLVideoElement): ContentRect {
  const cw = video.clientWidth;
  const ch = video.clientHeight;
  const vw = video.videoWidth;
  const vh = video.videoHeight;

  if (!cw || !ch) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }

  if (!vw || !vh) {
    return { left: 0, top: 0, width: cw, height: ch };
  }

  const containerAspect = cw / ch;
  const videoAspect = vw / vh;

  if (videoAspect > containerAspect) {
    const width = cw;
    const height = cw / videoAspect;
    return { left: 0, top: (ch - height) / 2, width, height };
  }

  const height = ch;
  const width = ch * videoAspect;
  return { left: (cw - width) / 2, top: 0, width, height };
}
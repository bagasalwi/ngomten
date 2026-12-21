import { STORY_VIDEO_MAX_BYTES, STORY_VIDEO_MAX_SECONDS, STORY_VIDEO_MIN_SECONDS } from "@ngomten/shared/src/story-settings";

type PostFile = { storageKey: string; mimeType?: string; duration?: number | null; bytes?: number | null };

/** Why "Video yang sama" can't be chosen for this post (one line), or "" when it can. */
export function storyVideoReason(kind: string | undefined, file: PostFile | undefined): string {
  const isVideo = Boolean(file) && (String(file!.mimeType || "").startsWith("video/") || /\.(mp4|mov|webm)$/i.test(file!.storageKey));
  if ((kind !== "reels" && kind !== "video") || !isVideo) return "Hanya untuk Reels atau video.";
  const seconds = Math.round(Number(file!.duration) || 0);
  if (seconds > STORY_VIDEO_MAX_SECONDS) return `Video ini ${seconds} detik; Story maksimal ${STORY_VIDEO_MAX_SECONDS} detik, jadi pakai kartu.`;
  if (Number(file!.duration) < STORY_VIDEO_MIN_SECONDS) return `Video ini ${seconds} detik; Story minimal ${STORY_VIDEO_MIN_SECONDS} detik, jadi pakai kartu.`;
  if (file!.bytes != null && Number(file!.bytes) > STORY_VIDEO_MAX_BYTES) return `Video ini ${Math.round(Number(file!.bytes) / 1024 / 1024)} MB; Story maksimal 100 MB, jadi pakai kartu.`;
  return "";
}

const readAsDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

/**
 * The post's picture for the Story preview as a data URL (the preview frame is sandboxed and
 * sends no session cookie): an image as it is, a video's frame at one second (the worker uses the
 * same second), else the content's thumbnail, else null.
 */
export async function postPictureDataUrl(file: PostFile | null, thumbUrl?: string | null): Promise<string | null> {
  const fromUrl = async (url: string) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(String(response.status));
    return readAsDataUrl(await response.blob());
  };
  try {
    if (!file) throw new Error("no file");
    const url = `/api/storage/${file.storageKey}`;
    if (!String(file.mimeType || "").startsWith("video/")) return await fromUrl(url);
    return await videoFrame(url);
  } catch {
    if (!thumbUrl) return null;
    try { return await fromUrl(thumbUrl); } catch { return null; }
  }
}

function videoFrame(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    const done = (error?: unknown) => { clearTimeout(timer); video.removeAttribute("src"); video.load(); if (error) reject(error); };
    const timer = setTimeout(() => done(new Error("timeout")), 15_000);
    video.muted = true; video.preload = "auto"; video.crossOrigin = "anonymous";
    video.onloadedmetadata = () => { video.currentTime = Math.min(1, Math.max(0, (video.duration || 1) - 0.05)); };
    video.onseeked = () => {
      try {
        const scale = Math.min(1, 1080 / Math.max(video.videoWidth, video.videoHeight, 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
        canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL("image/jpeg", 0.85);
        done();
        resolve(data);
      } catch (error) { done(error); }
    };
    video.onerror = () => done(new Error("video"));
    video.src = url;
  });
}

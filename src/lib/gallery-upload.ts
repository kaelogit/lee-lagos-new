import { supabase } from "./supabase";

const MAX_SIDE = 1080;
const TARGET_BITRATE = 2_500_000;
const MAX_UPLOAD_BYTES = 120 * 1024 * 1024;
const SKIP_COMPRESS_UNDER = 8 * 1024 * 1024;

async function authHeader() {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Please sign in again.");
  return { Authorization: `Bearer ${token}` };
}

function loadVideo(file: Blob) {
  return new Promise<HTMLVideoElement>((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;
    const url = URL.createObjectURL(file);
    video.src = url;
    video.onloadeddata = () => resolve(video);
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That video could not be read."));
    };
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Grab a still frame to use as the thumbnail. */
export async function makeGalleryPoster(file: File) {
  const video = await loadVideo(file);
  const url = video.src;

  try {
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      video.onseeked = done;
      const target = Math.min(0.4, Math.max(0.1, (video.duration || 1) * 0.05));
      if (video.readyState >= 2) video.currentTime = target;
      else video.onloadeddata = () => {
        video.currentTime = target;
      };
    });

    const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth || MAX_SIDE, video.videoHeight || MAX_SIDE));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round((video.videoWidth || MAX_SIDE) * scale));
    canvas.height = Math.max(1, Math.round((video.videoHeight || MAX_SIDE) * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not make a thumbnail.");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await canvasToBlob(canvas, "image/jpeg", 0.82);
    if (!blob) throw new Error("Could not make a thumbnail.");
    return new File([blob], "poster.jpg", { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Shrinks a phone video before upload when the browser can re-encode it.
 * If that fails, the original file is used (as long as it is under the size cap).
 */
export async function compressGalleryVideo(
  file: File,
  onProgress?: (label: string) => void
): Promise<File> {
  if (!file.type.startsWith("video/")) {
    throw new Error("Choose a video file.");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("That video is too large. Use one under 120 MB, or compress it first.");
  }
  if (file.size <= SKIP_COMPRESS_UNDER) {
    return file;
  }

  onProgress?.("Shrinking video…");

  try {
    const video = await loadVideo(file);
    const sourceUrl = video.src;
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
    const outW = Math.max(2, Math.round((width * scale) / 2) * 2);
    const outH = Math.max(2, Math.round((height * scale) / 2) * 2);

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const context = canvas.getContext("2d");
    if (!context) {
      URL.revokeObjectURL(sourceUrl);
      return file;
    }

    const stream = canvas.captureStream(30);
    const audioTracks = (video as HTMLVideoElement & { captureStream?: () => MediaStream })
      .captureStream?.()
      .getAudioTracks();
    if (audioTracks?.[0]) stream.addTrack(audioTracks[0]);

    const pickType = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find(
      (type) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)
    );
    if (!pickType) {
      URL.revokeObjectURL(sourceUrl);
      return file;
    }

    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(stream, {
      mimeType: pickType,
      videoBitsPerSecond: TARGET_BITRATE,
    });
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };

    const recorded = new Promise<File>((resolve, reject) => {
      recorder.onerror = () => reject(new Error("Video shrink failed."));
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: pickType.split(";")[0] });
        resolve(new File([blob], file.name.replace(/\.[^/.]+$/, "") + ".webm", { type: blob.type }));
      };
    });

    recorder.start(250);
    video.currentTime = 0;
    await video.play();

    const draw = () => {
      if (video.paused || video.ended) return;
      context.drawImage(video, 0, 0, outW, outH);
      requestAnimationFrame(draw);
    };
    draw();

    await new Promise<void>((resolve) => {
      video.onended = () => resolve();
    });
    recorder.stop();
    stream.getTracks().forEach((track) => track.stop());
    URL.revokeObjectURL(sourceUrl);

    const smaller = await recorded;
    if (smaller.size >= file.size) return file;
    return smaller;
  } catch {
    onProgress?.("Could not shrink this video; uploading the original…");
    return file;
  }
}

async function putFile(url: string, file: Blob, contentType: string) {
  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
  });
  if (!response.ok) {
    throw new Error(
      "The video could not reach storage. In Cloudflare R2, allow PUT uploads from this website (CORS), then try again."
    );
  }
}

export async function uploadGalleryVideoVariant(
  pieceId: string,
  file: File,
  label: string,
  sortOrder: number,
  onProgress?: (label: string) => void
) {
  onProgress?.("Preparing…");
  const compressed = await compressGalleryVideo(file, onProgress);
  onProgress?.("Making thumbnail…");
  const poster = await makeGalleryPoster(compressed);

  const headers = await authHeader();
  onProgress?.("Getting upload slot…");
  const prepare = await fetch("/api/gallery/prepare-upload", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      videoType: compressed.type || "video/mp4",
      posterType: poster.type || "image/jpeg",
    }),
  });
  const prepared = await prepare.json().catch(() => ({}));
  if (!prepare.ok) {
    throw new Error(prepared.error || "Could not start the upload.");
  }

  onProgress?.("Uploading video…");
  try {
    await putFile(prepared.videoUploadUrl, compressed, compressed.type || "video/mp4");
    onProgress?.("Uploading thumbnail…");
    await putFile(prepared.posterUploadUrl, poster, poster.type || "image/jpeg");

    onProgress?.("Saving…");
    const { data, error } = await supabase
      .from("gallery_videos")
      .insert([
        {
          piece_id: pieceId,
          label: label.trim() || "Option",
          video_key: prepared.videoKey,
          poster_key: prepared.posterKey,
          sort_order: sortOrder,
        },
      ])
      .select("*")
      .single();

    if (error) throw new Error(error.message);
    return data;
  } catch (error) {
    // If the database save fails after files went up, remove the orphan files.
    try {
      await deleteGalleryMediaKeys([prepared.videoKey, prepared.posterKey]);
    } catch {
      // ignore cleanup errors
    }
    throw error;
  }
}

export async function deleteGalleryMediaKeys(keys: string[]) {
  const clean = keys.filter(Boolean);
  if (clean.length === 0) return;
  const headers = await authHeader();
  const response = await fetch("/api/gallery/delete-media", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ keys: clean }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || "The files could not be deleted.");
  }
}

"use client";

type TrackPayload = {
  event: "view" | "share";
  pieceId: string;
  videoId?: string | null;
};

function viewKey(pieceId: string, videoId?: string | null) {
  return videoId
    ? `lee_gallery_view_video_${videoId}`
    : `lee_gallery_view_piece_${pieceId}`;
}

/** Sends a view or share count. Views are once per browser tab session. */
export function trackGalleryEvent(payload: TrackPayload) {
  if (typeof window === "undefined") return;

  if (payload.event === "view") {
    try {
      const key = viewKey(payload.pieceId, payload.videoId);
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Private mode may block sessionStorage; still count this once.
    }
  }

  void fetch("/api/gallery/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      event: payload.event,
      pieceId: payload.pieceId,
      videoId: payload.videoId || null,
    }),
    keepalive: true,
  }).catch(() => {
    // Analytics should never break the gallery.
  });
}

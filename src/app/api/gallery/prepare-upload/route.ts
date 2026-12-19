import { NextResponse } from "next/server";
import { requireAdmin } from "../../../../lib/require-admin";
import { createPresignedPutUrl, r2Configured } from "../../../../lib/r2";

export const runtime = "nodejs";

function randomId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }

  if (!r2Configured()) {
    return NextResponse.json(
      { error: "Image storage is not set up yet. Add the Cloudflare R2 keys, then try again." },
      { status: 500 }
    );
  }

  const body = await request.json().catch(() => null);
  const videoType = typeof body?.videoType === "string" ? body.videoType : "";
  const posterType = typeof body?.posterType === "string" ? body.posterType : "image/jpeg";

  if (!videoType.startsWith("video/")) {
    return NextResponse.json({ error: "Choose a video file." }, { status: 400 });
  }

  const videoExt =
    videoType.includes("webm") ? "webm" : videoType.includes("quicktime") ? "mov" : "mp4";
  const posterExt = posterType.includes("png") ? "png" : posterType.includes("webp") ? "webp" : "jpg";
  const id = randomId();
  const videoKey = `gallery/videos/${id}.${videoExt}`;
  const posterKey = `gallery/posters/${id}.${posterExt}`;

  try {
    const [videoUploadUrl, posterUploadUrl] = await Promise.all([
      createPresignedPutUrl(videoKey, videoType),
      createPresignedPutUrl(posterKey, posterType.startsWith("image/") ? posterType : "image/jpeg"),
    ]);

    return NextResponse.json({
      videoKey,
      posterKey,
      videoUploadUrl,
      posterUploadUrl,
    });
  } catch (error) {
    console.error("Gallery prepare upload failed:", error);
    return NextResponse.json({ error: "Could not start the video upload." }, { status: 500 });
  }
}

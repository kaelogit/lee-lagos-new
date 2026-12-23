import { NextResponse } from "next/server";
import { isGalleryUnlocked } from "../../../../lib/gallery-access";
import { getSignedGalleryVideoUrls } from "../../../../lib/gallery-catalog";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!(await isGalleryUnlocked())) {
    return NextResponse.json({ error: "Enter the code first." }, { status: 401 });
  }

  const videoId = new URL(request.url).searchParams.get("id")?.trim() || "";
  if (!videoId) {
    return NextResponse.json({ error: "Missing video." }, { status: 400 });
  }

  const media = await getSignedGalleryVideoUrls(videoId);
  if (!media?.playUrl) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  return NextResponse.json(media);
}

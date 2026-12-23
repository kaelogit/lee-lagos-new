import { NextResponse } from "next/server";
import { isGalleryUnlocked } from "../../../../lib/gallery-access";
import { supabaseAdmin } from "../../../../lib/supabase-admin";

export const runtime = "nodejs";

const trackAttempts = new Map<string, { count: number; resetAt: number }>();

function clientKey(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for") || "";
  return forwarded.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

function allowTrack(key: string) {
  const now = Date.now();
  const row = trackAttempts.get(key);
  if (!row || row.resetAt < now) {
    trackAttempts.set(key, { count: 1, resetAt: now + 60 * 1000 });
    return true;
  }
  if (row.count >= 60) return false;
  row.count += 1;
  return true;
}

async function bump(
  table: "gallery_pieces" | "gallery_videos",
  id: string,
  column: "view_count" | "share_count"
) {
  const db = supabaseAdmin();
  if (!db) return false;

  const { data, error } = await db
    .from(table)
    .select("view_count, share_count")
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return false;

  const current = column === "view_count" ? data.view_count : data.share_count;
  const next = (typeof current === "number" ? current : 0) + 1;
  const { error: updateError } = await db
    .from(table)
    .update({ [column]: next })
    .eq("id", id);

  return !updateError;
}

export async function POST(request: Request) {
  if (!(await isGalleryUnlocked())) {
    return NextResponse.json({ error: "Enter the code first." }, { status: 401 });
  }

  if (!allowTrack(clientKey(request))) {
    return NextResponse.json({ error: "Too many updates." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const event = body?.event === "share" ? "share" : body?.event === "view" ? "view" : null;
  const pieceId = typeof body?.pieceId === "string" ? body.pieceId.trim() : "";
  const videoId = typeof body?.videoId === "string" ? body.videoId.trim() : "";

  if (!event || !pieceId) {
    return NextResponse.json({ error: "Missing track details." }, { status: 400 });
  }

  const db = supabaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "Gallery is not ready." }, { status: 500 });
  }

  const { data: piece, error: pieceError } = await db
    .from("gallery_pieces")
    .select("id, is_published")
    .eq("id", pieceId)
    .maybeSingle();

  if (pieceError || !piece?.is_published) {
    return NextResponse.json({ error: "Piece not found." }, { status: 404 });
  }

  let videoOk = false;
  if (videoId) {
    const { data: video } = await db
      .from("gallery_videos")
      .select("id, piece_id")
      .eq("id", videoId)
      .maybeSingle();
    videoOk = Boolean(video && video.piece_id === pieceId);
    if (!videoOk) {
      return NextResponse.json({ error: "Video not found." }, { status: 404 });
    }
  }

  if (event === "share") {
    await bump("gallery_pieces", pieceId, "share_count");
    if (videoOk) await bump("gallery_videos", videoId, "share_count");
  } else if (videoId && videoOk) {
    await bump("gallery_videos", videoId, "view_count");
  } else {
    await bump("gallery_pieces", pieceId, "view_count");
  }

  return NextResponse.json({ ok: true });
}

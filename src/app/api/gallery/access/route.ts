import { NextResponse } from "next/server";
import { requireAdmin } from "../../../../lib/require-admin";
import { hashGalleryAccessCode, makeGalleryAccessCode } from "../../../../lib/gallery-access";
import { GALLERY_UNLOCK_COOKIE } from "../../../../lib/gallery-shared";
import { supabaseAdmin } from "../../../../lib/supabase-admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }

  const db = supabaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "The gallery database is not ready." }, { status: 500 });
  }

  const { data, error } = await db
    .from("gallery_settings")
    .select("access_code_hash, updated_at")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    hasCode: Boolean(data?.access_code_hash),
    updatedAt: data?.updated_at || null,
  });
}

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }

  const db = supabaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "The gallery database is not ready." }, { status: 500 });
  }

  const code = makeGalleryAccessCode();
  const hash = hashGalleryAccessCode(code);
  const updatedAt = new Date().toISOString();

  const { error } = await db.from("gallery_settings").upsert({
    id: 1,
    access_code_hash: hash,
    updated_at: updatedAt,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Clear this browser's old unlock cookie so a test visit needs the new code.
  const response = NextResponse.json({
    code,
    updatedAt,
    note: "Copy this code now. It will not be shown again. Make a new code if you lose it.",
  });
  response.cookies.set({
    name: GALLERY_UNLOCK_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}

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
    return NextResponse.json({ error: "The gallery is not ready yet." }, { status: 500 });
  }

  const withCode = await db
    .from("gallery_settings")
    .select("access_code_hash, access_code, updated_at")
    .eq("id", 1)
    .maybeSingle();

  if (!withCode.error) {
    return NextResponse.json({
      hasCode: Boolean(withCode.data?.access_code_hash),
      code: withCode.data?.access_code || null,
      updatedAt: withCode.data?.updated_at || null,
    });
  }

  const fallback = await db
    .from("gallery_settings")
    .select("access_code_hash, updated_at")
    .eq("id", 1)
    .maybeSingle();

  if (fallback.error) {
    return NextResponse.json({ error: fallback.error.message }, { status: 500 });
  }

  return NextResponse.json({
    hasCode: Boolean(fallback.data?.access_code_hash),
    code: null,
    updatedAt: fallback.data?.updated_at || null,
  });
}

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }

  const db = supabaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "The gallery is not ready yet." }, { status: 500 });
  }

  const code = makeGalleryAccessCode();
  const hash = hashGalleryAccessCode(code);
  const updatedAt = new Date().toISOString();

  const { error } = await db.from("gallery_settings").upsert({
    id: 1,
    access_code_hash: hash,
    access_code: code,
    updated_at: updatedAt,
  });

  if (error) {
    const missingColumn = /access_code/i.test(error.message);
    return NextResponse.json(
      {
        error: missingColumn
          ? "Run the latest gallery SQL in Supabase, then try again."
          : error.message,
      },
      { status: 500 }
    );
  }

  // Clear this browser's old unlock cookie so a test visit needs the new code.
  const response = NextResponse.json({
    code,
    updatedAt,
    note: "This code stays visible in Gallery admin.",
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

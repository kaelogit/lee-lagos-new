import { NextResponse } from "next/server";
import {
  galleryAccessCodeMatches,
  galleryUnlockCookieOptions,
  galleryUnlockToken,
  getGalleryAccessHash,
} from "../../../../lib/gallery-access";
import { isValidGalleryAccessCode } from "../../../../lib/gallery-shared";

export const runtime = "nodejs";

const unlockAttempts = new Map<string, { count: number; resetAt: number }>();

function clientKey(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for") || "";
  return forwarded.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

function allowUnlockAttempt(key: string) {
  const now = Date.now();
  const row = unlockAttempts.get(key);
  if (!row || row.resetAt < now) {
    unlockAttempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (row.count >= 20) return false;
  row.count += 1;
  return true;
}

export async function POST(request: Request) {
  if (!allowUnlockAttempt(clientKey(request))) {
    return NextResponse.json(
      { error: "Too many tries. Wait a bit, then try again." },
      { status: 429 }
    );
  }

  const body = await request.json().catch(() => null);
  const code = typeof body?.code === "string" ? body.code.trim() : "";

  if (!isValidGalleryAccessCode(code)) {
    return NextResponse.json({ error: "Enter the 6-digit code." }, { status: 400 });
  }

  const settings = await getGalleryAccessHash();
  if (!settings?.access_code_hash) {
    return NextResponse.json(
      { error: "The gallery code is not set up yet. Ask Lees Jewellers for a new code." },
      { status: 503 }
    );
  }

  if (!galleryAccessCodeMatches(code, settings.access_code_hash)) {
    return NextResponse.json({ error: "That code is not right." }, { status: 401 });
  }

  const token = galleryUnlockToken(settings.access_code_hash);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(galleryUnlockCookieOptions(token));
  return response;
}

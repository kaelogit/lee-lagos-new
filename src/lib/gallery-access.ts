import { createHash, randomInt, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { GALLERY_UNLOCK_COOKIE, isValidGalleryAccessCode } from "./gallery-shared";
import { supabaseAdmin } from "./supabase-admin";

/** Makes a random 6-digit code as a string (can start with 0). */
export function makeGalleryAccessCode() {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

function codePepper() {
  return process.env.GALLERY_CODE_PEPPER || process.env.SUPABASE_SERVICE_ROLE_KEY || "lee-gallery";
}

export function hashGalleryAccessCode(code: string) {
  return createHash("sha256").update(`${codePepper()}:${code.trim()}`).digest("hex");
}

export function galleryAccessCodeMatches(code: string, storedHash: string | null | undefined) {
  if (!storedHash || !isValidGalleryAccessCode(code)) return false;
  const next = Buffer.from(hashGalleryAccessCode(code), "utf8");
  const prev = Buffer.from(storedHash, "utf8");
  if (next.length !== prev.length) return false;
  return timingSafeEqual(next, prev);
}

/** Cookie value tied to the current code. A new code makes old cookies fail. */
export function galleryUnlockToken(storedHash: string) {
  return createHash("sha256").update(`unlock:${codePepper()}:${storedHash}`).digest("hex");
}

export function galleryUnlockCookieMatches(
  cookieValue: string | undefined,
  storedHash: string | null | undefined
) {
  if (!cookieValue || !storedHash) return false;
  const next = Buffer.from(cookieValue, "utf8");
  const prev = Buffer.from(galleryUnlockToken(storedHash), "utf8");
  if (next.length !== prev.length) return false;
  return timingSafeEqual(next, prev);
}

export async function getGalleryAccessHash() {
  const db = supabaseAdmin();
  if (!db) return null;
  const { data, error } = await db
    .from("gallery_settings")
    .select("access_code_hash, updated_at")
    .eq("id", 1)
    .maybeSingle();
  if (error) {
    console.error("gallery settings read failed:", error.message);
    return null;
  }
  return data;
}

export async function isGalleryUnlocked() {
  const settings = await getGalleryAccessHash();
  if (!settings?.access_code_hash) return false;
  const jar = await cookies();
  return galleryUnlockCookieMatches(jar.get(GALLERY_UNLOCK_COOKIE)?.value, settings.access_code_hash);
}

export function galleryUnlockCookieOptions(token: string) {
  return {
    name: GALLERY_UNLOCK_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    // Session cookie: cleared when the browser session ends. The 6-digit code itself does not expire.
  };
}

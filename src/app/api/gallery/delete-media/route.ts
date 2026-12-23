import { NextResponse } from "next/server";
import { requireAdmin } from "../../../../lib/require-admin";
import { deleteKeyFromR2, r2Configured } from "../../../../lib/r2";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (!admin) {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }

  if (!r2Configured()) {
    return NextResponse.json({ error: "Video files are not ready yet." }, { status: 500 });
  }

  const body = await request.json().catch(() => null);
  const keys = Array.isArray(body?.keys)
    ? body.keys.filter((key: unknown) => typeof key === "string" && key.startsWith("gallery/"))
    : [];

  if (keys.length === 0) {
    return NextResponse.json({ deleted: 0 });
  }

  let deleted = 0;
  for (const key of keys) {
    try {
      await deleteKeyFromR2(key);
      deleted += 1;
    } catch (error) {
      console.error("Gallery media delete failed:", key, error);
      return NextResponse.json({ error: "A gallery file could not be deleted." }, { status: 500 });
    }
  }

  return NextResponse.json({ deleted });
}

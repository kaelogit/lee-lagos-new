import { supabase } from "./supabase";

async function authHeader() {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error("Please sign in again.");
  }
  return { Authorization: `Bearer ${token}` };
}

// Browser does a first pass; the upload route compresses again with sharp.
const MAX_SIDE = 1400;
const SMALL_ENOUGH = 280 * 1024;

// Makes big phone photos smaller before they go up, so the shop loads fast.
// If anything goes wrong, the original photo is used as it is.
async function shrinkPhoto(file: File) {
  try {
    if (!file.type.startsWith("image/") || file.type === "image/gif") return file;

    const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));

    if (scale === 1 && file.size <= SMALL_ENOUGH) {
      picture.close();
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    const context = canvas.getContext("2d");
    if (!context) {
      picture.close();
      return file;
    }
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();

    // Photos with see-through parts (like cut-out pieces) stay see-through.
    const keepsClearParts = file.type === "image/png" || file.type === "image/webp";
    const wantedType = keepsClearParts ? "image/webp" : "image/jpeg";
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, wantedType, 0.85)
    );

    if (!blob || blob.type !== wantedType || blob.size >= file.size) return file;

    const extension = keepsClearParts ? "webp" : "jpg";
    const name = file.name.replace(/\.[^/.]+$/, "") + "." + extension;
    return new File([blob], name, { type: wantedType });
  } catch {
    return file;
  }
}

export async function uploadProductImage(original: File) {
  const headers = await authHeader();
  const file = await shrinkPhoto(original);
  const body = new FormData();
  body.append("file", file);

  const response = await fetch("/api/upload-image", {
    method: "POST",
    headers,
    body,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.url) {
    throw new Error(payload.error || "The photo could not be uploaded.");
  }

  return payload.url as string;
}

export async function deleteStoredImages(urls: string[]) {
  const clean = urls.filter(Boolean);
  if (clean.length === 0) return;

  const headers = await authHeader();
  const response = await fetch("/api/delete-images", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ urls: clean }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || "The photos could not be deleted.");
  }
}

export async function removeImageBackground(file: File) {
  const headers = await authHeader();
  const body = new FormData();
  body.append("image_file", file);

  const response = await fetch("/api/remove-background", {
    method: "POST",
    headers,
    body,
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || "Background removal failed. Please try another photo.");
  }

  const blob = await response.blob();
  const newName = file.name.replace(/\.[^/.]+$/, "") + "-nobg.png";
  return new File([blob], newName, { type: "image/png" });
}

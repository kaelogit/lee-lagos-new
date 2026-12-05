import sharp from "sharp";

const MAX_SIDE = 1200;
const QUALITY = 78;

/**
 * Makes a product photo small enough for phones.
 * See-through PNGs stay see-through (as WebP). Plain photos become JPEG.
 */
export async function compressProductImage(bytes: Buffer, contentType: string) {
  const type = (contentType || "").toLowerCase();
  if (type.includes("gif")) {
    return { bytes, contentType: type || "image/gif", extension: "gif" };
  }

  const picture = sharp(bytes, { failOn: "none" }).rotate();
  const info = await picture.metadata();
  const keepsClearParts = type.includes("png") || type.includes("webp") || Boolean(info.hasAlpha);

  let pipeline = picture.resize({
    width: MAX_SIDE,
    height: MAX_SIDE,
    fit: "inside",
    withoutEnlargement: true,
  });

  if (keepsClearParts) {
    const out = await pipeline.webp({ quality: QUALITY }).toBuffer();
    return { bytes: out, contentType: "image/webp", extension: "webp" };
  }

  const out = await pipeline.jpeg({ quality: QUALITY, mozjpeg: true }).toBuffer();
  return { bytes: out, contentType: "image/jpeg", extension: "jpg" };
}

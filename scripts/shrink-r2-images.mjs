/**
 * One-time clean up of product photos that are too big.
 * Every photo used by a product is made smaller and put back under the same
 * web address, so nothing in the database changes.
 * A copy of each big original is kept first under "originals/" in the same bucket.
 *
 *   node scripts/shrink-r2-images.mjs          (do it)
 *   node scripts/shrink-r2-images.mjs --look   (only show what would change)
 */
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const MAX_SIDE = 1200;
const SMALL_ENOUGH = 180 * 1024;
const onlyLook = process.argv.includes("--look");

function loadEnvFile(name) {
  const path = resolve(process.cwd(), name);
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

const needed = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
  "NEXT_PUBLIC_IMAGE_BASE_URL",
];
const missing = needed.filter((name) => !process.env[name]);
if (missing.length > 0) {
  console.error("Missing values in .env.local:", missing.join(", "));
  process.exit(1);
}

const bucket = process.env.R2_BUCKET_NAME;
const imageBase = process.env.NEXT_PUBLIC_IMAGE_BASE_URL.replace(/\/$/, "");

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

function keyFromUrl(url) {
  if (typeof url !== "string" || !url.startsWith(`${imageBase}/`)) return null;
  const path = url.slice(imageBase.length + 1).split("?")[0];
  return path ? decodeURIComponent(path) : null;
}

async function shrinkOne(key) {
  const got = await r2.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const original = Buffer.from(await got.Body.transformToByteArray());
  const contentType = got.ContentType || "image/jpeg";

  const info = await sharp(original).metadata();
  const longSide = Math.max(info.width || 0, info.height || 0);
  if (original.length <= SMALL_ENOUGH && longSide <= MAX_SIDE) {
    return { key, status: "skipped", before: original.length, after: original.length };
  }

  let picture = sharp(original).rotate().resize({
    width: MAX_SIDE,
    height: MAX_SIDE,
    fit: "inside",
    withoutEnlargement: true,
  });

  // Stay in the same file type as the URL, so nothing breaks in the browser.
  let outType = contentType;
  if (contentType.includes("png") || key.toLowerCase().endsWith(".png") || info.hasAlpha) {
    picture = picture.png({ compressionLevel: 9, palette: true, quality: 80 });
    outType = "image/png";
  } else if (contentType.includes("webp") || key.toLowerCase().endsWith(".webp")) {
    picture = picture.webp({ quality: 78 });
    outType = "image/webp";
  } else {
    picture = picture.jpeg({ quality: 75, mozjpeg: true });
    outType = "image/jpeg";
  }

  const smaller = await picture.toBuffer();
  if (smaller.length >= original.length) {
    return { key, status: "skipped", before: original.length, after: original.length };
  }

  if (!onlyLook) {
    const backupKey = `originals/${key}`;
    let hasBackup = false;
    try {
      await r2.send(new HeadObjectCommand({ Bucket: bucket, Key: backupKey }));
      hasBackup = true;
    } catch {
      hasBackup = false;
    }
    if (!hasBackup) {
      await r2.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: backupKey,
          Body: original,
          ContentType: contentType,
        })
      );
    }
    await r2.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: smaller,
        ContentType: outType,
        CacheControl: "public, max-age=31536000, immutable",
      })
    );
  }

  return { key, status: "shrunk", before: original.length, after: smaller.length };
}

const { data, error } = await supabase.from("products").select("images");
if (error) {
  console.error("Could not read products:", error.message);
  process.exit(1);
}

const keys = [...new Set((data || []).flatMap((row) => row.images || []).map(keyFromUrl).filter(Boolean))].filter(
  (key) => !key.startsWith("originals/")
);
console.log(`${keys.length} photos found.${onlyLook ? " (only looking)" : ""}`);

const results = [];
let next = 0;
async function worker() {
  while (next < keys.length) {
    const key = keys[next++];
    try {
      const result = await shrinkOne(key);
      results.push(result);
      if (results.length % 25 === 0) console.log(`  ${results.length} / ${keys.length} done`);
    } catch (problem) {
      results.push({ key, status: "failed", before: 0, after: 0 });
      console.error(`Failed: ${key} - ${problem.message}`);
    }
  }
}
await Promise.all(Array.from({ length: 4 }, worker));

const mb = (bytes) => (bytes / 1048576).toFixed(1) + " MB";
const shrunk = results.filter((r) => r.status === "shrunk");
const before = results.reduce((sum, r) => sum + r.before, 0);
const after = results.reduce((sum, r) => sum + r.after, 0);
console.log(`Made smaller: ${shrunk.length}`);
console.log(`Already fine: ${results.filter((r) => r.status === "skipped").length}`);
console.log(`Failed: ${results.filter((r) => r.status === "failed").length}`);
console.log(`Total size: ${mb(before)} -> ${mb(after)}`);

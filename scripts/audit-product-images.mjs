/**
 * Checks every product photo used in the shop.
 * Reports missing URLs, bad HTTP answers, and files that are not real pictures.
 * With --fix, restores a broken photo from originals/ when a backup exists.
 *
 *   node scripts/audit-product-images.mjs
 *   node scripts/audit-product-images.mjs --fix
 */
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const doFix = process.argv.includes("--fix");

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
  console.error("Missing values:", missing.join(", "));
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

async function checkOne(url) {
  const key = keyFromUrl(url);
  const result = {
    url,
    key,
    ok: false,
    status: 0,
    bytes: 0,
    type: "",
    width: 0,
    height: 0,
    error: "",
    fixed: false,
  };

  if (!key) {
    result.error = "URL is not on the image host";
    return result;
  }

  try {
    const response = await fetch(url, { cache: "no-store" });
    result.status = response.status;
    result.type = response.headers.get("content-type") || "";
    if (!response.ok) {
      result.error = `HTTP ${response.status}`;
    } else {
      const buffer = Buffer.from(await response.arrayBuffer());
      result.bytes = buffer.length;
      if (buffer.length < 32) {
        result.error = "File is empty or tiny";
      } else {
        try {
          const meta = await sharp(buffer, { failOn: "none" }).metadata();
          result.width = meta.width || 0;
          result.height = meta.height || 0;
          if (!result.width || !result.height) {
            result.error = "Not a readable picture";
          } else if (!result.type.startsWith("image/")) {
            result.error = `Bad content type: ${result.type || "(none)"}`;
          } else {
            result.ok = true;
          }
        } catch (err) {
          result.error = `Decode failed: ${err.message}`;
        }
      }
    }
  } catch (err) {
    result.error = `Fetch failed: ${err.message}`;
  }

  if (!result.ok && doFix && key) {
    try {
      const backupKey = `originals/${key}`;
      await r2.send(new HeadObjectCommand({ Bucket: bucket, Key: backupKey }));
      const got = await r2.send(new GetObjectCommand({ Bucket: bucket, Key: backupKey }));
      const body = Buffer.from(await got.Body.transformToByteArray());
      const type = got.ContentType || "image/jpeg";
      await r2.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: type,
          CacheControl: "public, max-age=86400",
        })
      );
      // Re-check
      const again = await checkOne(url);
      if (again.ok) {
        result.ok = true;
        result.fixed = true;
        result.error = "";
        result.status = again.status;
        result.bytes = again.bytes;
        result.type = again.type;
        result.width = again.width;
        result.height = again.height;
      } else {
        result.error = `Restore tried, still bad: ${again.error}`;
      }
    } catch {
      result.error = `${result.error || "Broken"} (no backup to restore)`;
    }
  }

  return result;
}

const { data, error } = await supabase.from("products").select("id,name,images");
if (error) {
  console.error(error.message);
  process.exit(1);
}

const noPhotos = (data || []).filter((p) => !p.images || p.images.length === 0);
const rows = [];
for (const product of data || []) {
  for (const url of product.images || []) {
    rows.push({ productId: product.id, name: product.name, url });
  }
}

console.log(`Products: ${data.length}`);
console.log(`Products with no photos: ${noPhotos.length}`);
console.log(`Photo URLs to check: ${rows.length}${doFix ? " (will restore broken ones)" : ""}`);

const results = [];
let next = 0;
async function worker() {
  while (next < rows.length) {
    const row = rows[next++];
    const checked = await checkOne(row.url);
    results.push({ ...row, ...checked });
    if (results.length % 40 === 0) console.log(`  ${results.length} / ${rows.length}`);
  }
}
await Promise.all(Array.from({ length: 6 }, worker));

const broken = results.filter((r) => !r.ok);
const fixed = results.filter((r) => r.fixed);
const ok = results.filter((r) => r.ok);

console.log(`OK: ${ok.length}`);
console.log(`Fixed: ${fixed.length}`);
console.log(`Broken: ${broken.length}`);
if (noPhotos.length) {
  console.log("Products with no photos:");
  for (const p of noPhotos.slice(0, 20)) console.log(`  - ${p.name} (${p.id})`);
}
if (broken.length) {
  console.log("Broken photos:");
  for (const b of broken.slice(0, 40)) {
    console.log(`  - ${b.name}: ${b.error} | ${b.url}`);
  }
}

process.exit(broken.length || noPhotos.length ? 1 : 0);

import {
  GALLERY_MAIN_CATEGORIES,
  GalleryMainCategory,
  GalleryPiece,
  GallerySort,
  GallerySubcategory,
  GalleryVideo,
  galleryMainCategoryFromSlug,
  galleryMainCategorySlug,
} from "./gallery-shared";
import { createPresignedGetUrl, publicUrlForKey, r2Configured } from "./r2";
import { supabaseAdmin } from "./supabase-admin";

export type GalleryStudioVideo = {
  id: string;
  label: string;
  sort_order: number;
  playUrl: string;
  posterUrl: string;
};

export type GalleryStudioPieceCard = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  created_at: string;
  posterUrl: string;
  videoCount: number;
};

export type GalleryStudioPieceDetail = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  created_at: string;
  mainCategory: GalleryMainCategory;
  subcategory: Pick<GallerySubcategory, "id" | "name" | "slug">;
  videos: GalleryStudioVideo[];
};

/** Play/poster URL for unlocked studio pages only (never call without an unlock check). */
async function studioMediaUrl(key: string | null | undefined) {
  if (!key || !r2Configured()) return "";
  try {
    // Same public CDN path admin already uses — reliable in the browser.
    // Fall back to a short-lived signed link if the public base URL is missing.
    return publicUrlForKey(key);
  } catch {
    try {
      return await createPresignedGetUrl(key, 60 * 60 * 2);
    } catch (error) {
      console.error("gallery media url failed:", error);
      return "";
    }
  }
}

function db() {
  return supabaseAdmin();
}

export async function listGalleryHomeCategories() {
  const client = db();
  if (!client) return [] as { category: GalleryMainCategory; slug: string; folderCount: number }[];

  const { data: subs, error } = await client.from("gallery_subcategories").select("id, main_category");
  if (error || !subs?.length) return [];

  const subIds = subs.map((row) => row.id);
  const { data: pieces } = await client
    .from("gallery_pieces")
    .select("id, subcategory_id")
    .eq("is_published", true)
    .in("subcategory_id", subIds);
  if (!pieces?.length) return [];

  const pieceIds = pieces.map((row) => row.id);
  const { data: videos } = await client
    .from("gallery_videos")
    .select("piece_id")
    .in("piece_id", pieceIds);
  const withVideo = new Set((videos || []).map((row) => row.piece_id));
  const liveSubs = new Set(
    pieces.filter((row) => withVideo.has(row.id)).map((row) => row.subcategory_id)
  );
  const counts = new Map<string, number>();
  for (const sub of subs) {
    if (!liveSubs.has(sub.id)) continue;
    counts.set(sub.main_category, (counts.get(sub.main_category) || 0) + 1);
  }

  return GALLERY_MAIN_CATEGORIES.filter((category) => (counts.get(category) || 0) > 0).map(
    (category) => ({
      category,
      slug: galleryMainCategorySlug(category),
      folderCount: counts.get(category) || 0,
    })
  );
}

export async function listGallerySubcategories(mainCategory: GalleryMainCategory) {
  const client = db();
  if (!client) return [] as (GallerySubcategory & { pieceCount: number })[];

  const { data: subs, error } = await client
    .from("gallery_subcategories")
    .select("*")
    .eq("main_category", mainCategory)
    .order("name");
  if (error || !subs?.length) return [];

  const ids = subs.map((row) => row.id);
  const { data: pieces } = await client
    .from("gallery_pieces")
    .select("id, subcategory_id")
    .eq("is_published", true)
    .in("subcategory_id", ids);
  if (!pieces?.length) return [];

  const pieceIds = pieces.map((row) => row.id);
  const { data: videos } = await client
    .from("gallery_videos")
    .select("piece_id")
    .in("piece_id", pieceIds);
  const withVideo = new Set((videos || []).map((row) => row.piece_id));

  const counts = new Map<string, number>();
  for (const piece of pieces) {
    if (!withVideo.has(piece.id)) continue;
    counts.set(piece.subcategory_id, (counts.get(piece.subcategory_id) || 0) + 1);
  }

  return (subs as GallerySubcategory[])
    .map((sub) => ({ ...sub, pieceCount: counts.get(sub.id) || 0 }))
    .filter((sub) => sub.pieceCount > 0);
}

export async function getGallerySubcategory(mainCategory: GalleryMainCategory, subSlug: string) {
  const client = db();
  if (!client) return null;
  const { data, error } = await client
    .from("gallery_subcategories")
    .select("*")
    .eq("main_category", mainCategory)
    .eq("slug", subSlug)
    .maybeSingle();
  if (error || !data) return null;
  return data as GallerySubcategory;
}

export async function listGalleryPieces(
  subcategoryId: string,
  sort: GallerySort = "newest"
): Promise<GalleryStudioPieceCard[]> {
  const client = db();
  if (!client) return [];

  const { data: pieces, error } = await client
    .from("gallery_pieces")
    .select("*")
    .eq("subcategory_id", subcategoryId)
    .eq("is_published", true)
    .order("created_at", { ascending: sort === "oldest" });
  if (error || !pieces?.length) return [];

  const typed = pieces as GalleryPiece[];
  const ids = typed.map((piece) => piece.id);
  const { data: videos } = await client
    .from("gallery_videos")
    .select("id, piece_id, poster_key, sort_order")
    .in("piece_id", ids)
    .order("sort_order", { ascending: true });

  const firstByPiece = new Map<string, { poster_key: string | null; count: number }>();
  for (const video of videos || []) {
    const row = firstByPiece.get(video.piece_id);
    if (!row) {
      firstByPiece.set(video.piece_id, { poster_key: video.poster_key, count: 1 });
    } else {
      row.count += 1;
    }
  }

  const cards: GalleryStudioPieceCard[] = [];
  for (const piece of typed) {
    const media = firstByPiece.get(piece.id);
    if (!media) continue;
    cards.push({
      id: piece.id,
      name: piece.name,
      slug: piece.slug,
      description: piece.description,
      created_at: piece.created_at,
      posterUrl: await studioMediaUrl(media.poster_key),
      videoCount: media.count,
    });
  }
  return cards;
}

export async function getGalleryPieceDetail(
  mainSlug: string,
  subSlug: string,
  pieceSlug: string
): Promise<GalleryStudioPieceDetail | null> {
  const mainCategory = galleryMainCategoryFromSlug(mainSlug);
  if (!mainCategory) return null;

  const sub = await getGallerySubcategory(mainCategory, subSlug);
  if (!sub) return null;

  const client = db();
  if (!client) return null;

  const { data: piece, error } = await client
    .from("gallery_pieces")
    .select("*")
    .eq("subcategory_id", sub.id)
    .eq("slug", pieceSlug)
    .eq("is_published", true)
    .maybeSingle();
  if (error || !piece) return null;

  const { data: videos } = await client
    .from("gallery_videos")
    .select("*")
    .eq("piece_id", piece.id)
    .order("sort_order", { ascending: true });

  const typedVideos = (videos || []) as GalleryVideo[];
  if (!typedVideos.length) return null;

  const studioVideos: GalleryStudioVideo[] = [];
  for (const video of typedVideos) {
    studioVideos.push({
      id: video.id,
      label: video.label || "Option",
      sort_order: video.sort_order,
      playUrl: await studioMediaUrl(video.video_key),
      posterUrl: await studioMediaUrl(video.poster_key),
    });
  }

  return {
    id: piece.id,
    name: piece.name,
    slug: piece.slug,
    description: piece.description,
    created_at: piece.created_at,
    mainCategory,
    subcategory: { id: sub.id, name: sub.name, slug: sub.slug },
    videos: studioVideos,
  };
}

export async function getSignedGalleryVideoUrls(videoId: string) {
  const client = db();
  if (!client) return null;
  const { data, error } = await client
    .from("gallery_videos")
    .select("id, video_key, poster_key, piece_id")
    .eq("id", videoId)
    .maybeSingle();
  if (error || !data) return null;

  const { data: piece } = await client
    .from("gallery_pieces")
    .select("id, is_published")
    .eq("id", data.piece_id)
    .maybeSingle();
  if (!piece?.is_published) return null;

  return {
    id: data.id,
    playUrl: await studioMediaUrl(data.video_key),
    posterUrl: await studioMediaUrl(data.poster_key),
  };
}

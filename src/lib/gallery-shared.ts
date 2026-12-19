/** Same main lines as the shop inventory. */
export const GALLERY_MAIN_CATEGORIES = [
  "Watches",
  "Moissanite",
  "Diamond",
  "Eyeglasses",
  "Gold",
  "Perfumes",
  "Hustle X Lee",
] as const;

export type GalleryMainCategory = (typeof GALLERY_MAIN_CATEGORIES)[number];

export const GALLERY_UNLOCK_COOKIE = "lee_gallery_unlock";

export function isGalleryMainCategory(value: string): value is GalleryMainCategory {
  return (GALLERY_MAIN_CATEGORIES as readonly string[]).includes(value);
}

export function slugifyGallery(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function isValidGalleryAccessCode(code: string) {
  return /^\d{6}$/.test(code.trim());
}

/** URL folder for a main line, e.g. Watches → watches */
export function galleryMainCategorySlug(category: string) {
  return slugifyGallery(category);
}

export function galleryMainCategoryFromSlug(slug: string): GalleryMainCategory | null {
  const found = GALLERY_MAIN_CATEGORIES.find((item) => slugifyGallery(item) === slug);
  return found || null;
}

export function galleryPiecePath(
  mainCategory: string,
  subSlug: string,
  pieceSlug: string,
  videoId?: string | null
) {
  const base = `/gallery/${galleryMainCategorySlug(mainCategory)}/${subSlug}/${pieceSlug}`;
  if (!videoId) return base;
  return `${base}?v=${encodeURIComponent(videoId)}`;
}

export type GallerySort = "newest" | "oldest";

export function parseGallerySort(value: string | null | undefined): GallerySort {
  return value === "oldest" ? "oldest" : "newest";
}

export type GallerySubcategory = {
  id: string;
  main_category: string;
  name: string;
  slug: string;
  created_at: string;
};

export type GalleryPiece = {
  id: string;
  subcategory_id: string;
  name: string;
  slug: string;
  description: string | null;
  is_published: boolean;
  view_count: number;
  share_count: number;
  created_at: string;
  updated_at: string;
};

export type GalleryVideo = {
  id: string;
  piece_id: string;
  label: string;
  video_key: string;
  poster_key: string | null;
  sort_order: number;
  view_count: number;
  share_count: number;
  created_at: string;
};

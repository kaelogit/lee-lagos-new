import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import GalleryShell from "../../../../../components/gallery/GalleryShell";
import GalleryPieceStudio from "../../../../../components/gallery/GalleryPieceStudio";
import { getGalleryPieceDetail } from "../../../../../lib/gallery-catalog";
import { galleryMainCategorySlug } from "../../../../../lib/gallery-shared";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string; sub: string; piece: string }>;
}): Promise<Metadata> {
  const { category, sub, piece: pieceSlug } = await params;
  const detail = await getGalleryPieceDetail(category, sub, pieceSlug);
  if (!detail) return { title: "Gallery" };
  return {
    title: detail.name,
    description: detail.description || "Gallery from Lees Jewellers.",
    robots: { index: false, follow: false },
  };
}

export default async function GalleryPiecePage({
  params,
}: {
  params: Promise<{ category: string; sub: string; piece: string }>;
}) {
  const { category, sub, piece: pieceSlug } = await params;
  const detail = await getGalleryPieceDetail(category, sub, pieceSlug);
  if (!detail) notFound();

  const mainSlug = galleryMainCategorySlug(detail.mainCategory);

  return (
    <GalleryShell
      crumbs={[
        { label: detail.mainCategory, href: `/gallery/${mainSlug}` },
        {
          label: detail.subcategory.name,
          href: `/gallery/${mainSlug}/${detail.subcategory.slug}`,
        },
        { label: detail.name },
      ]}
    >
      <Suspense fallback={<p className="text-sm text-white/50">Loading piece…</p>}>
        <GalleryPieceStudio piece={detail} />
      </Suspense>
    </GalleryShell>
  );
}

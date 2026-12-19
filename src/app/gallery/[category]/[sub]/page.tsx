import { notFound } from "next/navigation";
import { Suspense } from "react";
import GalleryShell from "../../../../components/gallery/GalleryShell";
import GalleryPieceGrid from "../../../../components/gallery/GalleryPieceGrid";
import {
  getGallerySubcategory,
  listGalleryPieces,
} from "../../../../lib/gallery-catalog";
import {
  galleryMainCategoryFromSlug,
  galleryMainCategorySlug,
  parseGallerySort,
} from "../../../../lib/gallery-shared";

export const dynamic = "force-dynamic";

export default async function GallerySubcategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ category: string; sub: string }>;
  searchParams: Promise<{ sort?: string }>;
}) {
  const { category: categorySlug, sub: subSlug } = await params;
  const query = await searchParams;
  const mainCategory = galleryMainCategoryFromSlug(categorySlug);
  if (!mainCategory) notFound();

  const subcategory = await getGallerySubcategory(mainCategory, subSlug);
  if (!subcategory) notFound();

  const sort = parseGallerySort(query.sort);
  const pieces = await listGalleryPieces(subcategory.id, sort);
  const basePath = `/gallery/${galleryMainCategorySlug(mainCategory)}/${subcategory.slug}`;

  return (
    <GalleryShell
      crumbs={[
        { label: mainCategory, href: `/gallery/${categorySlug}` },
        { label: subcategory.name },
      ]}
    >
      <div className="mb-6">
        <h1 className="font-heading text-3xl font-bold uppercase tracking-tight sm:text-4xl">
          {subcategory.name}
        </h1>
      </div>

      <Suspense fallback={<p className="text-sm text-white/50">Loading pieces…</p>}>
        <GalleryPieceGrid pieces={pieces} sort={sort} basePath={basePath} />
      </Suspense>
    </GalleryShell>
  );
}

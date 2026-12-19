import Link from "next/link";
import { notFound } from "next/navigation";
import GalleryShell from "../../../components/gallery/GalleryShell";
import GalleryEmpty from "../../../components/gallery/GalleryEmpty";
import { listGallerySubcategories } from "../../../lib/gallery-catalog";
import { galleryMainCategoryFromSlug } from "../../../lib/gallery-shared";

export const dynamic = "force-dynamic";

export default async function GalleryCategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category: categorySlug } = await params;
  const mainCategory = galleryMainCategoryFromSlug(categorySlug);
  if (!mainCategory) notFound();

  const folders = await listGallerySubcategories(mainCategory);

  return (
    <GalleryShell crumbs={[{ label: mainCategory }]}>
      <div className="mb-10">
        <h1 className="font-heading text-3xl font-bold uppercase tracking-tight sm:text-4xl">
          {mainCategory}
        </h1>
      </div>

      {folders.length === 0 ? (
        <GalleryEmpty title="Nothing here yet" />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
          {folders.map((folder) => (
            <Link
              key={folder.id}
              href={`/gallery/${categorySlug}/${folder.slug}`}
              className="rounded-sm border border-white/10 bg-white/[0.03] px-5 py-7 transition hover:border-white/30"
            >
              <p className="font-heading text-lg font-semibold uppercase tracking-wide">
                {folder.name}
              </p>
              <p className="mt-2 text-[10px] uppercase tracking-[0.18em] text-white/45">
                {folder.pieceCount} {folder.pieceCount === 1 ? "piece" : "pieces"}
              </p>
            </Link>
          ))}
        </div>
      )}
    </GalleryShell>
  );
}

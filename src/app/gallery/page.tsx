import GalleryShell from "../../components/gallery/GalleryShell";
import GalleryEmpty from "../../components/gallery/GalleryEmpty";
import GalleryHomeCategories from "../../components/gallery/GalleryHomeCategories";
import { listGalleryHomeCategories } from "../../lib/gallery-catalog";

export const dynamic = "force-dynamic";

export default async function GalleryHomePage() {
  const categories = await listGalleryHomeCategories();

  return (
    <GalleryShell>
      <div className="mb-10">
        <h1 className="font-heading text-4xl font-bold uppercase tracking-tight sm:text-5xl">
          Gallery
        </h1>
      </div>

      {categories.length === 0 ? (
        <GalleryEmpty title="Nothing here yet" />
      ) : (
        <GalleryHomeCategories categories={categories} />
      )}
    </GalleryShell>
  );
}

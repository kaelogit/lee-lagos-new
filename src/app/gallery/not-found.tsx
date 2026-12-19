import Link from "next/link";
import GalleryShell from "../../components/gallery/GalleryShell";

export default function GalleryNotFound() {
  return (
    <GalleryShell>
      <div className="py-20 text-center">
        <h1 className="font-heading text-3xl font-bold uppercase tracking-tight">Not found</h1>
        <p className="mt-3 text-sm text-white/55">That gallery page is not available.</p>
        <Link
          href="/gallery"
          className="mt-8 inline-flex h-11 items-center rounded-sm bg-white px-5 text-[11px] font-bold uppercase tracking-[0.16em] text-black"
        >
          Back to gallery
        </Link>
      </div>
    </GalleryShell>
  );
}

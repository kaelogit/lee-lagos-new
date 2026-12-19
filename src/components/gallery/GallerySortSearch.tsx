"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import type { GallerySort } from "../../lib/gallery-shared";

export default function GallerySortSearch({
  sort,
  query,
  onQueryChange,
}: {
  sort: GallerySort;
  query: string;
  onQueryChange: (value: string) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function setSort(next: GallerySort) {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "newest") params.delete("sort");
    else params.set("sort", next);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  return (
    <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <input
        type="search"
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        placeholder="Search pieces"
        className="h-11 w-full rounded-sm border border-white/15 bg-white/5 px-3 text-sm text-white outline-none placeholder:text-white/35 focus:border-white/40 sm:max-w-xs"
      />
      <div className="flex gap-2">
        {(["newest", "oldest"] as GallerySort[]).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setSort(option)}
            className={`h-10 rounded-sm px-4 text-[10px] font-bold uppercase tracking-[0.18em] ${
              sort === option
                ? "bg-white text-black"
                : "border border-white/15 text-white/70 hover:border-white/35"
            }`}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import type { GallerySort } from "../../lib/gallery-shared";
import type { GalleryStudioPieceCard } from "../../lib/gallery-catalog";
import GallerySortSearch from "./GallerySortSearch";
import GalleryEmpty from "./GalleryEmpty";

export default function GalleryPieceGrid({
  pieces,
  sort,
  basePath,
}: {
  pieces: GalleryStudioPieceCard[];
  sort: GallerySort;
  basePath: string;
}) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return pieces;
    return pieces.filter(
      (piece) =>
        piece.name.toLowerCase().includes(needle) ||
        (piece.description || "").toLowerCase().includes(needle)
    );
  }, [pieces, query]);

  return (
    <>
      <GallerySortSearch sort={sort} query={query} onQueryChange={setQuery} />
      {filtered.length === 0 ? (
        <GalleryEmpty title={query ? "No matches" : "Nothing here yet"} />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3">
          {filtered.map((piece, index) => (
            <motion.div
              key={piece.id}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: Math.min(index * 0.04, 0.35) }}
            >
              <Link href={`${basePath}/${piece.slug}`} className="group block">
                <div className="relative aspect-[3/4] overflow-hidden rounded-sm bg-white/5">
                  {piece.posterUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={piece.posterUrl}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs uppercase tracking-widest text-white/30">
                      Video
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-80" />
                  <div className="absolute inset-x-0 bottom-0 p-3">
                    <p className="font-heading text-sm font-semibold uppercase tracking-wide line-clamp-2">
                      {piece.name}
                    </p>
                    {piece.videoCount > 1 && (
                      <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-white/55">
                        {piece.videoCount} options
                      </p>
                    )}
                  </div>
                </div>
              </Link>
            </motion.div>
          ))}
        </div>
      )}
    </>
  );
}

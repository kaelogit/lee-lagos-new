"use client";

import Link from "next/link";
import { motion } from "framer-motion";

type Item = {
  category: string;
  slug: string;
  folderCount: number;
};

export default function GalleryHomeCategories({ categories }: { categories: Item[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {categories.map((item, index) => (
        <motion.div
          key={item.slug}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: Math.min(index * 0.05, 0.3) }}
        >
          <Link
            href={`/gallery/${item.slug}`}
            className="group flex items-end justify-between rounded-sm border border-white/10 bg-gradient-to-br from-white/[0.06] to-transparent px-5 py-8 transition hover:border-white/30"
          >
            <div>
              <p className="font-heading text-2xl font-bold uppercase tracking-tight">
                {item.category}
              </p>
              <p className="mt-2 text-[10px] uppercase tracking-[0.2em] text-white/45">
                {item.folderCount} {item.folderCount === 1 ? "folder" : "folders"}
              </p>
            </div>
            <span className="text-white/35 transition group-hover:text-white/80">→</span>
          </Link>
        </motion.div>
      ))}
    </div>
  );
}

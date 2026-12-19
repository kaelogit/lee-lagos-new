import type { Metadata } from "next";
import { isGalleryUnlocked } from "../../lib/gallery-access";
import GalleryGate from "../../components/GalleryGate";

export const metadata: Metadata = {
  title: "Gallery",
  description: "Private lookbook for Lees Jewellers.",
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

export const dynamic = "force-dynamic";

export default async function GalleryLayout({ children }: { children: React.ReactNode }) {
  const unlocked = await isGalleryUnlocked();
  if (!unlocked) {
    return <GalleryGate />;
  }
  return children;
}

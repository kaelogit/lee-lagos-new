"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Check, Copy, MessageCircle, ChevronLeft, ChevronRight } from "lucide-react";
import type { GalleryStudioPieceDetail } from "../../lib/gallery-catalog";
import { galleryPiecePath } from "../../lib/gallery-shared";
import { trackGalleryEvent } from "../../lib/gallery-track";

function pickIndex(videos: GalleryStudioPieceDetail["videos"], vParam: string | null) {
  if (!vParam) return 0;
  const byId = videos.findIndex((video) => video.id === vParam);
  if (byId >= 0) return byId;
  const asNumber = Number(vParam);
  if (Number.isInteger(asNumber) && asNumber >= 0 && asNumber < videos.length) return asNumber;
  return 0;
}

export default function GalleryPieceStudio({ piece }: { piece: GalleryStudioPieceDetail }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [active, setActive] = useState(() => pickIndex(piece.videos, searchParams.get("v")));
  const [copied, setCopied] = useState(false);
  const [playUrl, setPlayUrl] = useState(piece.videos[active]?.playUrl || "");

  const current = piece.videos[active] || piece.videos[0];

  useEffect(() => {
    setActive(pickIndex(piece.videos, searchParams.get("v")));
  }, [piece.videos, searchParams]);

  useEffect(() => {
    const video = piece.videos[active];
    if (!video) return;
    setPlayUrl(video.playUrl);

    const currentParam = searchParams.get("v");
    if (currentParam === video.id) return;

    const params = new URLSearchParams(searchParams.toString());
    params.set("v", video.id);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, piece.videos]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.load();
    void el.play().catch(() => {
      // Autoplay may be blocked until the visitor taps play.
    });
  }, [playUrl, active]);

  useEffect(() => {
    trackGalleryEvent({ event: "view", pieceId: piece.id });
  }, [piece.id]);

  useEffect(() => {
    if (!current?.id) return;
    trackGalleryEvent({ event: "view", pieceId: piece.id, videoId: current.id });
  }, [piece.id, current?.id]);

  const shareUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}${galleryPiecePath(
      piece.mainCategory,
      piece.subcategory.slug,
      piece.slug,
      current?.id
    )}`;
  }, [piece, current?.id]);

  async function refreshPlayUrl() {
    if (!current) return;
    try {
      const response = await fetch(`/api/gallery/media?id=${encodeURIComponent(current.id)}`);
      const payload = await response.json().catch(() => ({}));
      if (response.ok && payload.playUrl) setPlayUrl(payload.playUrl);
    } catch {
      // leave current url
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      trackGalleryEvent({ event: "share", pieceId: piece.id, videoId: current?.id });
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  function shareWhatsApp() {
    const text = `${piece.name} — Lees Jewellers Gallery\n${shareUrl}`;
    trackGalleryEvent({ event: "share", pieceId: piece.id, videoId: current?.id });
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  function go(delta: number) {
    if (piece.videos.length < 2) return;
    setActive((prev) => (prev + delta + piece.videos.length) % piece.videos.length);
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:gap-12">
      <div>
        <div
          className="relative overflow-hidden rounded-sm bg-black"
          onContextMenu={(event) => event.preventDefault()}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={current?.id || "empty"}
              initial={{ opacity: 0.35 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0.35 }}
              transition={{ duration: 0.25 }}
              className="aspect-[3/4] sm:aspect-[4/5]"
            >
              {playUrl ? (
                <video
                  ref={videoRef}
                  key={playUrl}
                  src={playUrl}
                  poster={current?.posterUrl || undefined}
                  controls
                  playsInline
                  muted={false}
                  controlsList="nodownload noplaybackrate"
                  disablePictureInPicture
                  className="h-full w-full object-contain bg-black"
                  onError={() => {
                    void refreshPlayUrl();
                  }}
                />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-white/50">
                  Video unavailable
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {piece.videos.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous option"
                onClick={() => go(-1)}
                className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/75"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                aria-label="Next option"
                onClick={() => go(1)}
                className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/75"
              >
                <ChevronRight size={18} />
              </button>
            </>
          )}
        </div>

        {piece.videos.length > 1 && (
          <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
            {piece.videos.map((video, index) => (
              <button
                key={video.id}
                type="button"
                onClick={() => setActive(index)}
                className={`shrink-0 rounded-sm border px-3 py-2 text-[10px] font-bold uppercase tracking-[0.14em] ${
                  index === active
                    ? "border-white bg-white text-black"
                    : "border-white/15 text-white/65 hover:border-white/40"
                }`}
              >
                {video.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="lg:pt-2">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <p className="text-[10px] uppercase tracking-[0.28em] text-white/45">
            {piece.mainCategory} · {piece.subcategory.name}
          </p>
          <h1 className="mt-3 font-heading text-3xl font-bold uppercase tracking-tight sm:text-4xl">
            {piece.name}
          </h1>
          {piece.description && (
            <p className="mt-6 whitespace-pre-wrap text-sm leading-relaxed text-white/70">
              {piece.description}
            </p>
          )}

          <div className="mt-8 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={copyLink}
              className="inline-flex h-11 items-center gap-2 rounded-sm bg-white px-4 text-[11px] font-bold uppercase tracking-[0.16em] text-black"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "Copied" : "Copy link"}
            </button>
            <button
              type="button"
              onClick={shareWhatsApp}
              className="inline-flex h-11 items-center gap-2 rounded-sm border border-white/20 px-4 text-[11px] font-bold uppercase tracking-[0.16em] text-white hover:border-white/45"
            >
              <MessageCircle size={14} />
              Share
            </button>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

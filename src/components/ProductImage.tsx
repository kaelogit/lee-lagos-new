"use client";

import { useState } from "react";
import Image from "next/image";

const PLACEHOLDER = "/placeholder.jpg";

type ProductImageProps = {
  src: string | null | undefined;
  alt: string;
  fill?: boolean;
  className?: string;
  sizes?: string;
  priority?: boolean;
  /** Skip site resizing only when you really need the original file. */
  unoptimized?: boolean;
};

/**
 * Product photo that is resized for the phone or desktop that asked for it.
 * If the photo fails, a plain placeholder is shown instead.
 */
export default function ProductImage({
  src,
  alt,
  fill = true,
  className = "",
  sizes = "(max-width: 768px) 50vw, 25vw",
  priority = false,
  unoptimized = false,
}: ProductImageProps) {
  const [error, setError] = useState(false);
  const resolvedSrc = !src || error ? PLACEHOLDER : src;

  return (
    <Image
      src={resolvedSrc}
      alt={alt}
      fill={fill}
      className={className}
      sizes={sizes}
      priority={priority}
      unoptimized={unoptimized || resolvedSrc === PLACEHOLDER}
      onError={() => setError(true)}
    />
  );
}

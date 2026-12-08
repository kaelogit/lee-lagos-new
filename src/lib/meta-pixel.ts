export const META_PIXEL_ID = "1201896445714156";

type Fbq = {
  (...args: unknown[]): void;
  callMethod?: (...args: unknown[]) => void;
  queue?: unknown[];
  loaded?: boolean;
  version?: string;
  push?: (...args: unknown[]) => void;
};

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

// Holds events that fire before the Meta script finishes loading.
const pending: unknown[][] = [];
let flushing = false;

function flushPending() {
  if (flushing) return;
  if (typeof window === "undefined" || typeof window.fbq !== "function") return;
  flushing = true;
  while (pending.length > 0) {
    const args = pending.shift();
    if (args) window.fbq(...args);
  }
  flushing = false;
}

function fbq(...args: unknown[]) {
  if (typeof window === "undefined") return;
  if (typeof window.fbq === "function") {
    flushPending();
    window.fbq(...args);
    return;
  }
  pending.push(args);
  // Keep trying briefly until MetaPixel's script creates window.fbq
  const started = Date.now();
  const timer = window.setInterval(() => {
    if (typeof window.fbq === "function") {
      window.clearInterval(timer);
      flushPending();
    } else if (Date.now() - started > 8000) {
      window.clearInterval(timer);
    }
  }, 100);
}

export function trackPageView() {
  fbq("track", "PageView");
}

const viewedContentIds = new Set<string>();

export function trackViewContent(input: {
  id: string;
  name: string;
  price: number;
  category?: string;
}) {
  // One ViewContent per product per browser tab session (stops React remount doubles)
  if (!input.id || viewedContentIds.has(input.id)) return;
  viewedContentIds.add(input.id);

  fbq("track", "ViewContent", {
    content_ids: [input.id],
    content_name: input.name,
    content_type: "product",
    content_category: input.category,
    value: input.price,
    currency: "NGN",
  });
}

export function trackAddToCart(input: {
  id: string;
  name: string;
  price: number;
  quantity: number;
  category?: string;
}) {
  fbq("track", "AddToCart", {
    content_ids: [input.id],
    content_name: input.name,
    content_type: "product",
    content_category: input.category,
    value: input.price * input.quantity,
    currency: "NGN",
    contents: [{ id: input.id, quantity: input.quantity }],
  });
}

export function trackContact() {
  fbq("track", "Contact");
}

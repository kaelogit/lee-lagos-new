"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export default function GalleryGate() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/gallery/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "That code is not right.");
        setBusy(false);
        return;
      }
      router.refresh();
      // If the page is slow to refresh, unlock the button again so they are not stuck.
      window.setTimeout(() => setBusy(false), 4000);
    } catch {
      setError("Could not check the code. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white flex items-center justify-center px-6">
      <div className="w-full max-w-md text-center">
        <p className="text-[10px] uppercase tracking-[0.35em] text-white/50 mb-4">
          Lees Jewellers
        </p>
        <h1 className="font-heading text-3xl sm:text-4xl font-bold uppercase tracking-tight mb-3">
          Private Gallery
        </h1>
        <p className="text-sm text-white/60 mb-10">Enter your code</p>

        <form onSubmit={onSubmit} className="space-y-4">
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="••••••"
            className="w-full h-14 bg-white/5 border border-white/15 text-center text-2xl tracking-[0.5em] font-mono outline-none focus:border-white/50 rounded-sm"
            aria-label="Gallery access code"
          />
          {error && <p className="text-sm text-red-300">{error}</p>}
          <button
            type="submit"
            disabled={busy || code.length !== 6}
            className="w-full h-12 bg-white text-black text-[11px] font-bold uppercase tracking-[0.2em] rounded-sm disabled:opacity-40"
          >
            {busy ? "Checking…" : "Enter gallery"}
          </button>
        </form>
      </div>
    </div>
  );
}

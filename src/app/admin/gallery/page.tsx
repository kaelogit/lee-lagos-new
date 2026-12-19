"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Pencil, Trash2, ChevronRight, ChevronUp, ChevronDown } from "lucide-react";
import { supabase } from "../../../lib/supabase";
import {
  GALLERY_MAIN_CATEGORIES,
  GalleryPiece,
  GallerySubcategory,
  GalleryVideo,
  slugifyGallery,
} from "../../../lib/gallery-shared";
import { deleteGalleryMediaKeys, uploadGalleryVideoVariant } from "../../../lib/gallery-upload";

type PieceForm = {
  id: string;
  name: string;
  slug: string;
  description: string;
  is_published: boolean;
};

function blankPiece(): PieceForm {
  return { id: "", name: "", slug: "", description: "", is_published: true };
}

function mediaUrl(key: string | null | undefined) {
  if (!key) return "";
  const base = (process.env.NEXT_PUBLIC_IMAGE_BASE_URL || "").replace(/\/$/, "");
  return base ? `${base}/${key}` : "";
}

export default function GalleryAdminPage() {
  const [mainCategory, setMainCategory] = useState<string>(GALLERY_MAIN_CATEGORIES[0]);
  const [subs, setSubs] = useState<GallerySubcategory[]>([]);
  const [pieces, setPieces] = useState<GalleryPiece[]>([]);
  const [videos, setVideos] = useState<GalleryVideo[]>([]);
  const [activeSubId, setActiveSubId] = useState<string>("");
  const [activePieceId, setActivePieceId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadLabel, setUploadLabel] = useState("");
  const [message, setMessage] = useState("");
  const [newSubName, setNewSubName] = useState("");
  const [editingSubId, setEditingSubId] = useState<string>("");
  const [editingSubName, setEditingSubName] = useState("");
  const [pieceForm, setPieceForm] = useState<PieceForm | null>(null);
  const [variantKind, setVariantKind] = useState<"color" | "size" | "both" | "custom">("color");
  const [variantColor, setVariantColor] = useState("");
  const [variantSize, setVariantSize] = useState("");
  const [variantCustom, setVariantCustom] = useState("");
  const [hasAccessCode, setHasAccessCode] = useState(false);
  const [accessUpdatedAt, setAccessUpdatedAt] = useState<string | null>(null);
  const [freshAccessCode, setFreshAccessCode] = useState("");
  const [accessBusy, setAccessBusy] = useState(false);

  async function galleryAdminHeaders() {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Please sign in again.");
    return { Authorization: `Bearer ${token}` };
  }

  async function loadAccessStatus() {
    try {
      const headers = await galleryAdminHeaders();
      const response = await fetch("/api/gallery/access", { headers });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) return;
      setHasAccessCode(Boolean(payload.hasCode));
      setAccessUpdatedAt(payload.updatedAt || null);
    } catch {
      // leave defaults
    }
  }

  async function regenerateAccessCode() {
    const warn = hasAccessCode
      ? "Make a new 6-digit code? The old code will stop working for new visitors."
      : "Create the gallery access code now?";
    if (!window.confirm(warn)) return;

    setAccessBusy(true);
    setMessage("");
    try {
      const headers = await galleryAdminHeaders();
      const response = await fetch("/api/gallery/access", {
        method: "POST",
        headers,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Could not create the code.");
      setFreshAccessCode(payload.code || "");
      setHasAccessCode(true);
      setAccessUpdatedAt(payload.updatedAt || null);
      setMessage("Code created. Copy it now.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not create the code.");
    } finally {
      setAccessBusy(false);
    }
  }

  async function copyAccessCode() {
    if (!freshAccessCode) return;
    try {
      await navigator.clipboard.writeText(freshAccessCode);
      setMessage("Code copied.");
    } catch {
      setMessage("Could not copy. Select the code and copy it yourself.");
    }
  }

  function buildVariantLabel() {
    if (variantKind === "color") return variantColor.trim() || "Color";
    if (variantKind === "size") return variantSize.trim() || "Size";
    if (variantKind === "both") {
      const color = variantColor.trim();
      const size = variantSize.trim();
      if (color && size) return `${color} · ${size}`;
      return color || size || "Option";
    }
    return variantCustom.trim() || "Option";
  }

  function resetVariantFields() {
    setVariantColor("");
    setVariantSize("");
    setVariantCustom("");
  }

  const activeSub = useMemo(
    () => subs.find((sub) => sub.id === activeSubId) || null,
    [subs, activeSubId]
  );
  const activePiece = useMemo(
    () => pieces.find((piece) => piece.id === activePieceId) || null,
    [pieces, activePieceId]
  );

  const loadSubs = useCallback(async (category: string) => {
    const { data, error } = await supabase
      .from("gallery_subcategories")
      .select("*")
      .eq("main_category", category)
      .order("name");
    if (error) throw new Error(error.message);
    return (data || []) as GallerySubcategory[];
  }, []);

  const loadPieces = useCallback(async (subcategoryId: string) => {
    if (!subcategoryId) return [] as GalleryPiece[];
    const { data, error } = await supabase
      .from("gallery_pieces")
      .select("*")
      .eq("subcategory_id", subcategoryId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as GalleryPiece[];
  }, []);

  const loadVideos = useCallback(async (pieceId: string) => {
    if (!pieceId) return [] as GalleryVideo[];
    const { data, error } = await supabase
      .from("gallery_videos")
      .select("*")
      .eq("piece_id", pieceId)
      .order("sort_order", { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []) as GalleryVideo[];
  }, []);

  const refresh = useCallback(
    async (category = mainCategory, keepSubId?: string) => {
      setLoading(true);
      setMessage("");
      try {
        const nextSubs = await loadSubs(category);
        setSubs(nextSubs);
        const preferred =
          (keepSubId && nextSubs.some((sub) => sub.id === keepSubId) && keepSubId) ||
          nextSubs[0]?.id ||
          "";
        setActiveSubId(preferred);
        const nextPieces = preferred ? await loadPieces(preferred) : [];
        setPieces(nextPieces);
        setActivePieceId("");
        setVideos([]);
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Could not load the gallery.");
        setSubs([]);
        setPieces([]);
        setVideos([]);
        setActiveSubId("");
        setActivePieceId("");
      } finally {
        setLoading(false);
      }
    },
    [loadPieces, loadSubs, mainCategory]
  );

  useEffect(() => {
    refresh(mainCategory);
  }, [mainCategory, refresh]);

  useEffect(() => {
    loadAccessStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function selectSub(subId: string) {
    setActiveSubId(subId);
    setPieceForm(null);
    setActivePieceId("");
    setVideos([]);
    setLoading(true);
    setMessage("");
    try {
      setPieces(await loadPieces(subId));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load pieces.");
      setPieces([]);
    } finally {
      setLoading(false);
    }
  }

  async function openPieceVideos(pieceId: string) {
    setActivePieceId(pieceId);
    setMessage("");
    try {
      // Pull fresh view/share numbers when opening a piece.
      const { data: freshPiece } = await supabase
        .from("gallery_pieces")
        .select("*")
        .eq("id", pieceId)
        .maybeSingle();
      if (freshPiece) {
        setPieces((prev) =>
          prev.map((row) => (row.id === pieceId ? (freshPiece as GalleryPiece) : row))
        );
      }
      setVideos(await loadVideos(pieceId));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load videos.");
      setVideos([]);
    }
  }

  async function addSubcategory() {
    const name = newSubName.trim();
    if (!name) {
      setMessage("Type a subcategory name first.");
      return;
    }
    const slug = slugifyGallery(name);
    if (!slug) {
      setMessage("That name cannot be used. Try another.");
      return;
    }

    setSaving(true);
    setMessage("");
    const { data, error } = await supabase
      .from("gallery_subcategories")
      .insert([{ main_category: mainCategory, name, slug }])
      .select("*")
      .single();
    setSaving(false);

    if (error) {
      setMessage(
        error.code === "23505"
          ? "That subcategory already exists under this main line."
          : error.message
      );
      return;
    }

    setNewSubName("");
    await refresh(mainCategory, data.id);
    setMessage("Folder added.");
  }

  async function saveSubcategoryRename() {
    const name = editingSubName.trim();
    if (!editingSubId || !name) return;
    const existing = subs.find((sub) => sub.id === editingSubId);
    const slug = existing?.slug || slugifyGallery(name);
    if (!slug) {
      setMessage("That name cannot be used. Try another.");
      return;
    }

    setSaving(true);
    setMessage("");
    const { error } = await supabase
      .from("gallery_subcategories")
      .update({ name, slug })
      .eq("id", editingSubId);
    setSaving(false);

    if (error) {
      setMessage(
        error.code === "23505"
          ? "That subcategory name is already used here."
          : error.message
      );
      return;
    }

    const keptId = editingSubId;
    setEditingSubId("");
    setEditingSubName("");
    await refresh(mainCategory, keptId === activeSubId ? keptId : activeSubId);
    setMessage("Folder updated.");
  }

  async function keysForPieces(pieceIds: string[]) {
    if (pieceIds.length === 0) return [] as string[];
    const { data, error } = await supabase
      .from("gallery_videos")
      .select("video_key, poster_key")
      .in("piece_id", pieceIds);
    if (error) throw new Error(error.message);
    const keys: string[] = [];
    for (const row of data || []) {
      if (row.video_key) keys.push(row.video_key);
      if (row.poster_key) keys.push(row.poster_key);
    }
    return keys;
  }

  async function deleteSubcategory(sub: GallerySubcategory) {
    const ok = window.confirm(
      `Delete "${sub.name}" and every piece and video under it?\n\nThis cannot be undone.`
    );
    if (!ok) return;

    setSaving(true);
    setMessage("");
    try {
      const { data: pieceRows, error: pieceError } = await supabase
        .from("gallery_pieces")
        .select("id")
        .eq("subcategory_id", sub.id);
      if (pieceError) throw new Error(pieceError.message);

      const keys = await keysForPieces((pieceRows || []).map((row) => row.id));
      await deleteGalleryMediaKeys(keys);

      const { error } = await supabase.from("gallery_subcategories").delete().eq("id", sub.id);
      if (error) throw new Error(error.message);

      setPieceForm(null);
      await refresh(mainCategory);
      setMessage("Folder deleted.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not delete the subcategory.");
    } finally {
      setSaving(false);
    }
  }

  async function savePiece() {
    if (!pieceForm || !activeSubId) return;
    const name = pieceForm.name.trim();
    if (!name) {
      setMessage("Give the piece a name.");
      return;
    }

    const slug = pieceForm.id
      ? pieceForm.slug || slugifyGallery(name)
      : slugifyGallery(name);
    if (!slug) {
      setMessage("That name cannot be used. Try another.");
      return;
    }

    setSaving(true);
    setMessage("");
    const payload = {
      subcategory_id: activeSubId,
      name,
      slug,
      description: pieceForm.description.trim() || null,
      is_published: pieceForm.is_published,
      updated_at: new Date().toISOString(),
    };

    const result = pieceForm.id
      ? await supabase.from("gallery_pieces").update(payload).eq("id", pieceForm.id).select("*").single()
      : await supabase.from("gallery_pieces").insert([payload]).select("*").single();

    setSaving(false);
    if (result.error) {
      setMessage(
        result.error.code === "23505"
          ? "A piece with a similar name already exists in this subcategory."
          : result.error.message
      );
      return;
    }

    const saved = result.data as GalleryPiece;
    setPieceForm(null);
    setPieces(await loadPieces(activeSubId));
    await openPieceVideos(saved.id);
    setMessage(pieceForm.id ? "Piece saved." : "Piece added.");
  }

  async function deletePiece(piece: GalleryPiece) {
    const ok = window.confirm(
      `Delete "${piece.name}" and all of its videos?\n\nThis cannot be undone.`
    );
    if (!ok) return;

    setSaving(true);
    setMessage("");
    try {
      const keys = await keysForPieces([piece.id]);
      await deleteGalleryMediaKeys(keys);
      const { error } = await supabase.from("gallery_pieces").delete().eq("id", piece.id);
      if (error) throw new Error(error.message);

      if (pieceForm?.id === piece.id) setPieceForm(null);
      if (activePieceId === piece.id) {
        setActivePieceId("");
        setVideos([]);
      }
      setPieces(await loadPieces(activeSubId));
      setMessage("Piece deleted.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not delete the piece.");
    } finally {
      setSaving(false);
    }
  }

  function variantFieldsReady() {
    if (variantKind === "color") return Boolean(variantColor.trim());
    if (variantKind === "size") return Boolean(variantSize.trim());
    if (variantKind === "both") return Boolean(variantColor.trim() && variantSize.trim());
    return Boolean(variantCustom.trim());
  }

  async function onPickVideo(file: File | null) {
    if (!file || !activePieceId) return;
    if (!variantFieldsReady()) {
      setMessage(
        variantKind === "both"
          ? "Fill in both color and size before adding the video."
          : variantKind === "custom"
            ? "Type a custom label before adding the video."
            : variantKind === "size"
              ? "Type the size before adding the video."
              : "Type the color before adding the video."
      );
      return;
    }
    setUploading(true);
    setUploadLabel("Starting…");
    setMessage("");
    try {
      await uploadGalleryVideoVariant(
        activePieceId,
        file,
        buildVariantLabel(),
        videos.length,
        setUploadLabel
      );
      setVideos(await loadVideos(activePieceId));
      resetVariantFields();
      setMessage("Video added.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setUploading(false);
      setUploadLabel("");
    }
  }

  async function renameVideo(video: GalleryVideo) {
    const next = window.prompt("Option label", video.label || "");
    if (next === null) return;
    const label = next.trim();
    if (!label) {
      setMessage("Option label cannot be empty.");
      return;
    }
    if (label === video.label) return;

    setSaving(true);
    setMessage("");
    const { error } = await supabase.from("gallery_videos").update({ label }).eq("id", video.id);
    setSaving(false);
    if (error) {
      setMessage(error.message);
      return;
    }
    setVideos(await loadVideos(activePieceId));
    setMessage("Label saved.");
  }

  async function deleteVideo(video: GalleryVideo) {
    const ok = window.confirm(`Delete the "${video.label || "option"}" clip?\n\nThis cannot be undone.`);
    if (!ok) return;

    setSaving(true);
    setMessage("");
    try {
      await deleteGalleryMediaKeys([video.video_key, video.poster_key || ""].filter(Boolean));
      const { error } = await supabase.from("gallery_videos").delete().eq("id", video.id);
      if (error) throw new Error(error.message);
      setVideos(await loadVideos(activePieceId));
      setMessage("Video deleted.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not delete the video.");
    } finally {
      setSaving(false);
    }
  }

  async function moveVideo(video: GalleryVideo, direction: -1 | 1) {
    const index = videos.findIndex((item) => item.id === video.id);
    const next = index + direction;
    if (next < 0 || next >= videos.length) return;

    const reordered = [...videos];
    const [item] = reordered.splice(index, 1);
    reordered.splice(next, 0, item);

    setSaving(true);
    await Promise.all(
      reordered.map((row, order) =>
        supabase.from("gallery_videos").update({ sort_order: order }).eq("id", row.id)
      )
    );
    setVideos(await loadVideos(activePieceId));
    setSaving(false);
  }

  return (
    <div className="animate-in fade-in duration-500">
      <div className="mb-8 border-b border-lee-light-grey pb-4">
        <h1 className="text-xs font-bold uppercase tracking-[0.2em] text-lee-black">
          Gallery
        </h1>
      </div>

      {message && (
        <p className="mb-6 text-xs text-lee-black bg-lee-light-grey/60 border border-lee-light-grey px-4 py-3 rounded-sm">
          {message}
        </p>
      )}

      <section className="mb-8 bg-lee-white border border-lee-light-grey rounded-sm p-5">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div>
            <h2 className="text-[10px] font-bold uppercase tracking-[0.2em] text-lee-black mb-1">
              Access code
            </h2>
            <p className="text-[10px] uppercase tracking-widest text-lee-grey mt-2">
              {hasAccessCode
                ? accessUpdatedAt
                  ? `Set · ${new Date(accessUpdatedAt).toLocaleString()}`
                  : "Set"
                : "No code yet"}
            </p>
          </div>
          <button
            type="button"
            disabled={accessBusy}
            onClick={regenerateAccessCode}
            className="shrink-0 bg-lee-black text-white px-5 h-11 text-[9px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-60"
          >
            {accessBusy ? "Working…" : hasAccessCode ? "Make new code" : "Create code"}
          </button>
        </div>

        {freshAccessCode && (
          <div className="mt-5 border border-lee-black/20 bg-lee-light-grey/50 rounded-sm p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex-1">
              <p className="text-[10px] uppercase tracking-widest text-lee-grey mb-1">
                Shown once
              </p>
              <p className="font-mono text-2xl tracking-[0.35em] text-lee-black">{freshAccessCode}</p>
            </div>
            <button
              type="button"
              onClick={copyAccessCode}
              className="border border-lee-black px-5 h-11 text-[9px] font-bold uppercase tracking-widest rounded-sm"
            >
              Copy code
            </button>
          </div>
        )}
      </section>

      <div className="mb-8 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {GALLERY_MAIN_CATEGORIES.map((category) => (
          <button
            key={category}
            type="button"
            onClick={() => {
              setMainCategory(category);
              setPieceForm(null);
              setEditingSubId("");
              setActivePieceId("");
              setVideos([]);
            }}
            className={`shrink-0 px-4 py-2 text-[10px] font-bold uppercase tracking-widest rounded-sm border transition-colors ${
              mainCategory === category
                ? "bg-lee-black text-white border-lee-black"
                : "bg-lee-white text-lee-grey border-lee-light-grey hover:border-lee-black hover:text-lee-black"
            }`}
          >
            {category}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
        <section className="xl:col-span-4 bg-lee-white border border-lee-light-grey rounded-sm p-5">
          <h2 className="text-[10px] font-bold uppercase tracking-[0.2em] text-lee-black mb-4">
            Subcategories in {mainCategory}
          </h2>

          <div className="flex gap-2 mb-5">
            <input
              type="text"
              value={newSubName}
              onChange={(e) => setNewSubName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addSubcategory();
                }
              }}
              placeholder="e.g. Cartier"
              className="flex-1 bg-transparent border border-lee-light-grey h-10 px-3 text-sm outline-none focus:border-lee-black rounded-sm"
            />
            <button
              type="button"
              disabled={saving}
              onClick={addSubcategory}
              className="shrink-0 bg-lee-black text-white px-3 h-10 text-[9px] font-bold uppercase tracking-widest hover:bg-lee-black/90 disabled:opacity-60 rounded-sm"
            >
              <Plus size={14} />
            </button>
          </div>

          {loading && subs.length === 0 ? (
            <p className="text-[10px] uppercase tracking-widest text-lee-grey animate-pulse">
              Loading...
            </p>
          ) : subs.length === 0 ? (
            <p className="text-xs text-lee-grey">No folders yet.</p>
          ) : (
            <ul className="space-y-2">
              {subs.map((sub) => {
                const selected = sub.id === activeSubId;
                const editing = sub.id === editingSubId;
                return (
                  <li
                    key={sub.id}
                    className={`border rounded-sm p-3 ${
                      selected ? "border-lee-black bg-lee-light-grey/40" : "border-lee-light-grey"
                    }`}
                  >
                    {editing ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editingSubName}
                          onChange={(e) => setEditingSubName(e.target.value)}
                          className="w-full bg-transparent border border-lee-light-grey h-9 px-3 text-sm outline-none focus:border-lee-black rounded-sm"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={saveSubcategoryRename}
                            className="flex-1 bg-lee-black text-white h-9 text-[9px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-60"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSubId("");
                              setEditingSubName("");
                            }}
                            className="flex-1 border border-lee-light-grey h-9 text-[9px] font-bold uppercase tracking-widest rounded-sm"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => selectSub(sub.id)}
                          className="flex-1 text-left min-w-0"
                        >
                          <span className="block text-sm font-bold uppercase tracking-wide text-lee-black truncate">
                            {sub.name}
                          </span>
                          <span className="text-[9px] uppercase tracking-widest text-lee-grey">
                            {sub.slug}
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Rename ${sub.name}`}
                          onClick={() => {
                            setEditingSubId(sub.id);
                            setEditingSubName(sub.name);
                          }}
                          className="p-2 text-lee-grey hover:text-lee-black"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${sub.name}`}
                          onClick={() => deleteSubcategory(sub)}
                          className="p-2 text-lee-grey hover:text-lee-red"
                        >
                          <Trash2 size={14} />
                        </button>
                        {selected && <ChevronRight size={14} className="text-lee-black shrink-0" />}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="xl:col-span-8 space-y-6">
          <div className="bg-lee-white border border-lee-light-grey rounded-sm p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
              <div>
                <h2 className="text-[10px] font-bold uppercase tracking-[0.2em] text-lee-black">
                  Pieces
                </h2>
                <p className="text-[10px] uppercase tracking-widest text-lee-grey mt-1">
                  {activeSub ? `${activeSub.name} · ${pieces.length}` : "Pick a folder"}
                </p>
              </div>
              <button
                type="button"
                disabled={!activeSubId}
                onClick={() => setPieceForm(blankPiece())}
                className="inline-flex items-center justify-center gap-2 bg-lee-black text-white px-5 h-10 text-[9px] font-bold uppercase tracking-widest hover:bg-lee-black/90 disabled:opacity-40 rounded-sm"
              >
                <Plus size={14} /> Add piece
              </button>
            </div>

            {pieceForm && (
              <div className="mb-6 border border-lee-light-grey rounded-sm p-4 space-y-4">
                <h3 className="text-[10px] font-bold uppercase tracking-[0.2em] text-lee-black">
                  {pieceForm.id ? "Edit piece" : "New piece"}
                </h3>
                <div>
                  <label className="block text-[10px] uppercase tracking-widest text-lee-grey mb-2">
                    Name *
                  </label>
                  <input
                    type="text"
                    value={pieceForm.name}
                    onChange={(e) => setPieceForm({ ...pieceForm, name: e.target.value })}
                    className="w-full bg-transparent border border-lee-light-grey h-11 px-3 text-sm outline-none focus:border-lee-black rounded-sm"
                    placeholder="e.g. Santos Medium Blue Dial"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase tracking-widest text-lee-grey mb-2">
                    Description
                  </label>
                  <textarea
                    value={pieceForm.description}
                    onChange={(e) => setPieceForm({ ...pieceForm, description: e.target.value })}
                    rows={4}
                    className="w-full bg-transparent border border-lee-light-grey p-3 text-sm outline-none focus:border-lee-black rounded-sm resize-y"
                    placeholder="Optional"
                  />
                </div>
                <label className="flex items-center gap-3 text-xs text-lee-black">
                  <input
                    type="checkbox"
                    checked={pieceForm.is_published}
                    onChange={(e) => setPieceForm({ ...pieceForm, is_published: e.target.checked })}
                    className="size-4"
                  />
                  Published
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={savePiece}
                    className="bg-lee-black text-white px-5 h-10 text-[9px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-60"
                  >
                    {saving ? "Saving..." : "Save piece"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPieceForm(null)}
                    className="border border-lee-light-grey px-5 h-10 text-[9px] font-bold uppercase tracking-widest rounded-sm"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {!activeSubId ? (
              <p className="text-xs text-lee-grey">Pick a folder.</p>
            ) : loading ? (
              <p className="text-[10px] uppercase tracking-widest text-lee-grey animate-pulse">
                Loading pieces...
              </p>
            ) : pieces.length === 0 ? (
              <p className="text-xs text-lee-grey">No pieces yet.</p>
            ) : (
              <ul className="space-y-3">
                {pieces.map((piece) => (
                  <li
                    key={piece.id}
                    className={`border rounded-sm p-4 flex flex-col sm:flex-row sm:items-center gap-4 ${
                      activePieceId === piece.id ? "border-lee-black" : "border-lee-light-grey"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openPieceVideos(piece.id)}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <h3 className="text-sm font-bold uppercase tracking-wide text-lee-black truncate">
                          {piece.name}
                        </h3>
                        {!piece.is_published && (
                          <span className="text-[8px] uppercase tracking-widest font-bold bg-lee-light-grey text-lee-grey px-2 py-0.5">
                            Hidden
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] uppercase tracking-widest text-lee-black/70 mb-1">
                        {piece.view_count} views · {piece.share_count} shares
                      </p>
                      {piece.description && (
                        <p className="text-xs text-lee-grey line-clamp-2">{piece.description}</p>
                      )}
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setPieceForm({
                            id: piece.id,
                            name: piece.name,
                            slug: piece.slug,
                            description: piece.description || "",
                            is_published: piece.is_published,
                          })
                        }
                        className="inline-flex items-center gap-2 border border-lee-light-grey px-3 h-9 text-[9px] font-bold uppercase tracking-widest rounded-sm hover:border-lee-black"
                      >
                        <Pencil size={12} /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deletePiece(piece)}
                        className="inline-flex items-center gap-2 border border-lee-light-grey px-3 h-9 text-[9px] font-bold uppercase tracking-widest text-lee-red rounded-sm hover:border-lee-red"
                      >
                        <Trash2 size={12} /> Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {activePiece && (
            <div className="bg-lee-white border border-lee-light-grey rounded-sm p-5">
              <h2 className="text-[10px] font-bold uppercase tracking-[0.2em] text-lee-black mb-1">
                Options · {activePiece.name}
              </h2>
              <p className="text-[10px] uppercase tracking-widest text-lee-black mb-5">
                {activePiece.view_count} views · {activePiece.share_count} shares
              </p>

              <div className="mb-3 flex flex-wrap gap-2">
                {(
                  [
                    ["color", "Color only"],
                    ["size", "Size only"],
                    ["both", "Color + size"],
                    ["custom", "Custom"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setVariantKind(value)}
                    className={`px-3 h-9 text-[9px] font-bold uppercase tracking-widest rounded-sm border transition-colors ${
                      variantKind === value
                        ? "bg-lee-black text-white border-lee-black"
                        : "bg-lee-white text-lee-grey border-lee-light-grey hover:border-lee-black hover:text-lee-black"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row gap-3 mb-5">
                {(variantKind === "color" || variantKind === "both") && (
                  <input
                    type="text"
                    value={variantColor}
                    onChange={(e) => setVariantColor(e.target.value)}
                    placeholder="Color e.g. Blue"
                    className="flex-1 bg-transparent border border-lee-light-grey h-11 px-3 text-sm outline-none focus:border-lee-black rounded-sm"
                  />
                )}
                {(variantKind === "size" || variantKind === "both") && (
                  <input
                    type="text"
                    value={variantSize}
                    onChange={(e) => setVariantSize(e.target.value)}
                    placeholder="Size e.g. 42mm"
                    className="flex-1 bg-transparent border border-lee-light-grey h-11 px-3 text-sm outline-none focus:border-lee-black rounded-sm"
                  />
                )}
                {variantKind === "custom" && (
                  <input
                    type="text"
                    value={variantCustom}
                    onChange={(e) => setVariantCustom(e.target.value)}
                    placeholder="Any label e.g. Gold dial / Leather strap"
                    className="flex-1 bg-transparent border border-lee-light-grey h-11 px-3 text-sm outline-none focus:border-lee-black rounded-sm"
                  />
                )}
                <label className="inline-flex items-center justify-center gap-2 bg-lee-black text-white px-5 h-11 text-[9px] font-bold uppercase tracking-widest rounded-sm cursor-pointer hover:bg-lee-black/90 disabled:opacity-60 shrink-0">
                  {uploading ? uploadLabel || "Uploading…" : "Add video"}
                  <input
                    type="file"
                    accept="video/*"
                    className="hidden"
                    disabled={uploading || saving}
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      e.target.value = "";
                      onPickVideo(file);
                    }}
                  />
                </label>
              </div>

              {videos.length === 0 ? (
                <p className="text-xs text-lee-grey">No videos yet.</p>
              ) : (
                <ul className="space-y-4">
                  {videos.map((video, index) => (
                    <li
                      key={video.id}
                      className="border border-lee-light-grey rounded-sm p-3 flex flex-col md:flex-row gap-4"
                    >
                      <div className="relative w-full md:w-40 aspect-[3/4] bg-black overflow-hidden rounded-sm shrink-0">
                        {mediaUrl(video.poster_key) ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={mediaUrl(video.poster_key)}
                            alt={video.label}
                            className="absolute inset-0 w-full h-full object-cover"
                          />
                        ) : null}
                        <video
                          src={mediaUrl(video.video_key)}
                          className="absolute inset-0 w-full h-full object-cover"
                          muted
                          playsInline
                          controls
                          preload="metadata"
                        />
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                        <div>
                          <p className="text-sm font-bold uppercase tracking-wide text-lee-black">
                            {video.label || "Color"}
                          </p>
                          <p className="text-[10px] uppercase tracking-widest text-lee-black/70 mt-1">
                            {video.view_count} views · {video.share_count} shares
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => renameVideo(video)}
                            className="inline-flex items-center gap-1 border border-lee-light-grey px-3 h-9 text-[9px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-40"
                          >
                            <Pencil size={12} /> Label
                          </button>
                          <button
                            type="button"
                            disabled={saving || index === 0}
                            onClick={() => moveVideo(video, -1)}
                            className="inline-flex items-center gap-1 border border-lee-light-grey px-3 h-9 text-[9px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-40"
                          >
                            <ChevronUp size={12} /> Up
                          </button>
                          <button
                            type="button"
                            disabled={saving || index === videos.length - 1}
                            onClick={() => moveVideo(video, 1)}
                            className="inline-flex items-center gap-1 border border-lee-light-grey px-3 h-9 text-[9px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-40"
                          >
                            <ChevronDown size={12} /> Down
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => deleteVideo(video)}
                            className="inline-flex items-center gap-1 border border-lee-light-grey px-3 h-9 text-[9px] font-bold uppercase tracking-widest text-lee-red rounded-sm"
                          >
                            <Trash2 size={12} /> Delete
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

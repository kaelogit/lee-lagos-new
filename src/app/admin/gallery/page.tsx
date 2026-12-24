"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Pencil, Trash2, ChevronUp, ChevronDown, Upload, Link2 } from "lucide-react";
import { supabase } from "../../../lib/supabase";
import {
  GALLERY_MAIN_CATEGORIES,
  GalleryPiece,
  GallerySubcategory,
  GalleryVideo,
  galleryMainCategorySlug,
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
  const [videoCounts, setVideoCounts] = useState<Record<string, number>>({});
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
  const [videoName, setVideoName] = useState("");
  const [pendingVideoFile, setPendingVideoFile] = useState<File | null>(null);
  const [folderToDelete, setFolderToDelete] = useState<GallerySubcategory | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [hasAccessCode, setHasAccessCode] = useState(false);
  const [accessUpdatedAt, setAccessUpdatedAt] = useState<string | null>(null);
  const [accessCode, setAccessCode] = useState("");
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
      setAccessCode(typeof payload.code === "string" ? payload.code : "");
      setAccessUpdatedAt(payload.updatedAt || null);
    } catch {
      // leave defaults
    }
  }

  async function regenerateAccessCode() {
    const warn = hasAccessCode
      ? "Make a new code? The old code will stop working."
      : "Create a gallery code now?";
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
      setAccessCode(payload.code || "");
      setHasAccessCode(true);
      setAccessUpdatedAt(payload.updatedAt || null);
      setMessage("Code saved. It stays visible here.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not create the code.");
    } finally {
      setAccessBusy(false);
    }
  }

  async function copyAccessCode() {
    if (!accessCode) return;
    try {
      await navigator.clipboard.writeText(accessCode);
      setMessage("Code copied.");
    } catch {
      setMessage("Could not copy. Select the code and copy it yourself.");
    }
  }

  async function copyFolderLink(sub: GallerySubcategory) {
    const path = `/gallery/${galleryMainCategorySlug(mainCategory)}/${sub.slug}`;
    const url = `${window.location.origin}${path}`;
    try {
      await navigator.clipboard.writeText(url);
      setMessage(`Link copied for ${sub.name}. Customers still need the code.`);
    } catch {
      setMessage("Could not copy. Copy the link yourself.");
    }
  }

  const activeSub = useMemo(
    () => subs.find((sub) => sub.id === activeSubId) || null,
    [subs, activeSubId]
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

  const loadVideoCounts = useCallback(async (pieceRows: GalleryPiece[]) => {
    if (pieceRows.length === 0) return {} as Record<string, number>;
    const { data, error } = await supabase
      .from("gallery_videos")
      .select("piece_id")
      .in(
        "piece_id",
        pieceRows.map((piece) => piece.id)
      );
    if (error) throw new Error(error.message);
    const counts: Record<string, number> = {};
    for (const row of data || []) {
      counts[row.piece_id] = (counts[row.piece_id] || 0) + 1;
    }
    return counts;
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

  const refreshPieces = useCallback(
    async (subcategoryId: string) => {
      const nextPieces = subcategoryId ? await loadPieces(subcategoryId) : [];
      setPieces(nextPieces);
      setVideoCounts(await loadVideoCounts(nextPieces));
      return nextPieces;
    },
    [loadPieces, loadVideoCounts]
  );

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
        await refreshPieces(preferred);
        setActivePieceId("");
        setVideos([]);
        setPieceForm(null);
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Could not load the gallery.");
        setSubs([]);
        setPieces([]);
        setVideos([]);
        setVideoCounts({});
        setActiveSubId("");
        setActivePieceId("");
      } finally {
        setLoading(false);
      }
    },
    [loadSubs, mainCategory, refreshPieces]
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
    setVideoName("");
    setLoading(true);
    setMessage("");
    try {
      await refreshPieces(subId);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load pieces.");
      setPieces([]);
      setVideoCounts({});
    } finally {
      setLoading(false);
    }
  }

  async function openPieceVideos(pieceId: string) {
    if (activePieceId === pieceId) {
      setActivePieceId("");
      setVideos([]);
      setVideoName("");
      return;
    }
    setActivePieceId(pieceId);
    setPieceForm(null);
    setMessage("");
    try {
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
      const nextVideos = await loadVideos(pieceId);
      setVideos(nextVideos);
      setVideoCounts((prev) => ({ ...prev, [pieceId]: nextVideos.length }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load videos.");
      setVideos([]);
    }
  }

  async function addSubcategory() {
    const name = newSubName.trim();
    if (!name) {
      setMessage("Type a folder name first.");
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
        error.code === "23505" ? "That folder name is already used here." : error.message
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
        error.code === "23505" ? "That folder name is already used here." : error.message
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

  function askDeleteFolder(sub: GallerySubcategory) {
    setFolderToDelete(sub);
    setDeleteConfirmText("");
  }

  async function deleteSubcategory(sub: GallerySubcategory) {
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
      setFolderToDelete(null);
      setDeleteConfirmText("");
      await refresh(mainCategory);
      setMessage("Folder deleted.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not delete the folder.");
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
          ? "A piece with a similar name already exists in this folder."
          : result.error.message
      );
      return;
    }

    const saved = result.data as GalleryPiece;
    const isNew = !pieceForm.id;
    const fileToUpload = isNew ? pendingVideoFile : null;
    setPieceForm(null);
    setPendingVideoFile(null);
    await refreshPieces(activeSubId);
    setActivePieceId(saved.id);

    if (fileToUpload) {
      setUploading(true);
      setUploadLabel("Starting…");
      try {
        await uploadGalleryVideoVariant(
          saved.id,
          fileToUpload,
          videoName.trim() || "Video",
          0,
          setUploadLabel
        );
        const nextVideos = await loadVideos(saved.id);
        setVideos(nextVideos);
        setVideoCounts((prev) => ({ ...prev, [saved.id]: nextVideos.length }));
        setVideoName("");
        setMessage("Piece and video added.");
      } catch (error) {
        setVideos(await loadVideos(saved.id));
        setMessage(
          error instanceof Error
            ? `Piece saved, but the video did not upload. ${error.message}`
            : "Piece saved, but the video did not upload."
        );
      } finally {
        setUploading(false);
        setUploadLabel("");
      }
      return;
    }

    setVideos(await loadVideos(saved.id));
    setMessage(isNew ? "Piece saved. Add the video below." : "Piece saved.");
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
      await refreshPieces(activeSubId);
      setMessage("Piece deleted.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not delete the piece.");
    } finally {
      setSaving(false);
    }
  }

  async function onPickVideo(file: File | null) {
    if (!file || !activePieceId) return;
    const isFirst = videos.length === 0;
    const name = videoName.trim() || (isFirst ? "Video" : "");
    if (!name) {
      setMessage("Say what is different about this video, like Blue or 42mm.");
      return;
    }
    setUploading(true);
    setUploadLabel("Starting…");
    setMessage("");
    try {
      await uploadGalleryVideoVariant(
        activePieceId,
        file,
        name,
        videos.length,
        setUploadLabel
      );
      const nextVideos = await loadVideos(activePieceId);
      setVideos(nextVideos);
      setVideoCounts((prev) => ({ ...prev, [activePieceId]: nextVideos.length }));
      setVideoName("");
      setMessage("Video added.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setUploading(false);
      setUploadLabel("");
    }
  }

  async function renameVideo(video: GalleryVideo) {
    const next = window.prompt("Name", video.label || "");
    if (next === null) return;
    const label = next.trim();
    if (!label) {
      setMessage("Give it a name.");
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
    setMessage("Name saved.");
  }

  async function deleteVideo(video: GalleryVideo) {
    const ok = window.confirm(`Delete the "${video.label || "video"}" video?\n\nThis cannot be undone.`);
    if (!ok) return;

    setSaving(true);
    setMessage("");
    try {
      await deleteGalleryMediaKeys([video.video_key, video.poster_key || ""].filter(Boolean));
      const { error } = await supabase.from("gallery_videos").delete().eq("id", video.id);
      if (error) throw new Error(error.message);
      const nextVideos = await loadVideos(activePieceId);
      setVideos(nextVideos);
      setVideoCounts((prev) => ({ ...prev, [activePieceId]: nextVideos.length }));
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
    <div className="animate-in fade-in duration-500 max-w-5xl">
      <div className="mb-6">
        <h1 className="text-2xl font-heading font-bold uppercase tracking-tight text-lee-black">
          Gallery
        </h1>
        <p className="mt-2 text-sm text-lee-grey">
          Pick a line, pick a folder, then add the piece and its video together.
        </p>
      </div>

      {message && (
        <p className="mb-6 text-sm text-lee-black bg-white border border-lee-light-grey px-4 py-3 rounded-sm">
          {message}
        </p>
      )}

      <section className="mb-6 bg-white border border-lee-light-grey rounded-sm p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-lee-black">Share code</h2>
            <p className="text-sm text-lee-grey mt-1">
              {hasAccessCode
                ? accessUpdatedAt
                  ? `Code is ready · last changed ${new Date(accessUpdatedAt).toLocaleString()}`
                  : "Code is ready"
                : "Create a code before you share the gallery link"}
            </p>
          </div>
          <button
            type="button"
            disabled={accessBusy}
            onClick={regenerateAccessCode}
            className="shrink-0 bg-lee-black text-white px-5 h-11 text-[10px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-60"
          >
            {accessBusy ? "Working…" : hasAccessCode ? "Make new code" : "Create code"}
          </button>
        </div>

        {accessCode ? (
          <div className="mt-4 border border-lee-black/20 bg-lee-light-grey/50 rounded-sm p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex-1">
              <p className="text-xs text-lee-grey mb-1">This is the code you share.</p>
              <p className="font-mono text-2xl tracking-[0.35em] text-lee-black">{accessCode}</p>
            </div>
            <button
              type="button"
              onClick={copyAccessCode}
              className="border border-lee-black px-5 h-11 text-[10px] font-bold uppercase tracking-widest rounded-sm"
            >
              Copy code
            </button>
          </div>
        ) : hasAccessCode ? (
          <p className="mt-4 text-sm text-lee-grey">
            Make a new code once so it can stay visible here.
          </p>
        ) : null}
      </section>

      <section className="mb-6 bg-white border border-lee-light-grey rounded-sm p-5">
        <h2 className="text-sm font-bold text-lee-black mb-3">1. Pick a line</h2>
        <div className="flex gap-2 overflow-x-auto pb-1">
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
                setVideoName("");
              }}
              className={`shrink-0 px-4 py-2 text-sm font-bold rounded-sm border transition-colors ${
                mainCategory === category
                  ? "bg-lee-black text-white border-lee-black"
                  : "bg-white text-lee-grey border-lee-light-grey hover:border-lee-black hover:text-lee-black"
              }`}
            >
              {category}
            </button>
          ))}
        </div>
      </section>

      <section className="mb-6 bg-white border border-lee-light-grey rounded-sm p-5">
        <h2 className="text-sm font-bold text-lee-black mb-1">2. Pick a folder in {mainCategory}</h2>
        <p className="text-sm text-lee-grey mb-4">
          Tap a folder you already made, like Cartier. Only add a new folder if it is not in the list.
        </p>

        {loading && subs.length === 0 ? (
          <p className="text-sm text-lee-grey mb-4">Loading...</p>
        ) : subs.length === 0 ? (
          <p className="text-sm text-lee-grey mb-4">No folders yet. Add the first one below.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {subs.map((sub) => {
              const selected = sub.id === activeSubId;
              const editing = sub.id === editingSubId;
              if (editing) {
                return (
                  <div key={sub.id} className="w-full border border-lee-black rounded-sm p-3 space-y-2">
                    <input
                      type="text"
                      value={editingSubName}
                      onChange={(e) => setEditingSubName(e.target.value)}
                      className="w-full bg-transparent border border-lee-light-grey h-10 px-3 text-sm outline-none focus:border-lee-black rounded-sm"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={saveSubcategoryRename}
                        className="bg-lee-black text-white px-4 h-9 text-[10px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-60"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSubId("");
                          setEditingSubName("");
                        }}
                        className="border border-lee-light-grey px-4 h-9 text-[10px] font-bold uppercase tracking-widest rounded-sm"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                );
              }
              return (
                <div
                  key={sub.id}
                  className={`inline-flex items-center gap-1 rounded-sm border ${
                    selected ? "border-lee-black bg-lee-black text-white" : "border-lee-light-grey bg-white"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectSub(sub.id)}
                    className="px-4 h-10 text-sm font-bold"
                  >
                    {sub.name}
                  </button>
                  <button
                    type="button"
                    aria-label={`Copy link for ${sub.name}`}
                    title={`Copy link for ${sub.name}`}
                    onClick={() => copyFolderLink(sub)}
                    className={`p-2 ${selected ? "text-white/70 hover:text-white" : "text-lee-grey hover:text-lee-black"}`}
                  >
                    <Link2 size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Rename ${sub.name}`}
                    onClick={() => {
                      setEditingSubId(sub.id);
                      setEditingSubName(sub.name);
                    }}
                    className={`p-2 ${selected ? "text-white/70 hover:text-white" : "text-lee-grey hover:text-lee-black"}`}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${sub.name}`}
                    onClick={() => askDeleteFolder(sub)}
                    className={`p-2 pr-3 ${selected ? "text-white/70 hover:text-white" : "text-lee-grey hover:text-lee-red"}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-5 pt-4 border-t border-lee-light-grey">
          <p className="text-sm font-bold text-lee-black mb-2">Need a new folder?</p>
          <div className="flex flex-col sm:flex-row gap-2">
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
              placeholder="New folder name, e.g. Cartier"
              className="flex-1 bg-transparent border border-lee-light-grey h-11 px-3 text-sm outline-none focus:border-lee-black rounded-sm"
            />
            <button
              type="button"
              disabled={saving}
              onClick={addSubcategory}
              className="inline-flex items-center justify-center gap-2 border border-lee-black text-lee-black px-5 h-11 text-[10px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-60"
            >
              <Plus size={14} /> Add new folder
            </button>
          </div>
        </div>
      </section>

      <section className="bg-white border border-lee-light-grey rounded-sm p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <div>
            <h2 className="text-sm font-bold text-lee-black">
              3. Piece and video{activeSub ? ` in ${activeSub.name}` : ""}
            </h2>
            <p className="text-sm text-lee-grey mt-1">
              The piece name is the item. The video is the clip of that item.
            </p>
          </div>
          <button
            type="button"
            disabled={!activeSubId}
            onClick={() => {
              setPieceForm(blankPiece());
              setActivePieceId("");
              setVideos([]);
              setPendingVideoFile(null);
              setVideoName("");
            }}
            className="inline-flex items-center justify-center gap-2 bg-lee-black text-white px-5 h-11 text-[10px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-40"
          >
            <Plus size={14} /> Add a piece
          </button>
        </div>

        {pieceForm && (
          <div className="mb-5 border border-lee-black rounded-sm p-4 space-y-4">
            <h3 className="text-sm font-bold text-lee-black">
              {pieceForm.id ? "Edit piece" : "New piece and video"}
            </h3>
            <div>
              <label className="block text-sm text-lee-grey mb-2">Piece name</label>
              <input
                type="text"
                value={pieceForm.name}
                onChange={(e) => setPieceForm({ ...pieceForm, name: e.target.value })}
                className="w-full bg-transparent border border-lee-light-grey h-11 px-3 text-sm outline-none focus:border-lee-black rounded-sm"
                placeholder="The item, e.g. Santos Medium"
              />
            </div>
            <div>
              <label className="block text-sm text-lee-grey mb-2">Notes (optional)</label>
              <textarea
                value={pieceForm.description}
                onChange={(e) => setPieceForm({ ...pieceForm, description: e.target.value })}
                rows={3}
                className="w-full bg-transparent border border-lee-light-grey p-3 text-sm outline-none focus:border-lee-black rounded-sm resize-y"
                placeholder="Optional"
              />
            </div>
            <label className="flex items-center gap-3 text-sm text-lee-black">
              <input
                type="checkbox"
                checked={pieceForm.is_published}
                onChange={(e) => setPieceForm({ ...pieceForm, is_published: e.target.checked })}
                className="size-4"
              />
              Show this piece in the gallery
            </label>
            {!pieceForm.id && (
              <div className="border border-lee-light-grey rounded-sm p-4 space-y-3 bg-lee-light-grey/30">
                <p className="text-sm font-bold text-lee-black">Video of this piece</p>
                <p className="text-sm text-lee-grey">
                  Choose the clip now. You can add more videos later if this piece has other colors or sizes.
                </p>
                <label
                  className={`inline-flex items-center justify-center gap-2 bg-lee-black text-white px-5 h-11 text-[10px] font-bold uppercase tracking-widest rounded-sm cursor-pointer ${
                    saving || uploading ? "opacity-60 pointer-events-none" : ""
                  }`}
                >
                  <Upload size={14} />
                  {pendingVideoFile ? pendingVideoFile.name : "Choose video"}
                  <input
                    type="file"
                    accept="video/*"
                    className="hidden"
                    disabled={saving || uploading}
                    onChange={(e) => {
                      setPendingVideoFile(e.target.files?.[0] || null);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={saving || uploading}
                onClick={savePiece}
                className="bg-lee-black text-white px-5 h-11 text-[10px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-60"
              >
                {saving || uploading
                  ? uploadLabel || "Saving..."
                  : pieceForm.id
                    ? "Save piece"
                    : pendingVideoFile
                      ? "Save piece and video"
                      : "Save piece"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPieceForm(null);
                  setPendingVideoFile(null);
                }}
                className="border border-lee-light-grey px-5 h-11 text-[10px] font-bold uppercase tracking-widest rounded-sm"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {!activeSubId ? (
          <p className="text-sm text-lee-grey">Pick a folder above, then you can add pieces.</p>
        ) : loading ? (
          <p className="text-sm text-lee-grey">Loading pieces...</p>
        ) : pieces.length === 0 ? (
          <p className="text-sm text-lee-grey">No pieces yet. Tap Add a piece, then choose the video on the same form.</p>
        ) : (
          <ul className="space-y-3">
            {pieces.map((piece) => {
              const open = activePieceId === piece.id;
              const count = videoCounts[piece.id] || 0;
              return (
                <li
                  key={piece.id}
                  className={`border rounded-sm ${open ? "border-lee-black" : "border-lee-light-grey"}`}
                >
                  <div className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                    <button
                      type="button"
                      onClick={() => openPieceVideos(piece.id)}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-lee-black truncate">{piece.name}</h3>
                        {!piece.is_published && (
                          <span className="text-[10px] uppercase tracking-widest font-bold bg-lee-light-grey text-lee-grey px-2 py-0.5">
                            Hidden
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-lee-grey mt-1">
                        {count === 0 ? "No video yet — tap to upload" : `${count} video${count === 1 ? "" : "s"}`}
                        {" · "}
                        {piece.view_count} views · {piece.share_count} shares
                      </p>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openPieceVideos(piece.id)}
                        className="inline-flex items-center gap-2 bg-lee-black text-white px-3 h-10 text-[10px] font-bold uppercase tracking-widest rounded-sm"
                      >
                        <Upload size={12} /> {open ? "Close" : count === 0 ? "Upload video" : "Videos"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPieceForm({
                            id: piece.id,
                            name: piece.name,
                            slug: piece.slug,
                            description: piece.description || "",
                            is_published: piece.is_published,
                          });
                          setActivePieceId("");
                        }}
                        className="inline-flex items-center gap-2 border border-lee-light-grey px-3 h-10 text-[10px] font-bold uppercase tracking-widest rounded-sm hover:border-lee-black"
                      >
                        <Pencil size={12} /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deletePiece(piece)}
                        className="inline-flex items-center gap-2 border border-lee-light-grey px-3 h-10 text-[10px] font-bold uppercase tracking-widest text-lee-red rounded-sm hover:border-lee-red"
                      >
                        <Trash2 size={12} /> Delete
                      </button>
                    </div>
                  </div>

                  {open && (
                    <div className="border-t border-lee-light-grey p-4 bg-lee-light-grey/30">
                      <h4 className="text-sm font-bold text-lee-black mb-1">
                        {videos.length === 0 ? "Video of this piece" : "Add another video"}
                      </h4>
                      <p className="text-sm text-lee-grey mb-4">
                        {videos.length === 0
                          ? "This is the clip people will watch for this piece."
                          : "Only needed if this same piece has another color or size. Say what is different, like Blue or 42mm."}
                      </p>

                      <div className="flex flex-col sm:flex-row gap-2 mb-5">
                        {videos.length > 0 && (
                          <input
                            type="text"
                            value={videoName}
                            onChange={(e) => setVideoName(e.target.value)}
                            placeholder="What is different? e.g. Blue or 42mm"
                            className="flex-1 bg-white border border-lee-light-grey h-11 px-3 text-sm outline-none focus:border-lee-black rounded-sm"
                          />
                        )}
                        <label
                          className={`inline-flex items-center justify-center gap-2 bg-lee-black text-white px-5 h-11 text-[10px] font-bold uppercase tracking-widest rounded-sm cursor-pointer hover:bg-lee-black/90 shrink-0 ${
                            uploading || saving ? "opacity-60 pointer-events-none" : ""
                          }`}
                        >
                          <Upload size={14} />
                          {uploading ? uploadLabel || "Uploading…" : "Choose video"}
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
                        <p className="text-sm text-lee-grey">No videos yet for this piece.</p>
                      ) : (
                        <ul className="space-y-3">
                          {videos.map((video, index) => (
                            <li
                              key={video.id}
                              className="bg-white border border-lee-light-grey rounded-sm p-3 flex flex-col md:flex-row gap-4"
                            >
                              <div className="relative w-full md:w-36 aspect-[3/4] bg-black overflow-hidden rounded-sm shrink-0">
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
                                  playsInline
                                  controls
                                  preload="metadata"
                                />
                              </div>
                              <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                                <div>
                                  <p className="text-sm font-bold text-lee-black">
                                    {video.label && video.label !== "Video" ? video.label : "Main video"}
                                  </p>
                                  <p className="text-sm text-lee-grey mt-1">
                                    {video.view_count} views · {video.share_count} shares
                                  </p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => renameVideo(video)}
                                    className="inline-flex items-center gap-1 border border-lee-light-grey px-3 h-9 text-[10px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-40"
                                  >
                                    <Pencil size={12} /> Rename
                                  </button>
                                  <button
                                    type="button"
                                    disabled={saving || index === 0}
                                    onClick={() => moveVideo(video, -1)}
                                    className="inline-flex items-center gap-1 border border-lee-light-grey px-3 h-9 text-[10px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-40"
                                  >
                                    <ChevronUp size={12} /> Up
                                  </button>
                                  <button
                                    type="button"
                                    disabled={saving || index === videos.length - 1}
                                    onClick={() => moveVideo(video, 1)}
                                    className="inline-flex items-center gap-1 border border-lee-light-grey px-3 h-9 text-[10px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-40"
                                  >
                                    <ChevronDown size={12} /> Down
                                  </button>
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => deleteVideo(video)}
                                    className="inline-flex items-center gap-1 border border-lee-light-grey px-3 h-9 text-[10px] font-bold uppercase tracking-widest text-lee-red rounded-sm"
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
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {folderToDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-4"
          onClick={() => {
            if (saving) return;
            setFolderToDelete(null);
            setDeleteConfirmText("");
          }}
        >
          <div
            className="w-full max-w-md bg-white rounded-sm p-5 border border-lee-light-grey"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-base font-bold text-lee-black">Delete this folder?</h2>
            <p className="mt-3 text-sm text-lee-grey leading-relaxed">
              You are about to delete <span className="text-lee-black font-bold">{folderToDelete.name}</span>.
              Every piece and video inside it will be removed. This cannot be undone.
            </p>
            <p className="mt-3 text-sm text-lee-black">
              Type <span className="font-bold">{folderToDelete.name}</span> to confirm.
            </p>
            <input
              type="text"
              autoFocus
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                if (saving || deleteConfirmText.trim() !== folderToDelete.name.trim()) return;
                void deleteSubcategory(folderToDelete);
              }}
              className="mt-2 w-full border border-lee-light-grey h-11 px-3 text-sm outline-none focus:border-lee-black rounded-sm"
              placeholder={folderToDelete.name}
            />
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setFolderToDelete(null);
                  setDeleteConfirmText("");
                }}
                className="flex-1 border border-lee-light-grey h-11 text-[10px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || deleteConfirmText.trim() !== folderToDelete.name.trim()}
                onClick={() => deleteSubcategory(folderToDelete)}
                className="flex-1 bg-lee-red text-white h-11 text-[10px] font-bold uppercase tracking-widest rounded-sm disabled:opacity-40"
              >
                {saving ? "Deleting…" : "Delete folder"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

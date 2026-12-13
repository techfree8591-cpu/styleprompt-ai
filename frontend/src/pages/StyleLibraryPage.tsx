import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Clock,
  Copy,
  FolderPlus,
  Grid3X3,
  Heart,
  LayoutList,
  Library,
  Pencil,
  Search,
  Sparkles,
  Trash2,
  Check,
  Folder,
} from "lucide-react";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { PageSkeleton } from "../components/ui/Skeleton";
import { GuestBanner } from "../components/GuestBanner";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useI18n } from "../i18n/I18nContext";
import {
  addToCollection,
  createCollection,
  deleteAnalysis,
  deleteCollection,
  duplicateAnalysis,
  fetchCollections,
  fetchHistory,
  renameAnalysis,
  setFavorite,
} from "../lib/api";
import { trackEvent } from "../lib/analytics";
import { cn, formatDate } from "../lib/utils";
import type { Collection, HistoryItem } from "../types";

type View = "grid" | "list";

export function StyleLibraryPage({ favoritesOnly = false }: { favoritesOnly?: boolean }) {
  const { session } = useAuth();
  const { toast } = useToast();
  const { t } = useI18n();
  const navigate = useNavigate();

  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [view, setView] = useState<View>("grid");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [favFilter, setFavFilter] = useState(favoritesOnly);
  const [error, setError] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [showNewCollection, setShowNewCollection] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState("");
  const [collectionFor, setCollectionFor] = useState<HistoryItem | null>(null);

  useEffect(() => {
    document.title = "Style Library — StylePrompt AI";
  }, []);

  const load = useCallback(async () => {
    if (!session) return;
    setError(null);
    try {
      const [h, c] = await Promise.all([fetchHistory(session.access_token), fetchCollections(session.access_token)]);
      setItems(h);
      setCollections(c);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your library.");
      setItems([]);
    }
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    (items ?? []).forEach((i) => set.add(i.style_category || "Other"));
    return ["all", ...Array.from(set)].sort();
  }, [items]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (items ?? []).filter((i) => {
      if (favFilter && !i.favorite) return false;
      if (category !== "all" && i.style_category !== category) return false;
      if (q && !`${i.style_name} ${i.style_summary}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, query, category, favFilter]);

  const selecting = selection.size > 0;

  const patchItem = useCallback((id: string, patch: Partial<HistoryItem>) => {
    setItems((prev) => prev?.map((i) => (i.id === id ? { ...i, ...patch } : i)) ?? prev);
  }, []);

  const toggleSelect = useCallback((id: string) => {
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const onToggleFavorite = useCallback(
    async (item: HistoryItem) => {
      if (!session) return;
      const next = !item.favorite;
      patchItem(item.id, { favorite: next });
      try {
        await setFavorite(session.access_token, item.id, next);
        // Anonymous usage event — action only, no style data.
        trackEvent("favorite", { action: next ? "add" : "remove" });
        toast(next ? t("library.savedToFavorites") : t("library.removedFromFavorites"));
      } catch (err) {
        patchItem(item.id, { favorite: !next });
        toast(err instanceof Error ? err.message : "Could not update favorite.", "error");
      }
    },
    [session, patchItem, toast],
  );

  const onDuplicate = useCallback(
    async (item: HistoryItem) => {
      if (!session) return;
      try {
        await duplicateAnalysis(session.access_token, item.id);
        toast(t("library.styleDuplicated"));
        void load();
      } catch (err) {
        toast(err instanceof Error ? err.message : "Could not duplicate.", "error");
      }
    },
    [session, load, toast],
  );

  const onDelete = useCallback(
    async (item: HistoryItem) => {
      if (!session) return;
      if (!window.confirm(`${t("library.deleteConfirm")}\n“${item.style_name}”`)) return;
      setItems((prev) => prev?.filter((i) => i.id !== item.id) ?? prev);
      try {
        await deleteAnalysis(session.access_token, item.id);
        toast(t("library.styleDeleted"));
      } catch (err) {
        toast(err instanceof Error ? err.message : "Could not delete.", "error");
        void load();
      }
    },
    [session, load, toast],
  );

  const onBulkDelete = useCallback(async () => {
    if (!session || selection.size === 0) return;
    if (!window.confirm(`${t("library.bulkDeleteConfirm")} (${selection.size})`)) return;
    try {
      await Promise.all([...selection].map((id) => deleteAnalysis(session.access_token, id)));
      toast(t("library.stylesDeleted"));
      setSelection(new Set());
      void load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not delete selection.", "error");
    }
  }, [session, selection, load, toast]);

  const onCreateCollection = useCallback(async () => {
    if (!session || !newCollectionName.trim()) return;
    try {
      await createCollection(session.access_token, newCollectionName.trim());
      setNewCollectionName("");
      setShowNewCollection(false);
      toast(t("library.collectionCreated"));
      void load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not create collection.", "error");
    }
  }, [session, newCollectionName, load, toast]);

  const onAddToCollection = useCallback(
    async (collectionId: string) => {
      if (!session || !collectionFor) return;
      try {
        await addToCollection(session.access_token, collectionId, collectionFor.id);
        toast(t("library.addedToCollection"));
        setCollectionFor(null);
        void load();
      } catch (err) {
        toast(err instanceof Error ? err.message : "Could not add to collection.", "error");
      }
    },
    [session, collectionFor, collections, load, toast],
  );

  const onDeleteCollection = useCallback(
    async (collection: Collection) => {
      if (!session) return;
      if (!window.confirm(`${t("library.deleteCollection")} “${collection.name}”?`)) return;
      try {
        await deleteCollection(session.access_token, collection.id);
        toast(t("library.collectionDeleted"));
        void load();
      } catch (err) {
        toast(err instanceof Error ? err.message : "Could not delete collection.", "error");
      }
    },
    [session, load, toast],
  );

  const startRename = useCallback((item: HistoryItem) => {
    setDraftName(item.style_name);
    setRenamingId(item.id);
  }, []);

  const submitRename = useCallback(
    async (item: HistoryItem) => {
      if (!session || !draftName.trim()) return;
      try {
        await renameAnalysis(session.access_token, item.id, draftName.trim());
        patchItem(item.id, { style_name: draftName.trim() });
        setRenamingId(null);
        toast(t("library.styleRenamed"));
      } catch (err) {
        toast(err instanceof Error ? err.message : "Could not rename.", "error");
      }
    },
    [session, draftName, patchItem, toast],
  );

  if (items === null) return <PageSkeleton cards={6} />;

  return (
    <div className="animate-fade-up mx-auto max-w-6xl">
      <GuestBanner />
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">{t("library.title")}</h1>
          <p className="mt-1 text-sm text-zinc-400">{t("library.subtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          {selecting && (
            <>
              <Button variant="danger" size="sm" onClick={() => void onBulkDelete()}>
                <Trash2 className="size-4" /> {t("library.delete")} {selection.size}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setSelection(new Set())}>
                {t("library.cancel")}
              </Button>
            </>
          )}
          <Button variant="secondary" size="sm" onClick={() => setShowNewCollection((v) => !v)}>
            <FolderPlus className="size-4" /> {t("library.newCollection")}
          </Button>
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
            {(
              [
                { v: "grid", icon: Grid3X3, label: t("library.grid") },
                { v: "list", icon: LayoutList, label: t("library.list") },
              ] as const
            ).map(({ v, icon: Icon, label }) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                aria-label={label}
                className={cn(
                  "grid size-9 place-items-center rounded-lg transition-all",
                  view === v
                    ? "bg-gradient-to-r from-brand-600 to-accent-500 text-white shadow"
                    : "text-zinc-400 hover:text-zinc-100",
                )}
              >
                <Icon className="size-4" />
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Search + filters */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("library.searchStyles")}
            aria-label={t("library.searchStyles")}
            className="w-full rounded-2xl border border-white/10 bg-white/5 py-2.5 pl-10 pr-4 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-brand-400/60"
          />
        </div>
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all",
                category === c
                  ? "border-brand-400/50 bg-brand-500/15 text-brand-200"
                  : "border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-100",
              )}
            >
              {c === "all" ? t("library.all") : c}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setFavFilter((f) => !f)}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all",
              favFilter
                ? "border-accent-400/50 bg-accent-500/15 text-accent-300"
                : "border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-100",
            )}
          >
            <Heart className={cn("size-3.5", favFilter && "fill-current")} /> {t("library.favorites")}
          </button>
        </div>
      </div>

      {/* New collection input */}
      {showNewCollection && (
        <Card className="mb-5 flex items-center gap-2 p-3">
          <Folder className="size-4 shrink-0 text-brand-300" />
          <input
            autoFocus
            value={newCollectionName}
            onChange={(e) => setNewCollectionName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void onCreateCollection();
              if (e.key === "Escape") setShowNewCollection(false);
            }}
            placeholder={t("library.collectionName")}
            aria-label={t("library.collectionName")}
            className="flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-brand-400/60"
          />
          <Button size="sm" onClick={() => void onCreateCollection()}>
            {t("library.create")}
          </Button>
        </Card>
      )}

      {/* Collections row */}
      {collections.length > 0 && (
        <div className="mb-6">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">{t("library.collections")}</h2>
          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            {collections.map((collection) => (
              <div
                key={collection.id}
                className="flex shrink-0 items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2.5"
              >
                <Folder className="size-4 text-brand-300" />
                <span className="text-sm font-medium text-zinc-100">{collection.name}</span>
                <Badge className="border-white/10 bg-white/5 text-zinc-400">{collection.style_count}</Badge>
                <button
                  type="button"
                  aria-label={`${t("library.deleteCollection")} ${collection.name}`}
                  onClick={() => void onDeleteCollection(collection)}
                  className="ml-1 grid size-6 place-items-center rounded-lg text-zinc-500 transition hover:bg-rose-500/15 hover:text-rose-300"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && <Card className="mb-4 border-rose-400/30 p-4 text-sm text-rose-200">{error}</Card>}

      {visible.length === 0 ? (
        <EmptyState
          icon={<Library className="size-6 text-brand-300" />}
          title={query || favFilter ? t("library.noMatchingStyles") : t("library.libraryEmpty")}
          description={
            query || favFilter
              ? t("library.tryDifferentFilters")
              : t("library.analyzeImageSaved")
          }
          action={
            !query && !favFilter ? (
              <Button size="sm" onClick={() => navigate("/analyze")}>
                <Sparkles className="size-4" /> {t("library.analyzeImage")}
              </Button>
            ) : undefined
          }
        />
      ) : view === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((item) => (
            <div
              key={item.id}
              className={cn(
                "group relative overflow-hidden rounded-3xl border bg-white/[0.04] transition-all duration-200",
                selection.has(item.id)
                  ? "border-brand-400/60 ring-2 ring-brand-400/40"
                  : "border-white/10 hover:border-brand-400/40 hover:bg-white/[0.07]",
              )}
            >
              <button
                type="button"
                onClick={() => (selecting ? toggleSelect(item.id) : navigate(`/results/${item.id}`))}
                className="block w-full text-left"
              >
                {item.image_url ? (
                  <img src={item.image_url} alt="" className="h-40 w-full object-cover" loading="lazy" />
                ) : (
                  <div className="grid h-40 w-full place-items-center bg-gradient-to-br from-brand-600/30 to-accent-500/30">
                    <Sparkles className="size-8 text-brand-300" />
                  </div>
                )}
              </button>
              <button
                type="button"
                aria-label={selection.has(item.id) ? t("library.deselect") : t("library.select")}
                onClick={() => toggleSelect(item.id)}
                className={cn(
                  "absolute right-3 top-3 grid size-7 place-items-center rounded-xl backdrop-blur transition-all",
                  selection.has(item.id)
                    ? "bg-gradient-to-br from-brand-600 to-accent-500 text-white"
                    : "bg-black/40 text-zinc-300 opacity-0 hover:text-white group-hover:opacity-100",
                )}
              >
                {selection.has(item.id) ? <Check className="size-4" /> : <Check className="size-4" />}
              </button>
              <div className="p-4">
                {renamingId === item.id ? (
                  <input
                    autoFocus
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void submitRename(item);
                      if (e.key === "Escape") setRenamingId(null);
                    }}
                    aria-label="Rename style"
                    className="w-full rounded-lg border border-brand-400/40 bg-black/30 px-2 py-1 text-sm font-semibold text-white outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate(`/results/${item.id}`)}
                    className="block w-full truncate text-left font-semibold text-zinc-100 hover:text-brand-200"
                  >
                    {item.style_name}
                  </button>
                )}
                <div className="mt-1 flex items-center gap-2">
                  <Badge>{item.style_category || "Other"}</Badge>
                  <span className="flex items-center gap-1 text-[11px] text-zinc-500">
                    <Clock className="size-3" /> {formatDate(item.created_at)}
                  </span>
                </div>
                <div className="mt-3 flex items-center gap-1 border-t border-white/5 pt-3">
                  <button
                    type="button"
                    aria-label={item.favorite ? t("history.removeFromFavorites") : t("history.addToFavorites")}
                    onClick={() => void onToggleFavorite(item)}
                    className={cn(
                      "grid size-8 place-items-center rounded-lg transition-all active:scale-90",
                      item.favorite ? "text-accent-400" : "text-zinc-500 hover:bg-white/10 hover:text-zinc-200",
                    )}
                  >
                    <Heart className={cn("size-4", item.favorite && "fill-current")} />
                  </button>
                  <button
                    type="button"
                    aria-label={t("library.renameStyle")}
                    onClick={() => startRename(item)}
                    className="grid size-8 place-items-center rounded-lg text-zinc-500 transition hover:bg-white/10 hover:text-zinc-200"
                  >
                    <Pencil className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={t("library.duplicate")}
                    onClick={() => void onDuplicate(item)}
                    className="grid size-8 place-items-center rounded-lg text-zinc-500 transition hover:bg-white/10 hover:text-zinc-200"
                  >
                    <Copy className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={t("library.addToCollection")}
                    onClick={() => setCollectionFor(item)}
                    className="grid size-8 place-items-center rounded-lg text-zinc-500 transition hover:bg-white/10 hover:text-zinc-200"
                  >
                    <FolderPlus className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={t("library.deleteItem")}
                    onClick={() => void onDelete(item)}
                    className="ml-auto grid size-8 place-items-center rounded-lg text-zinc-500 transition hover:bg-rose-500/15 hover:text-rose-300"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {visible.map((item) => (
            <div
              key={item.id}
              className={cn(
                "flex items-center gap-4 rounded-2xl border bg-white/[0.04] p-3 transition-all hover:border-brand-400/40",
                selection.has(item.id) ? "border-brand-400/60 ring-2 ring-brand-400/40" : "border-white/10",
              )}
            >
              <button
                type="button"
                aria-label={selection.has(item.id) ? t("library.deselect") : t("library.select")}
                onClick={() => toggleSelect(item.id)}
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-md border transition-all",
                  selection.has(item.id)
                    ? "border-brand-400 bg-brand-500 text-white"
                    : "border-white/20 text-transparent hover:border-brand-400/60",
                )}
              >
                <Check className="size-3.5" />
              </button>
              <button type="button" onClick={() => navigate(`/results/${item.id}`)} className="shrink-0">
                {item.image_url ? (
                  <img src={item.image_url} alt="" className="size-14 rounded-xl object-cover" loading="lazy" />
                ) : (
                  <span className="grid size-14 place-items-center rounded-xl bg-gradient-to-br from-brand-600/40 to-accent-500/40">
                    <Sparkles className="size-5 text-brand-200" />
                  </span>
                )}
              </button>
              <button type="button" onClick={() => navigate(`/results/${item.id}`)} className="min-w-0 flex-1 text-left">
                {renamingId === item.id ? (
                  <input
                    autoFocus
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void submitRename(item);
                      if (e.key === "Escape") setRenamingId(null);
                    }}
                    aria-label="Rename style"
                    className="w-full max-w-xs rounded-lg border border-brand-400/40 bg-black/30 px-2 py-1 text-sm font-semibold text-white outline-none"
                  />
                ) : (
                  <p className="truncate font-semibold text-zinc-100">{item.style_name}</p>
                )}
                <p className="mt-0.5 line-clamp-1 text-xs text-zinc-500">{item.style_summary}</p>
                <p className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-500">
                  <Badge>{item.style_category || "Other"}</Badge>
                  <Clock className="size-3" /> {formatDate(item.created_at)}
                </p>
              </button>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  aria-label={item.favorite ? t("history.removeFromFavorites") : t("history.addToFavorites")}
                  onClick={() => void onToggleFavorite(item)}
                  className={cn(
                    "grid size-9 place-items-center rounded-xl transition-all active:scale-90",
                    item.favorite ? "text-accent-400" : "text-zinc-500 hover:bg-white/10 hover:text-zinc-200",
                  )}
                >
                  <Heart className={cn("size-4.5", item.favorite && "fill-current")} />
                </button>
                <button
                  type="button"
                  aria-label={t("library.renameStyle")}
                  onClick={() => startRename(item)}
                  className="grid size-9 place-items-center rounded-xl text-zinc-500 transition hover:bg-white/10 hover:text-zinc-200"
                >
                  <Pencil className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={t("library.duplicate")}
                  onClick={() => void onDuplicate(item)}
                  className="grid size-9 place-items-center rounded-xl text-zinc-500 transition hover:bg-white/10 hover:text-zinc-200"
                >
                  <Copy className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={t("library.addToCollection")}
                  onClick={() => setCollectionFor(item)}
                  className="grid size-9 place-items-center rounded-xl text-zinc-500 transition hover:bg-white/10 hover:text-zinc-200"
                >
                  <FolderPlus className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={t("library.deleteItem")}
                  onClick={() => void onDelete(item)}
                  className="grid size-9 place-items-center rounded-xl text-zinc-500 transition hover:bg-rose-500/15 hover:text-rose-300"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add-to-collection modal */}
      {collectionFor && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={t("library.addToCollectionTitle")}
          onClick={(e) => {
            if (e.target === e.currentTarget) setCollectionFor(null);
          }}
        >
          <Card className="w-full max-w-sm animate-scale-in p-5">
            <h3 className="text-lg font-bold text-zinc-50">{t("library.addToCollectionTitle")} “{collectionFor.style_name}”</h3>
            <div className="mt-4 space-y-2">
              {collections.length === 0 ? (
                <p className="text-sm text-zinc-500">{t("library.noCollectionsYet")}</p>
              ) : (
                collections.map((collection) => (
                  <button
                    key={collection.id}
                    type="button"
                    onClick={() => void onAddToCollection(collection.id)}
                    className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-zinc-100 transition hover:border-brand-400/40 hover:bg-white/[0.08]"
                  >
                    <span className="flex items-center gap-2.5">
                      <Folder className="size-4 text-brand-300" /> {collection.name}
                    </span>
                    <Badge className="border-white/10 bg-white/5 text-zinc-400">{collection.style_count}</Badge>
                  </button>
                ))
              )}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setCollectionFor(null)}>
                {t("library.cancel")}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Heart, History as HistoryIcon, Search, Sparkles } from "lucide-react";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { PageSkeleton } from "../components/ui/Skeleton";
import { GuestBanner } from "../components/GuestBanner";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useI18n } from "../i18n/I18nContext";
import { fetchHistory, setFavorite } from "../lib/api";
import { trackEvent } from "../lib/analytics";
import { cn, dayGroup, formatDate } from "../lib/utils";
import type { HistoryItem } from "../types";

const GROUPS = ["Today", "Yesterday", "Last Week", "Last Month", "Older"] as const;

/** Maps internal English group names to translation keys. */
const GROUP_KEYS: Record<string, string> = {
  Today: "history.today",
  Yesterday: "history.yesterday",
  "Last Week": "history.lastWeek",
  "Last Month": "history.lastMonth",
  Older: "history.older",
};

export function HistoryPage({ preset = "all" }: { preset?: "all" | "favorites" }) {
  const { session } = useAuth();
  const { toast } = useToast();
  const { t } = useI18n();
  const navigate = useNavigate();

  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [filter, setFilter] = useState<"all" | "favorites">(preset);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = filter === "favorites" ? "Favorites — StylePrompt AI" : "History — StylePrompt AI";
  }, [filter]);

  const load = useCallback(async () => {
    if (!session) return;
    setError(null);
    try {
      setItems(await fetchHistory(session.access_token));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load history.");
      setItems([]);
    }
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  const onToggleFavorite = useCallback(
    async (id: string, next: boolean) => {
      if (!session) return;
      setItems((prev) => prev?.map((i) => (i.id === id ? { ...i, favorite: next } : i)) ?? prev);
      try {
        await setFavorite(session.access_token, id, next);
        // Anonymous usage event — action only, no style data.
        trackEvent("favorite", { action: next ? "add" : "remove" });
      } catch (err) {
        setItems((prev) => prev?.map((i) => (i.id === id ? { ...i, favorite: !next } : i)) ?? prev);
        toast(err instanceof Error ? err.message : "Could not update favorite.", "error");
      }
    },
    [session, toast],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (items ?? []).filter((i) => {
      if (filter === "favorites" && !i.favorite) return false;
      if (q && !`${i.style_name} ${i.style_summary}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, filter, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, HistoryItem[]>();
    for (const g of GROUPS) map.set(g, []);
    for (const item of visible) {
      const g = dayGroup(item.created_at);
      map.get(g)?.push(item);
    }
    return GROUPS.filter((g) => (map.get(g)?.length ?? 0) > 0).map((g) => ({ group: g, items: map.get(g)! }));
  }, [visible]);

  if (items === null) return <PageSkeleton cards={5} />;

  return (
    <div className="animate-fade-up mx-auto max-w-3xl">
      <GuestBanner />
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">
            {filter === "favorites" ? t("history.favoritesTitle") : t("history.title")}
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            {filter === "favorites" ? t("history.favoritesSubtitle") : t("history.subtitle")}
          </p>
        </div>
        <div className="flex gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
          {(["all", "favorites"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all",
                filter === f
                  ? "bg-gradient-to-r from-brand-600 to-accent-500 text-white shadow"
                  : "text-zinc-400 hover:text-zinc-100",
              )}
            >
              {f === "favorites" && <Heart className="size-3.5" />}
              {f === "favorites" ? t("history.favorites") : t("history.all")}
            </button>
          ))}
        </div>
      </header>

      <div className="relative mb-5">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-zinc-500" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("history.searchHistory")}
          aria-label={t("history.searchHistory")}
          className="w-full rounded-2xl border border-white/10 bg-white/5 py-2.5 pl-10 pr-4 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-brand-400/60"
        />
      </div>

      {error && <Card className="mb-4 border-rose-400/30 p-4 text-sm text-rose-200">{error}</Card>}

      {visible.length === 0 ? (
        <EmptyState
          icon={<HistoryIcon className="size-6 text-brand-300" />}
          title={query ? t("history.noMatches") : filter === "favorites" ? t("history.noFavoritesYet") : t("history.noAnalysesYet")}
          description={
            query
              ? t("history.tryDifferentSearch")
              : filter === "favorites"
                ? t("history.saveWithHeart")
                : t("history.analyzeFirstImage")
          }
          action={
            filter === "all" && !query ? (
              <Button size="sm" onClick={() => navigate("/analyze")}>
                <Sparkles className="size-4" /> {t("history.analyzeImage")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-8">
          {grouped.map(({ group, items: groupItems }) => (
            <section key={group}>
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-500">{t(GROUP_KEYS[group] ?? group)}</h2>
              <div className="space-y-2">
                {groupItems.map((item) => (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate(`/results/${item.id}`)}
                    onKeyDown={(e) => e.key === "Enter" && navigate(`/results/${item.id}`)}
                    className="group flex cursor-pointer items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-3 transition-all duration-200 hover:border-brand-400/40 hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                  >
                    {item.image_url ? (
                      <img src={item.image_url} alt="" className="size-16 shrink-0 rounded-xl object-cover ring-1 ring-white/10" loading="lazy" />
                    ) : (
                      <div className="grid size-16 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-600/40 to-accent-500/40">
                        <Sparkles className="size-5 text-brand-200" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-zinc-100">{item.style_name}</p>
                      <p className="mt-0.5 line-clamp-1 text-xs text-zinc-500">{item.style_summary}</p>
                      <p className="mt-1 text-[11px] text-zinc-500">{formatDate(item.created_at)}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={item.favorite ? t("history.removeFromFavorites") : t("history.addToFavorites")}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(item.id, !item.favorite);
                      }}
                      className={cn(
                        "grid size-9 shrink-0 place-items-center rounded-xl transition-all active:scale-90",
                        item.favorite
                          ? "bg-accent-500/20 text-accent-400"
                          : "text-zinc-500 hover:bg-white/10 hover:text-zinc-200",
                      )}
                    >
                      <Heart className={cn("size-4.5", item.favorite && "fill-current")} />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

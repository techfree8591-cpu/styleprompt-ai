import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowUpRight,
  Clock,
  Flame,
  Folder,
  Heart,
  Library,
  Plus,
  Sparkles,
  Wand2,
} from "lucide-react";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Badge } from "../components/ui/Badge";
import { EmptyState } from "../components/ui/EmptyState";
import { PageSkeleton } from "../components/ui/Skeleton";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../i18n/I18nContext";
import { fetchCollections, fetchHistory, fetchLimits } from "../lib/api";
import { greetingForHour, initials, interp, timeAgo } from "../lib/utils";
import type { Collection, HistoryItem, Limits } from "../types";

export function DashboardPage() {
  const { user, isAnonymous } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();

  const [history, setHistory] = useState<HistoryItem[] | null>(null);
  const [limits, setLimits] = useState<Limits | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = "Dashboard — StylePrompt AI";
  }, []);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const [h, l, c] = await Promise.all([
        fetchHistory(user.id),
        fetchLimits(user.id),
        fetchCollections(user.id),
      ]);
      setHistory(h);
      setLimits(l);
      setCollections(c);
      setError(null);
    } catch {
      setError("Could not load your dashboard. Is the backend running?");
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const favorites = useMemo(() => (history ?? []).filter((h) => h.favorite), [history]);
  const recent = (history ?? []).slice(0, 4);
  const activity = (history ?? []).slice(0, 6);
  const usedPct =
    limits && !limits.unlimited ? Math.min(100, (limits.used_today / limits.daily_limit) * 100) : 0;

  if (history === null) {
    return <PageSkeleton />;
  }

  return (
    <div className="animate-fade-up space-y-8">
      {/* Greeting */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            {greetingForHour()}
            {isAnonymous ? " 👋" : ", "}
            {!isAnonymous && (
              <span className="bg-gradient-to-r from-brand-400 to-accent-400 bg-clip-text text-transparent">
                {user?.email?.split("@")[0] ?? "there"}
              </span>
            )}
          </h1>
          <p className="mt-1.5 text-sm text-zinc-400">
            {isAnonymous ? t("dashboard.guestRunning") : t("dashboard.signedInRunning")}
          </p>
        </div>
        <span className="grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-accent-500 text-lg font-bold text-white shadow-lg shadow-brand-600/25">
          {initials(user?.email)}
        </span>
      </header>

      {/* Quick action + stats */}
      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => navigate("/analyze")}
          className="group relative overflow-hidden rounded-3xl border border-brand-400/25 bg-gradient-to-br from-brand-600/25 to-accent-500/20 p-5 text-left transition-all duration-200 hover:border-brand-400/50 hover:from-brand-600/35 hover:to-accent-500/30"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-zinc-100">{t("dashboard.newAnalysis")}</span>
            <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-brand-600 to-accent-500 text-white shadow transition-transform group-hover:scale-110">
              <Wand2 className="size-4.5" />
            </span>
          </div>
          <p className="mt-2 text-xs text-zinc-400">{t("dashboard.newAnalysisDesc")}</p>
        </button>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              {interp(t("home.leftToday"), { remaining: Math.max(0, (limits?.daily_limit ?? 15) - (limits?.used_today ?? 0)) })}
            </span>
            <Flame className="size-4 text-amber-400" />
          </div>
          <p className="mt-2 text-2xl font-extrabold">
            {limits?.unlimited ? "∞" : Math.max(0, (limits?.daily_limit ?? 15) - (limits?.used_today ?? 0))}
          </p>
          {!limits?.unlimited && (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-brand-500 to-accent-500 transition-all duration-500"
                style={{ width: `${usedPct}%` }}
              />
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">{t("dashboard.analyses")}</span>
            <Sparkles className="size-4 text-brand-400" />
          </div>
          <p className="mt-2 text-2xl font-extrabold">{history?.length ?? 0}</p>
          <p className="mt-2 text-xs text-zinc-500">{t("dashboard.allTime")}</p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">{t("dashboard.favorites")}</span>
            <Heart className="size-4 text-accent-400" />
          </div>
          <p className="mt-2 text-2xl font-extrabold">{favorites.length}</p>
          <p className="mt-2 text-xs text-zinc-500">{t("dashboard.savedStyles")}</p>
        </Card>
      </section>

      {error && (
        <Card className="border-rose-400/30 p-4 text-sm text-rose-200">{error}</Card>
      )}

      {/* Recent analyses */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">{t("dashboard.recentAnalyses")}</h2>
          <Button variant="ghost" size="sm" onClick={() => navigate("/history")}>
            {t("dashboard.viewAll")} <ArrowUpRight className="size-3.5" />
          </Button>
        </div>
        {recent.length === 0 ? (
          <EmptyState
            icon={<Library className="size-6 text-brand-300" />}
            title={t("dashboard.libraryStartsHere")}
            description={t("dashboard.analyzeFirstImage")}
            action={
              <Button size="sm" onClick={() => navigate("/analyze")}>
                <Plus className="size-4" /> {t("dashboard.analyzeImage")}
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {recent.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(`/results/${item.id}`)}
                className="group overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04] text-left transition-all duration-200 hover:border-brand-400/40 hover:bg-white/[0.07]"
              >
                {item.image_url ? (
                  <img src={item.image_url} alt="" className="h-36 w-full object-cover" loading="lazy" />
                ) : (
                  <div className="grid h-36 w-full place-items-center bg-gradient-to-br from-brand-600/30 to-accent-500/30">
                    <Sparkles className="size-8 text-brand-300" />
                  </div>
                )}
                <div className="p-4">
                  <p className="truncate font-semibold text-zinc-100">{item.style_name}</p>
                  <p className="mt-0.5 line-clamp-1 text-xs text-zinc-500">{item.style_summary}</p>
                  <p className="mt-2 flex items-center gap-1 text-[11px] text-zinc-500">
                    <Clock className="size-3" /> {timeAgo(item.created_at)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Collections */}
      {collections.length > 0 && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">{t("dashboard.collections")}</h2>
            <Button variant="ghost" size="sm" onClick={() => navigate("/library")}>
              {t("dashboard.manage")} <ArrowUpRight className="size-3.5" />
            </Button>
          </div>
          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
            {collections.map((collection) => (
              <button
                key={collection.id}
                type="button"
                onClick={() => navigate("/library")}
                className="flex shrink-0 items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-left transition-all duration-200 hover:border-brand-400/40 hover:bg-white/[0.07]"
              >
                <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-brand-600/40 to-accent-500/40">
                  <Folder className="size-5 text-brand-200" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-zinc-100">{collection.name}</span>
                  <span className="block text-xs text-zinc-500">
                    {collection.style_count} style{collection.style_count === 1 ? "" : "s"}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Recent activity */}
      {activity.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-zinc-400">{t("dashboard.recentActivity")}</h2>
          <Card className="divide-y divide-white/5">
            {activity.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(`/results/${item.id}`)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-white/[0.03]"
              >
                {item.image_url ? (
                  <img src={item.image_url} alt="" className="size-10 rounded-xl object-cover" loading="lazy" />
                ) : (
                  <span className="grid size-10 place-items-center rounded-xl bg-white/5">
                    <Sparkles className="size-4 text-brand-300" />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-zinc-100">{item.style_name}</span>
                  <span className="block text-xs text-zinc-500">{timeAgo(item.created_at)}</span>
                </span>
                {item.favorite && (
                  <Badge className="border-accent-400/25 bg-accent-500/10 text-accent-300">
                    <Heart className="size-3 fill-current" /> {t("dashboard.saved")}
                  </Badge>
                )}
              </button>
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}

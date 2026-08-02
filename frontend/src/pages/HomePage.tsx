import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Crown,
  Gauge,
  History,
  ImagePlus,
  RefreshCw,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { useI18n } from "../i18n/I18nContext";
import { UploadZone } from "../components/UploadZone";
import { AnalysisLoader } from "../components/AnalysisLoader";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Badge } from "../components/ui/Badge";
import { useAuth } from "../context/AuthContext";
import { useLocalHistory } from "../hooks/useLocalHistory";
import { analyzeImage, ApiError, fetchLimits } from "../lib/api";
import { friendlyErrorMessage, type FriendlyError } from "../lib/errors";
import { failureReason, trackEvent } from "../lib/analytics";
import { compressImage } from "../lib/image";
import { cn, interp } from "../lib/utils";
import type { Limits } from "../types";

export function HomePage() {
  const { session } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const { items, add } = useLocalHistory();

  const [image, setImage] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [limits, setLimits] = useState<Limits | null>(null);
  const [error, setError] = useState<FriendlyError | null>(null);
  // Ref guard: React state updates are async, so two clicks in the same tick
  // would both see busy === false. This prevents concurrent analyses.
  const busyRef = useRef(false);

  useEffect(() => {
    document.title = "New Analysis — StylePrompt AI";
  }, []);

  const loadLimits = useCallback(async () => {
    if (!session) return;
    try {
      setLimits(await fetchLimits(session.access_token));
    } catch {
      setLimits(null);
    }
  }, [session]);

  useEffect(() => {
    void loadLimits();
  }, [loadLimits]);

  const atLimit = !!limits && !limits.unlimited && limits.used_today >= limits.daily_limit;
  const usedPct =
    limits && !limits.unlimited
      ? Math.min(100, Math.round((limits.used_today / limits.daily_limit) * 100))
      : 0;
  const remaining = limits && !limits.unlimited ? Math.max(0, limits.daily_limit - limits.used_today) : null;

  const onAnalyze = useCallback(async () => {
    if (!image || !session) return;
    if (busyRef.current) return; // never run two analyses at once
    busyRef.current = true;
    setBusy(true);
    setProgress(0);
    setError(null);
    try {
      const compressed = await compressImage(image);
      const result = await analyzeImage(compressed, session.access_token, setProgress);
      if (!result.id) throw new Error("The analysis came back without an id.");
      // Anonymous usage event — only the provider name, never image data.
      trackEvent("analysis_success", { provider: result.ai_provider ?? "unknown" });
      add(result);
      navigate(`/results/${result.id}`, { state: { analysis: result } });
    } catch (err) {
      // Keep the uploaded image + input intact so a retry is a single click.
      const friendly = friendlyErrorMessage(err, "Analysis failed. Please try again.");
      // Anonymous failure event — coarse reason only, no contents.
      trackEvent("analysis_failed", { reason: failureReason(friendly.code) });
      if (err instanceof ApiError && err.status === 429) {
        void loadLimits();
      }
      setError(friendly);
      setBusy(false);
    } finally {
      busyRef.current = false;
    }
  }, [image, session, add, navigate, loadLimits]);

  return (
    <div className="animate-fade-up mx-auto max-w-3xl">
      <div className="mb-8 text-center">
        <Badge className="mb-3">
          <Sparkles className="size-3.5" /> {t("home.badge")}
        </Badge>
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
          {t("home.titleNew")}{" "}
          <span className="bg-gradient-to-r from-brand-400 to-accent-400 bg-clip-text text-transparent">
            {t("home.titleAccent")}
          </span>
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-zinc-400">{t("home.subtitle")}</p>
      </div>

      <Card className="glass p-6 sm:p-8">
        <div className="mb-6 flex items-center justify-center gap-2 text-xs font-medium text-zinc-500">
          <span className="flex items-center gap-1.5">
            <ImagePlus className="size-3.5 text-brand-400" /> 1 · {t("home.stepUpload")}
          </span>
          <span className="h-px w-10 bg-white/10" />
          <span className="flex items-center gap-1.5">
            <Wand2 className="size-3.5 text-accent-400" /> 2 · {t("home.stepExtract")}
          </span>
          <span className="h-px w-10 bg-white/10" />
          <span className="flex items-center gap-1.5">
            <Sparkles className="size-3.5 text-brand-400" /> 3 · {t("home.stepGetPrompt")}
          </span>
        </div>

        <UploadZone
          image={image}
          onSelect={(file) => {
            setImage(file);
            setError(null); // a new image starts a fresh attempt
          }}
          onClear={() => {
            setImage(null);
            setError(null);
          }}
          busy={busy}
        />

        {error && (
          <div className="animate-fade-up mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-rose-400/25 bg-rose-500/10 px-4 py-3">
            <AlertTriangle className="size-5 shrink-0 text-rose-400" />
            <p className="min-w-0 flex-1 text-sm text-rose-100">{error.message}</p>
            {error.retryable && (
              <Button size="sm" variant="outline" onClick={() => void onAnalyze()}>
                <RefreshCw className="size-3.5" /> Retry
              </Button>
            )}
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="grid size-8 shrink-0 place-items-center rounded-lg text-rose-300 transition hover:bg-white/10 hover:text-rose-200"
            >
              <X className="size-4" />
            </button>
          </div>
        )}

        {busy ? (
          <div className="mt-6">
            <AnalysisLoader />
            {progress > 0 && <p className="text-center text-xs text-zinc-500">Uploading… {progress}%</p>}
          </div>
        ) : (
          <div className="mt-6 flex flex-col items-center gap-2">
            <Button
              size="lg"
              disabled={!image || atLimit || busy}
              onClick={() => void onAnalyze()}
            >
              {atLimit ? t("home.dailyLimitReached") : t("home.analyzeStyle")}
              {!atLimit && <ArrowRight className="size-4" />}
            </Button>
            {remaining !== null && (
              <p className="text-xs text-zinc-500">
                {interp(t("home.freeAnalysesLeft"), { remaining })}
              </p>
            )}
          </div>
        )}
      </Card>

      {limits && !limits.unlimited && (
        <Card className="mt-5 p-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
              <Gauge className={cn("size-4", atLimit ? "text-rose-400" : "text-brand-400")} />
              {t("home.dailyFreeLimit")}
            </h3>
            <span className={cn("text-xs font-semibold", atLimit ? "text-rose-300" : "text-zinc-400")}>
              {remaining !== null ? interp(t("home.leftToday"), { remaining }) : t("home.usedAllToday")}
            </span>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-500",
                atLimit ? "bg-rose-500" : "bg-gradient-to-r from-brand-500 to-accent-500",
              )}
              style={{ width: `${usedPct}%` }}
            />
          </div>
          {atLimit && (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-400/25 bg-amber-500/10 px-4 py-3">
              <Crown className="size-5 shrink-0 text-amber-400" />
              <p className="min-w-0 flex-1 text-sm text-amber-100">{t("home.dailyLimitReached")}</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  trackEvent("upgrade_click", { source: "daily_limit_banner" });
                  navigate("/settings");
                }}
              >
                {t("home.viewPlans")}
              </Button>
            </div>
          )}
        </Card>
      )}

      {items.length > 0 && (
        <Card className="mt-5 p-5">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-300">
            <History className="size-4 text-brand-400" /> {t("home.recentAnalyses")}
          </h3>
          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            {items.slice(0, 6).map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => navigate(`/results/${a.id}`, { state: { analysis: a } })}
                className="group flex shrink-0 items-center gap-2 rounded-full border border-white/10 bg-white/5 py-1 pl-1 pr-3 text-xs font-medium text-zinc-300 transition hover:border-brand-400/50 hover:text-white"
              >
                {a.image_url ? <img src={a.image_url} alt="" className="size-6 rounded-full object-cover" /> : null}
                {a.style_name}
              </button>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

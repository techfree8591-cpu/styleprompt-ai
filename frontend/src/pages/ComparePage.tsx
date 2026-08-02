import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeftRight,
  Bookmark,
  Check,
  Clipboard,
  Download,
  FileJson,
  FileText,
  FileType,
  ImagePlus,
  Library,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { PageSkeleton } from "../components/ui/Skeleton";
import { UploadZone } from "../components/UploadZone";
import { PromptCard } from "../components/PromptCard";
import { AnalysisLoader } from "../components/AnalysisLoader";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useI18n } from "../i18n/I18nContext";
import {
  compareImages,
  compareWithSaved,
  deleteComparison,
  fetchComparisons,
  fetchComparison,
  fetchHistory,
} from "../lib/api";
import { friendlyErrorMessage, type FriendlyError } from "../lib/errors";
import { failureReason, trackEvent } from "../lib/analytics";
import { compressImage } from "../lib/image";
import { exportComparison, type ExportFormat } from "../lib/export";
import { cn, timeAgo } from "../lib/utils";
import type { ComparisonHistoryItem, HistoryItem, StyleComparison } from "../types";

type CompareMode = "upload" | "saved";

function scoreColor(score: number): string {
  if (score >= 70) return "text-emerald-300";
  if (score >= 40) return "text-amber-300";
  return "text-rose-300";
}

function scoreRing(score: number): string {
  if (score >= 70) return "from-emerald-500/40 to-emerald-300";
  if (score >= 40) return "from-amber-500/40 to-amber-300";
  return "from-rose-500/40 to-rose-300";
}

function scoreLabel(score: number, t: (key: string) => string): string {
  if (score >= 70) return t("compare.closelyRelated");
  if (score >= 40) return t("compare.partiallySimilar");
  return t("compare.distinctStyles");
}

function scoreBarColor(score: number): string {
  if (score >= 70) return "bg-emerald-400";
  if (score >= 40) return "bg-amber-400";
  return "bg-rose-400";
}

function dimensionScore(d: { similar: boolean; similarity?: number | null }): number {
  // Old comparisons (pre-per-dimension scores) fall back to the verdict.
  return d.similarity ?? (d.similar ? 85 : 30);
}

/**
 * Word-level diff view: tokens that also appear in the counterpart value are
 * highlighted as shared ("same"), everything else reads as the difference.
 */
function DiffValue({ value, counterpart }: { value: string; counterpart: string }) {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9#+]/g, "");
  const shared = new Set(
    counterpart
      .split(/[\s,]+/)
      .map(norm)
      .filter(Boolean),
  );
  return (
    <>
      {value.split(/(\s+)/).map((chunk, i) => {
        if (!chunk.trim()) return <span key={i}>{chunk}</span>;
        const key = norm(chunk);
        if (key && shared.has(key)) {
          return (
            <span key={i} className="rounded bg-emerald-500/20 px-0.5 text-emerald-200">
              {chunk}
            </span>
          );
        }
        return <span key={i}>{chunk}</span>;
      })}
    </>
  );
}

export function ComparePage() {
  const { session } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [mode, setMode] = useState<CompareMode>("upload");
  const [fileA, setFileA] = useState<File | null>(null);
  const [fileB, setFileB] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<StyleComparison | null>(null);
  const [history, setHistory] = useState<ComparisonHistoryItem[] | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [savedStyles, setSavedStyles] = useState<HistoryItem[] | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSavedId, setSelectedSavedId] = useState<string | null>(null);
  const [error, setError] = useState<FriendlyError | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  // Ref guard: React state updates are async, so two clicks in the same tick
  // would both see busy === false. This prevents concurrent comparisons.
  const busyRef = useRef(false);

  const loadHistory = useCallback(async () => {
    if (!session) return;
    setLoadingHistory(true);
    try {
      setHistory(await fetchComparisons(session.access_token));
    } catch {
      setHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  }, [session]);

  const loadSavedStyles = useCallback(async () => {
    if (!session) return;
    try {
      setSavedStyles(await fetchHistory(session.access_token));
    } catch {
      setSavedStyles([]);
    }
  }, [session]);

  useEffect(() => {
    document.title = "Compare Styles — StylePrompt AI";
  }, []);

  useEffect(() => {
    void loadHistory();
    void loadSavedStyles();
  }, [loadHistory, loadSavedStyles]);

  const filteredSaved = useMemo(() => {
    const list = savedStyles ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.style_name.toLowerCase().includes(q) ||
        s.style_category.toLowerCase().includes(q),
    );
  }, [savedStyles, searchQuery]);

  const onCompare = useCallback(async () => {
    if (!session || busyRef.current) return; // never run two comparisons at once
    if (mode === "upload" && (!fileA || !fileB)) return;
    if (mode === "saved" && (!fileA || !selectedSavedId)) return;
    busyRef.current = true;
    setBusy(true);
    setProgress(0);
    setError(null);
    setResult(null);
    try {
      const [compressedA, compressedB] =
        mode === "upload"
          ? await Promise.all([compressImage(fileA as File), compressImage(fileB as File)])
          : [await compressImage(fileA as File), null];
      const comparison =
        mode === "upload"
          ? await compareImages(compressedA, compressedB as File, session.access_token, setProgress)
          : await compareWithSaved(
              compressedA,
              selectedSavedId as string,
              session.access_token,
              setProgress,
            );
      setResult(comparison);
      setBusy(false);
      // Anonymous usage event — mode only, never image data.
      trackEvent("compare_used", { mode });
      void loadHistory();
      // The new upload is persisted as a saved analysis, so refresh the picker.
      if (mode === "saved") void loadSavedStyles();
      toast(t("compare.comparisonCompleteToast"));
    } catch (err) {
      // Keep both uploads + the saved-style selection intact so a retry is one click.
      const friendly = friendlyErrorMessage(err, "Comparison failed. Please try again.");
      trackEvent("compare_failed", { reason: failureReason(friendly.code) });
      setError(friendly);
      setBusy(false);
    } finally {
      busyRef.current = false;
    }
  }, [mode, fileA, fileB, selectedSavedId, session, toast, t, loadHistory, loadSavedStyles]);

  const onLoadComparison = useCallback(
    async (id: string) => {
      if (!session) return;
      try {
        const comparison = await fetchComparison(session.access_token, id);
        setResult(comparison);
        setError(null);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (err) {
        toast(err instanceof Error ? err.message : "Could not load comparison.", "error");
      }
    },
    [session, toast],
  );

  const onDeleteComparison = useCallback(
    async (id: string) => {
      if (!session) return;
      if (!window.confirm("Delete this comparison? This cannot be undone.")) return;
      try {
        await deleteComparison(session.access_token, id);
        setHistory((h) => (h ? h.filter((item) => item.id !== id) : h));
        if (result?.id === id) setResult(null);
        toast(t("compare.comparisonDeleted"));
      } catch (err) {
        toast(err instanceof Error ? err.message : "Could not delete comparison.", "error");
      }
    },
    [session, result, toast, t],
  );

  const copySummary = useCallback(async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.ai_summary);
      setCopiedSummary(true);
      toast(t("compare.summaryCopied"));
      setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      toast("Could not copy.", "error");
    }
  }, [result, toast, t]);

  const onReset = useCallback(() => {
    setFileA(null);
    setFileB(null);
    setSelectedSavedId(null);
    setResult(null);
    setError(null);
    setProgress(0);
  }, []);

  const shared = useMemo(() => Math.round(result?.similarity_score ?? 0), [result]);

  const ready =
    mode === "upload"
      ? !!fileA && !!fileB && !busy
      : !!fileA && !!selectedSavedId && !busy;

  if (history === null && !result) return <PageSkeleton cards={2} />;

  return (
    <div className="animate-fade-up mx-auto max-w-6xl">
      <header className="mb-6">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t("compare.title")}</h1>
        <p className="mt-1 text-sm text-zinc-400">{t("compare.subtitle")}</p>
      </header>

      {/* Uploads */}
      <Card className="p-5 sm:p-6">
        {result ? (
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-zinc-50">{t("compare.comparisonComplete")}</h2>
              <p className="text-xs text-zinc-500">{t("compare.savedToHistory")}</p>
            </div>
            <Button variant="secondary" size="sm" onClick={onReset}>
              <RefreshCw className="size-4" /> {t("compare.newComparison")}
            </Button>
          </div>
        ) : (
          <>
            {/* Mode toggle */}
            <div className="mb-5 flex flex-wrap items-center justify-center gap-2">
              <div className="inline-flex items-center gap-1 rounded-2xl border border-white/10 bg-white/5 p-1">
                <button
                  type="button"
                  onClick={() => setMode("upload")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                    mode === "upload"
                      ? "bg-gradient-to-r from-brand-600 to-accent-500 text-white shadow"
                      : "text-zinc-400 hover:text-zinc-100",
                  )}
                >
                  <UploadCloud className="size-3.5" /> {t("compare.twoImages")}
                </button>
                <button
                  type="button"
                  onClick={() => setMode("saved")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                    mode === "saved"
                      ? "bg-gradient-to-r from-brand-600 to-accent-500 text-white shadow"
                      : "text-zinc-400 hover:text-zinc-100",
                  )}
                >
                  <Library className="size-3.5" /> {t("compare.imageVsSaved")}
                </button>
              </div>
            </div>

            {mode === "upload" && (
              <div className="mb-5 flex items-center justify-center gap-2 text-xs font-medium text-zinc-500">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-brand-400" /> 1 · {t("compare.stepUpload")}
                </span>
                <span className="h-px w-10 bg-white/10" />
                <span className="flex items-center gap-1.5">
                  <ArrowLeftRight className="size-3.5 text-accent-400" /> 2 · {t("compare.stepCompare")}
                </span>
                <span className="h-px w-10 bg-white/10" />
                <span className="flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-brand-400" /> 3 · {t("compare.stepMerged")}
                </span>
              </div>
            )}

            <div className="grid gap-5 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  {t("compare.imageA")}
                </p>
                <UploadZone
                  image={fileA}
                  onSelect={(file) => {
                    setFileA(file);
                    setError(null); // a new upload starts a fresh attempt
                  }}
                  onClear={() => {
                    setFileA(null);
                    setError(null);
                  }}
                  busy={busy}
                />
              </div>

              {mode === "upload" ? (
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    {t("compare.imageB")}
                  </p>
                  <UploadZone
                    image={fileB}
                    onSelect={(file) => {
                      setFileB(file);
                      setError(null);
                    }}
                    onClear={() => {
                      setFileB(null);
                      setError(null);
                    }}
                    busy={busy}
                  />
                </div>
              ) : (
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    {t("compare.savedStyle")}
                  </p>
                  {savedStyles === null ? (
                    <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
                      <PageSkeleton cards={3} />
                    </div>
                  ) : savedStyles.length === 0 ? (
                    <EmptyState
                      icon={<Bookmark className="size-6 text-brand-300" />}
                      title={t("compare.noSavedStyles")}
                      description={t("compare.analyzeImageFirst")}
                      action={
                        <Button variant="secondary" size="sm" onClick={() => navigate("/")}>
                          <Sparkles className="size-4" /> {t("compare.analyzeImageFirst")}
                        </Button>
                      }
                    />
                  ) : (
                    <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-4">
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500" />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder={t("compare.searchLibrary")}
                          aria-label="Search saved styles"
                          className="w-full rounded-xl border border-white/10 bg-black/20 py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-brand-400/60 focus:outline-none focus:ring-1 focus:ring-brand-400/40"
                        />
                      </div>
                      <div
                        className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1"
                        role="listbox"
                        aria-label="Saved styles"
                      >
                        {filteredSaved.length === 0 ? (
                          <p className="px-2 py-8 text-center text-sm text-zinc-500">
                            {t("compare.noStylesMatch")}
                          </p>
                        ) : (
                          filteredSaved.map((s) => {
                            const selected = s.id === selectedSavedId;
                            return (
                              <button
                                key={s.id}
                                type="button"
                                role="option"
                                aria-selected={selected}
                                onClick={() => {
                                  setSelectedSavedId(s.id);
                                  setError(null);
                                }}
                                disabled={busy}
                                className={cn(
                                  "flex w-full items-center gap-3 rounded-2xl border p-2 text-left transition",
                                  selected
                                    ? "border-brand-400/60 bg-brand-500/10"
                                    : "border-white/5 bg-black/20 hover:border-white/20 hover:bg-white/[0.05]",
                                  "disabled:cursor-not-allowed disabled:opacity-60",
                                )}
                              >
                                {s.image_url ? (
                                  <img
                                    src={s.image_url}
                                    alt=""
                                    className="size-12 shrink-0 rounded-xl object-cover"
                                    loading="lazy"
                                  />
                                ) : (
                                  <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-600/40 to-accent-500/40 text-xs font-bold text-brand-200">
                                    <ImagePlus className="size-5" />
                                  </span>
                                )}
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-semibold text-zinc-100">
                                    {s.style_name}
                                  </span>
                                  <span className="block truncate text-xs text-zinc-500">
                                    {s.style_category || "Other"}
                                  </span>
                                </span>
                                {selected && <Check className="size-4 shrink-0 text-brand-300" />}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {busy ? (
              <div className="mt-6">
                <AnalysisLoader />
                {progress > 0 && (
                  <p className="text-center text-xs text-zinc-500">Uploading… {progress}%</p>
                )}
              </div>
            ) : (
              <div className="mt-6 flex flex-col items-center gap-2">
                <Button size="lg" disabled={!ready} onClick={() => void onCompare()}>
                  <ArrowLeftRight className="size-4" /> {t("compare.compareStyles")}
                </Button>
                {!ready && (
                  <p className="text-xs text-zinc-500">
                    {mode === "upload" ? t("compare.selectBothImages") : t("compare.selectImageAndSaved")}
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </Card>

      {/* Error */}
      {error && !result && (
        <div className="animate-fade-up mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-rose-400/25 bg-rose-500/10 px-4 py-3">
          <AlertTriangle className="size-5 shrink-0 text-rose-400" />
          <p className="min-w-0 flex-1 text-sm text-rose-100">{error.message}</p>
          {error.retryable && (
            <Button size="sm" variant="outline" onClick={() => void onCompare()}>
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

      {/* Results */}
      {result && (
        <div className="mt-6 space-y-6">
          {/* Similarity score */}
          <Card className="flex flex-col items-center gap-3 p-6 text-center sm:flex-row sm:justify-between sm:text-left">
            <div className="flex items-center gap-4">
              <div
                className={cn(
                  "grid size-20 shrink-0 place-items-center rounded-full bg-gradient-to-br text-white shadow-xl",
                  scoreRing(shared),
                )}
              >
                <span className="text-2xl font-extrabold drop-shadow">{shared}%</span>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  {t("compare.overallSimilarity")}
                </p>
                <p className={cn("text-2xl font-extrabold", scoreColor(shared))}>{scoreLabel(shared, t)}</p>
                <p className="mt-1 text-xs text-zinc-500">
                  {result.style_a.style_name} vs {result.style_b.style_name}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => void copySummary()}>
                {copiedSummary ? <Check className="size-4" /> : <Clipboard className="size-4" />}
                {copiedSummary ? t("compare.copied") : t("compare.copySummary")}
              </Button>
              <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 p-1">
                <span className="pl-2 text-xs font-medium text-zinc-400">{t("compare.export")}</span>
                {(
                  [
                    { format: "txt", label: "TXT", icon: FileText },
                    { format: "md", label: "MD", icon: FileType },
                    { format: "json", label: "JSON", icon: FileJson },
                  ] as const
                ).map(({ format, label, icon: Icon }) => (
                  <button
                    key={format}
                    type="button"
                    onClick={() => exportComparison(result, format as ExportFormat)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-zinc-300 transition hover:bg-white/10 hover:text-white"
                  >
                    <Icon className="size-3.5" /> {label}
                  </button>
                ))}
                <Download className="size-4 pr-1 text-zinc-500" />
              </div>
            </div>
          </Card>

          {/* Side-by-side analyses */}
          <div className="grid gap-6 lg:grid-cols-2">
            {[
              {
                analysis: result.style_a,
                url: result.image_url_a,
                tag: "A",
                // Two-image compares carry style_a.id; saved-mode compares don't,
                // so fall back to the picked saved style for the link.
                openId: result.style_a.id ?? (mode === "saved" ? selectedSavedId : null),
              },
              {
                analysis: result.style_b,
                url: result.image_url_b,
                tag: "B",
                openId: result.style_b.id ?? null,
              },
            ].map(({ analysis, url, tag, openId }) => (
              <Card key={tag} className="overflow-hidden">
                <div className="relative">
                  {url ? (
                    <img src={url} alt="" className="h-48 w-full object-cover" loading="lazy" />
                  ) : (
                    <div className="grid h-48 w-full place-items-center bg-gradient-to-br from-brand-600/30 to-accent-500/30">
                      <Sparkles className="size-8 text-brand-300" />
                    </div>
                  )}
                  <span className="absolute left-3 top-3 grid size-7 place-items-center rounded-lg bg-black/60 text-xs font-bold text-white backdrop-blur">
                    {tag}
                  </span>
                </div>
                <div className="p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge>{analysis.style_category || "Other"}</Badge>
                    <Badge className="border-white/10 bg-white/5 text-zinc-300">
                      conf. {Math.round((analysis.confidence_score ?? 0) * 100)}%
                    </Badge>
                  </div>
                  <h3 className="mt-2 text-xl font-bold text-zinc-50">{analysis.style_name}</h3>
                  <p className="mt-1 text-sm text-zinc-400">{analysis.style_summary}</p>
                  {openId && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="mt-3"
                      onClick={() => navigate(`/results/${openId}`)}
                    >
                      {t("compare.openFullAnalysis")}
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>

          {/* AI summary */}
          <Card className="p-6">
            <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-zinc-400">
              <Sparkles className="size-4 text-brand-400" /> {t("compare.howStylesCompare")}
            </h3>
            <p className="mt-3 leading-relaxed text-zinc-200">{result.ai_summary}</p>
          </Card>

          {/* Dimension comparison */}
          <Card className="overflow-hidden">
            <div className="border-b border-white/10 bg-white/[0.03] px-5 py-4">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
                {t("compare.styleDnaComparison")}
              </h3>
              <p className="mt-1 text-xs text-zinc-500">{t("compare.dimensionsDescription")}</p>
            </div>
            <div className="divide-y divide-white/5">
              {result.dimensions.map((d) => {
                const score = dimensionScore(d);
                const scoreTone = scoreColor(score);
                return (
                  <div
                    key={d.key}
                    className={cn(
                      "px-5 py-4",
                      d.similar ? "bg-emerald-500/[0.05]" : "bg-rose-500/[0.04]",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-zinc-100">{d.label}</h4>
                      <div className="flex items-center gap-2.5">
                        <span
                          className="inline-flex items-center gap-2"
                          role="progressbar"
                          aria-label={`${d.label} similarity`}
                          aria-valuenow={Math.round(score)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          title={`${score}% similar`}
                        >
                          <span className="h-1.5 w-20 overflow-hidden rounded-full bg-white/10">
                            <span
                              className={cn("block h-full rounded-full", scoreBarColor(score))}
                              style={{ width: `${score}%` }}
                            />
                          </span>
                          <span className={cn("w-9 text-xs font-bold tabular-nums", scoreTone)}>
                            {Math.round(score)}%
                          </span>
                        </span>
                        <Badge
                          className={
                            d.similar
                              ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-300"
                              : "border-rose-400/25 bg-rose-500/10 text-rose-300"
                          }
                        >
                          {d.similar ? t("compare.similar") : t("compare.different")}
                        </Badge>
                      </div>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-white/5 bg-black/20 px-3.5 py-2.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                          Style A · {result.style_a.style_name}
                        </p>
                        <p className="mt-1 text-sm leading-relaxed text-zinc-200">
                          {d.value_a ? (
                            <DiffValue value={d.value_a} counterpart={d.value_b} />
                          ) : (
                            "—"
                          )}
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/5 bg-black/20 px-3.5 py-2.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                          Style B · {result.style_b.style_name}
                        </p>
                        <p className="mt-1 text-sm leading-relaxed text-zinc-200">
                          {d.value_b ? (
                            <DiffValue value={d.value_b} counterpart={d.value_a} />
                          ) : (
                            "—"
                          )}
                        </p>
                      </div>
                    </div>
                    {d.note && <p className="mt-2 text-xs italic text-zinc-500">{d.note}</p>}
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Merged prompt */}
          <PromptCard
            title={t("compare.mergedPrompt")}
            subtitle={t("compare.mergedPromptSubtitle")}
            text={result.merged_prompt}
          />
          {result.negative_prompt && (
            <PromptCard
              title={t("compare.negativePrompt")}
              subtitle={t("compare.negativePromptSubtitle")}
              text={result.negative_prompt}
              accent="rose"
            />
          )}
        </div>
      )}

      {/* Comparison history */}
      {history !== null && history.length > 0 && (
        <Card className="mt-8 overflow-hidden">
          <div className="border-b border-white/10 bg-white/[0.03] px-5 py-4">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
              {t("compare.comparisonHistory")}
            </h3>
            <p className="mt-1 text-xs text-zinc-500">{t("compare.historyHint")}</p>
          </div>
          <div className="divide-y divide-white/5">
            {history.map((item) => (
              <div
                key={item.id}
                className="group flex items-center gap-4 px-5 py-3 transition hover:bg-white/[0.04]"
              >
                <button
                  type="button"
                  onClick={() => void onLoadComparison(item.id)}
                  className="flex min-w-0 flex-1 items-center gap-4 text-left"
                >
                  <div className="flex -space-x-2 shrink-0">
                    {item.image_url_a ? (
                      <img
                        src={item.image_url_a}
                        alt=""
                        className="size-10 rounded-lg object-cover ring-2 ring-zinc-900"
                        loading="lazy"
                      />
                    ) : (
                      <span className="grid size-10 place-items-center rounded-lg bg-gradient-to-br from-brand-600/40 to-accent-500/40 text-xs font-bold text-brand-200 ring-2 ring-zinc-900">
                        A
                      </span>
                    )}
                    {item.image_url_b ? (
                      <img
                        src={item.image_url_b}
                        alt=""
                        className="size-10 rounded-lg object-cover ring-2 ring-zinc-900"
                        loading="lazy"
                      />
                    ) : (
                      <span className="grid size-10 place-items-center rounded-lg bg-gradient-to-br from-brand-600/40 to-accent-500/40 text-xs font-bold text-brand-200 ring-2 ring-zinc-900">
                        B
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-zinc-100">
                      {item.style_name_a} <span className="text-zinc-500">{t("compare.vs")}</span> {item.style_name_b}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500">{timeAgo(item.created_at)}</p>
                  </div>
                  <span className={cn("shrink-0 text-sm font-bold", scoreColor(item.similarity_score))}>
                    {Math.round(item.similarity_score)}%
                  </span>
                </button>
                <button
                  type="button"
                  aria-label="Delete comparison"
                  onClick={() => void onDeleteComparison(item.id)}
                  className="grid size-9 shrink-0 place-items-center rounded-xl text-zinc-500 transition hover:bg-rose-500/10 hover:text-rose-300"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {history !== null && history.length === 0 && !result && (
        <Card className="mt-8">
          <EmptyState
            icon={<ArrowLeftRight className="size-6 text-brand-300" />}
            title={t("compare.noComparisons")}
            description={t("compare.noComparisonsDesc")}
          />
        </Card>
      )}

      {loadingHistory && <PageSkeleton cards={1} />}
    </div>
  );
}

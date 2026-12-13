import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileJson,
  FileText,
  FileType,
  Heart,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { PromptCard } from "../components/PromptCard";
import { BatchCampaignCard } from "../components/BatchCampaignCard";
import { ImageGeneratorCard } from "../components/ImageGeneratorCard";
import { FeedbackWidget } from "../components/FeedbackWidget";
import { StyleTunerCard } from "../components/StyleTunerCard";
import type { TunedPromptSet } from "../lib/styleRemix";
import { StyleDnaCard } from "../components/StyleDnaCard";
import { ResultsSkeleton } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useI18n } from "../i18n/I18nContext";
import { useLocalHistory } from "../hooks/useLocalHistory";
import { deleteAnalysis, duplicateAnalysis, fetchAnalysis, renameAnalysis, setFavorite } from "../lib/api";
import { trackEvent } from "../lib/analytics";
import { exportAnalysis, type ExportFormat } from "../lib/export";
import { cn, formatDate } from "../lib/utils";
import type { StyleAnalysis } from "../types";

export function ResultsPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { session } = useAuth();
  const { toast } = useToast();
  const { t } = useI18n();
  const { get, items } = useLocalHistory();
  const [tuned, setTuned] = useState<TunedPromptSet | null>(null);

  useEffect(() => setTuned(null), [id]);

  const [analysis, setAnalysis] = useState<StyleAnalysis | null>(
    (location.state as { analysis?: StyleAnalysis } | null)?.analysis ?? get(id) ?? null,
  );
  const [loading, setLoading] = useState(!analysis);
  const [error, setError] = useState<string | null>(null);
  const [favorite, setFavoriteState] = useState(false);
  const [copied, setCopied] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    document.title = analysis ? `${analysis.style_name} — StylePrompt AI` : "Result — StylePrompt AI";
  }, [analysis]);

  useEffect(() => {
    if (analysis) setFavoriteState(Boolean(analysis.favorite));
  }, [analysis]);

  const load = useCallback(async () => {
    if (!session || !id) return;
    setLoading(true);
    setError(null);
    try {
      const result = await fetchAnalysis(session.access_token, id);
      setAnalysis(result);
      setFavoriteState(Boolean(result.favorite));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this analysis.");
    } finally {
      setLoading(false);
    }
  }, [session, id]);

  useEffect(() => {
    if (!analysis) void load();
  }, [analysis, load]);

  const onToggleFavorite = useCallback(async () => {
    if (!session || !id) return;
    const next = !favorite;
    setFavoriteState(next);
    try {
      await setFavorite(session.access_token, id, next);
      // Anonymous usage event — action only, no analysis data.
      trackEvent("library_save", { action: next ? "save" : "remove" });
      toast(next ? t("results.savedToLibraryToast") : t("results.removedFromLibrary"));
    } catch (err) {
      setFavoriteState(!next);
      toast(err instanceof Error ? err.message : "Could not update favorite.", "error");
    }
  }, [session, id, favorite, toast]);

  const onCopy = useCallback(async () => {
    if (!analysis) return;
    try {
      await navigator.clipboard.writeText(tuned?.universal ?? analysis.generated_prompt);
      setCopied(true);
      toast(t("results.promptCopied"));
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast(t("results.couldNotCopy"), "error");
    }
  }, [analysis, tuned, toast]);

  const onDuplicate = useCallback(async () => {
    if (!session || !id) return;
    setBusyAction("duplicate");
    try {
      const copy = await duplicateAnalysis(session.access_token, id);
      toast(t("library.styleDuplicated"));
      navigate(`/results/${copy.id}`, { state: { analysis: copy } });
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not duplicate.", "error");
    } finally {
      setBusyAction(null);
    }
  }, [session, id, navigate, toast]);

  const onDelete = useCallback(async () => {
    if (!session || !id) return;
    if (!window.confirm("Delete this analysis? This cannot be undone.")) return;
    setBusyAction("delete");
    try {
      await deleteAnalysis(session.access_token, id);
      toast(t("results.analysisDeleted"));
      navigate("/library");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not delete.", "error");
      setBusyAction(null);
    }
  }, [session, id, navigate, toast]);

  const startRename = useCallback(() => {
    if (!analysis) return;
    setDraftName(analysis.style_name);
    setRenaming(true);
  }, [analysis]);

  const submitRename = useCallback(async () => {
    if (!session || !id || !draftName.trim()) return;
    setBusyAction("rename");
    try {
      await renameAnalysis(session.access_token, id, draftName.trim());
      setAnalysis((a) => (a ? { ...a, style_name: draftName.trim() } : a));
      setRenaming(false);
      toast(t("library.styleRenamed"));
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not rename.", "error");
    } finally {
      setBusyAction(null);
    }
  }, [session, id, draftName, toast]);

  if (loading) return <ResultsSkeleton />;

  if (error || !analysis) {
    return (
      <EmptyState
        title={t("results.couldNotLoadAnalysis")}
        description={error ?? t("results.analysisNotFound")}
        action={
          <Button onClick={() => navigate("/analyze")}>
            <ArrowLeft className="size-4" /> {t("results.analyzeNewImage")}
          </Button>
        }
      />
    );
  }

  const confidence = Math.round(analysis.confidence_score * 100);
  const tunedAnalysis: StyleAnalysis = tuned
    ? { ...analysis, generated_prompt: tuned.universal, model_prompts: tuned.modelPrompts }
    : analysis;

  return (
    <div className="animate-fade-up mx-auto max-w-5xl">
      <Link
        to="/library"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-400 transition hover:text-white"
      >
        <ArrowLeft className="size-4" /> {t("results.styleLibrary")}
      </Link>

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,400px)_1fr]">
        {/* Reference image */}
        <div className="space-y-4">
          {analysis.image_url ? (
            <div className="animate-scale-in overflow-hidden rounded-3xl border border-white/10 shadow-2xl shadow-black/40">
              <img src={analysis.image_url} alt="Reference" className="w-full object-cover" />
            </div>
          ) : (
            <div className="grid aspect-square place-items-center rounded-3xl border border-white/10 bg-gradient-to-br from-brand-600/30 to-accent-500/30">
              <Sparkles className="size-12 text-brand-300" />
            </div>
          )}

          <Card className="p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{t("results.thisAnalysis")}</h4>
            <ul className="mt-2 space-y-1.5 text-sm text-zinc-300">
              <li className="flex justify-between">
                <span className="text-zinc-500">{t("results.provider")}</span>
                <span className="capitalize">{analysis.ai_provider}</span>
              </li>
              <li className="flex justify-between">
                <span className="text-zinc-500">{t("results.date")}</span>
                <span>{analysis.created_at ? formatDate(analysis.created_at) : "—"}</span>
              </li>
              <li className="flex justify-between">
                <span className="text-zinc-500">{t("results.confidence")}</span>
                <span>{confidence}%</span>
              </li>
            </ul>
          </Card>
        </div>

        {/* Results */}
        <div className="space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge>{analysis.style_category}</Badge>
              <Badge className="border-white/10 bg-white/5 text-zinc-300">conf. {confidence}%</Badge>
              {analysis.favorite && (
                <Badge className="border-accent-400/25 bg-accent-500/10 text-accent-300">
                  <Heart className="size-3 fill-current" /> Saved
                </Badge>
              )}
            </div>

            {renaming ? (
              <div className="mt-3 flex items-center gap-2">
                <input
                  autoFocus
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void submitRename();
                    if (e.key === "Escape") setRenaming(false);
                  }}
                  aria-label={t("results.styleName")}
                  className="w-full max-w-md rounded-xl border border-brand-400/40 bg-black/30 px-4 py-2 text-2xl font-extrabold text-white outline-none focus:border-brand-400"
                />
                <Button size="sm" loading={busyAction === "rename"} onClick={() => void submitRename()}>
                  {t("results.saveLabel")}
                </Button>
              </div>
            ) : (
              <div className="mt-2 flex items-center gap-3">
                <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{analysis.style_name}</h1>
                <button
                  type="button"
                  onClick={startRename}
                  aria-label={t("results.renameStyle")}
                  className="grid size-9 place-items-center rounded-xl text-zinc-500 transition hover:bg-white/10 hover:text-white"
                >
                  <Pencil className="size-4" />
                </button>
              </div>
            )}

            <p className="mt-3 text-zinc-400">{analysis.style_summary}</p>
          </div>

          <Card className="p-6">
            <h3 className="mb-4 text-sm font-semibold uppercase tracking-wider text-zinc-400">{t("results.styleDna")}</h3>
            <StyleDnaCard dna={analysis.style_dna} />
          </Card>

          <StyleTunerCard
            analysis={analysis}
            savedStyles={items.filter((i) => i.id !== analysis.id)}
            onChange={setTuned}
          />

          <PromptCard
            title={t("results.generationPrompt")}
            subtitle={tuned ? "Tuned / Remixed" : t("results.generationPromptSubtitle")}
            text={tunedAnalysis.generated_prompt}
            modelPrompts={tunedAnalysis.model_prompts}
          />

          <BatchCampaignCard analysis={tunedAnalysis} />

          <ImageGeneratorCard analysis={tunedAnalysis} token={session?.access_token} />

          {analysis.negative_prompt && (
            <PromptCard
              title={t("results.negativePrompt")}
              subtitle={t("results.negativePromptSubtitle")}
              text={analysis.negative_prompt}
              accent="rose"
            />
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => void onCopy()}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? t("results.copied") : t("results.copyPrompt")}
            </Button>

            <Button variant="secondary" onClick={() => void onToggleFavorite()}>
              <Heart className={cn("size-4", favorite && "fill-accent-400 text-accent-400")} />
              {favorite ? t("results.saved") : t("results.saveToLibrary")}
            </Button>

            <Button variant="secondary" loading={busyAction === "duplicate"} onClick={() => void onDuplicate()}>
              <Plus className="size-4" /> {t("results.duplicate")}
            </Button>

            <Button variant="danger" loading={busyAction === "delete"} onClick={() => void onDelete()}>
              <Trash2 className="size-4" /> {t("results.delete")}
            </Button>

            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 p-1">
              <span className="pl-2 text-xs font-medium text-zinc-400">{t("results.export")}</span>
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
                  onClick={() => exportAnalysis(tunedAnalysis, format as ExportFormat)}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-zinc-300 transition hover:bg-white/10 hover:text-white"
                >
                  <Icon className="size-3.5" /> {label}
                </button>
              ))}
              <Download className="size-4 pr-1 text-zinc-500" />
            </div>
          </div>

          <FeedbackWidget variant="banner" />
        </div>
      </div>
    </div>
  );
}

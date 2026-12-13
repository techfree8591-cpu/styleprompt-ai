import { useState } from "react";
import { Check, Clipboard, Layers, Sparkles } from "lucide-react";
import { cn } from "../lib/utils";
import { useToast } from "../context/ToastContext";
import { generateBatchCampaign } from "../lib/api";
import type { BatchCampaignResponse, CampaignTargetModel, StyleAnalysis } from "../types";

const MODELS: Array<{ key: CampaignTargetModel; label: string }> = [
  { key: "universal", label: "Universal" },
  { key: "midjourney", label: "Midjourney" },
  { key: "flux", label: "FLUX" },
  { key: "ideogram", label: "Ideogram" },
  { key: "gpt_image", label: "GPT / Gemini" },
];

const PRESETS: Array<{ label: string; subjects: string }> = [
  {
    label: "E-Commerce Product Set",
    subjects: "matte black product bottle\nproduct on minimal podium\nflat-lay product arrangement",
  },
  {
    label: "Social Media Kit",
    subjects: "Instagram story background\nsquare social post\nbanner cover image",
  },
  {
    label: "YouTube & Brand Kit",
    subjects: "YouTube thumbnail scene\nwebsite hero banner\nbillboard mockup",
  },
];

function download(filename: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function BatchCampaignCard({ analysis }: { analysis: StyleAnalysis }) {
  const { toast } = useToast();
  const [subjectsText, setSubjectsText] = useState("");
  const [model, setModel] = useState<CampaignTargetModel>("universal");
  const [assets, setAssets] = useState<BatchCampaignResponse["assets"]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied.");
    } catch {
      toast("Could not copy to clipboard.", "error");
    }
  };

  const generate = async () => {
    const subjects = subjectsText.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 10);
    if (!subjects.length) {
      setError("Add at least one subject (one per line).");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await generateBatchCampaign({
        style_name: analysis.style_name,
        style_dna: analysis.style_dna as unknown as Record<string, unknown>,
        base_prompt: analysis.generated_prompt,
        negative_prompt: analysis.negative_prompt,
        model_prompts: analysis.model_prompts,
        subjects,
        target_model: model,
      });
      setAssets(res.assets);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate campaign prompts.");
    } finally {
      setBusy(false);
    }
  };

  const allText = () =>
    assets.map((a) => `${a.subject}\n${a.prompt}`).join("\n\n");

  const copyAll = async () => {
    await copy(allText());
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 1800);
  };

  const exportAs = (format: "md" | "txt") => {
    const body =
      format === "md"
        ? assets.map((a) => `## ${a.subject}\n\n\`\`\`\n${a.prompt}\n\`\`\``).join("\n\n")
        : allText();
    download(`campaign.${format}`, body, format === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8");
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-brand-400/25 bg-black/30">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <Layers className="size-4 text-brand-400" />
          <div>
            <h4 className="text-sm font-semibold text-zinc-100">Batch Campaign Mode (Brand Kit)</h4>
            <p className="text-xs text-zinc-500">Locked: {analysis.style_name}</p>
          </div>
        </div>
        <div className="flex gap-1" aria-label="Brand kit colors">
          {analysis.style_dna.color_palette.slice(0, 5).map((c) => (
            <span key={c} className="size-4 rounded-full border border-white/20" style={{ backgroundColor: c }} title={c} />
          ))}
        </div>
      </div>

      <div className="space-y-4 px-4 py-4">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Target model">
          {MODELS.map((m) => (
            <button
              key={m.key}
              type="button"
              aria-pressed={model === m.key}
              onClick={() => setModel(m.key)}
              className={cn(
                "min-h-9 rounded-full px-3.5 text-xs font-semibold transition-all active:scale-95",
                model === m.key ? "bg-brand-500/25 text-brand-200" : "bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-zinc-200",
              )}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setSubjectsText(p.subjects)}
              className="min-h-9 rounded-full bg-white/5 px-3 text-xs font-medium text-zinc-300 transition hover:bg-white/10 active:scale-95"
            >
              {p.label}
            </button>
          ))}
        </div>

        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-zinc-400">Campaign subjects (one per line, up to 10)</span>
          <textarea
            value={subjectsText}
            onChange={(e) => setSubjectsText(e.target.value)}
            rows={4}
            placeholder={"matte black coffee tumbler\nwebsite hero banner\nInstagram story background"}
            className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-brand-400/60"
          />
        </label>

        {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}

        <button
          type="button"
          onClick={() => void generate()}
          disabled={busy}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-400 active:scale-95 disabled:opacity-60"
        >
          <Sparkles className="size-4" /> {busy ? "Generating…" : "Generate Campaign Prompts"}
        </button>

        {assets.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void copyAll()} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-white/15 active:scale-95">
                {copiedAll ? <Check className="size-3.5" /> : <Clipboard className="size-3.5" />} Copy All Prompts
              </button>
              <button type="button" onClick={() => exportAs("md")} className="min-h-9 rounded-lg bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-300 transition hover:bg-white/10 active:scale-95">Export .md</button>
              <button type="button" onClick={() => exportAs("txt")} className="min-h-9 rounded-lg bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-300 transition hover:bg-white/10 active:scale-95">Export .txt</button>
            </div>
            {assets.map((a) => (
              <div key={a.subject} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-3">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <h5 className="text-xs font-semibold text-zinc-200">{a.subject}</h5>
                  <button type="button" aria-label={`Copy ${a.subject}`} onClick={() => void copy(a.prompt)} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-semibold text-zinc-200 transition hover:bg-white/15 active:scale-95">
                    <Clipboard className="size-3.5" /> Copy
                  </button>
                </div>
                <p className="whitespace-pre-wrap font-mono text-[12px] leading-relaxed text-zinc-400">{a.prompt}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

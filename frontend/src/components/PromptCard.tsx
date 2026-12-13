import { useEffect, useMemo, useState } from "react";
import { Check, Clipboard, Quote } from "lucide-react";
import { cn } from "../lib/utils";
import { useToast } from "../context/ToastContext";
import type { ModelPrompts } from "../types";

interface PromptCardProps {
  title: string;
  subtitle?: string;
  text: string;
  /** Model-specific variants; tabs render only for non-empty entries. */
  modelPrompts?: ModelPrompts | null;
  accent?: "brand" | "rose";
  className?: string;
}

const MODEL_TABS: Array<{ key: keyof ModelPrompts; label: string }> = [
  { key: "midjourney", label: "Midjourney" },
  { key: "flux", label: "FLUX" },
  { key: "ideogram", label: "Ideogram" },
  { key: "gpt_image", label: "GPT / Gemini" },
];

export function PromptCard({ title, subtitle, text, modelPrompts, accent = "brand", className }: PromptCardProps) {
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState(0);
  const { toast } = useToast();

  useEffect(() => setTab(0), [text]);

  const tabs = useMemo(
    () => [
      { label: "Universal", value: text },
      ...MODEL_TABS.filter((t) => modelPrompts?.[t.key]?.trim()).map((t) => ({
        label: t.label,
        value: modelPrompts![t.key],
      })),
    ],
    [text, modelPrompts],
  );
  const active = tabs[Math.min(tab, tabs.length - 1)];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(active.value);
      setCopied(true);
      toast("Prompt copied.");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast("Could not copy to clipboard.", "error");
    }
  };

  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl border bg-black/30",
        accent === "brand" ? "border-brand-400/25" : "border-rose-400/25",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <Quote className={cn("size-4", accent === "brand" ? "text-brand-400" : "text-rose-400")} />
          <div>
            <h4 className="text-sm font-semibold text-zinc-100">{title}</h4>
            {subtitle && <p className="text-xs text-zinc-500">{subtitle}</p>}
          </div>
        </div>
        <button
          type="button"
          onClick={copy}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all active:scale-95",
            copied
              ? "bg-emerald-500/20 text-emerald-300"
              : "bg-white/10 text-zinc-200 hover:bg-white/15",
          )}
        >
          {copied ? <Check className="size-3.5" /> : <Clipboard className="size-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {tabs.length > 1 && (
        <div className="flex flex-wrap gap-1.5 border-b border-white/10 px-4 py-2.5" role="group" aria-label="Prompt model">
          {tabs.map((t, i) => (
            <button
              key={t.label}
              type="button"
              aria-pressed={active.label === t.label}
              onClick={() => setTab(i)}
              className={cn(
                "min-h-9 rounded-full px-3.5 text-xs font-semibold transition-all active:scale-95",
                active.label === t.label
                  ? "bg-brand-500/25 text-brand-200"
                  : "bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-zinc-200",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap px-4 py-3 font-mono text-[13px] leading-relaxed text-zinc-300">
        {active.value}
      </pre>
    </div>
  );
}

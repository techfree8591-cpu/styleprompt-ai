import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";

const STAGES = [
  "Reading lighting and shadows…",
  "Extracting color palette…",
  "Studying composition…",
  "Detecting textures and grain…",
  "Identifying mood and influences…",
  "Writing your style prompt…",
];

export function AnalysisLoader() {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setIdx((i) => (i + 1) % STAGES.length), 1600);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="flex flex-col items-center gap-6 py-10">
      <div className="relative">
        <div className="absolute inset-0 animate-ping rounded-full bg-brand-500/30" />
        <div className="relative grid size-16 place-items-center rounded-2xl bg-gradient-to-br from-brand-600 to-accent-500 shadow-xl shadow-brand-500/40">
          <Sparkles className="size-8 text-white animate-pulse-soft" />
        </div>
      </div>
      <div className="flex flex-col items-center gap-1.5">
        <p className="text-sm font-semibold text-zinc-200">Analyzing style</p>
        <p key={idx} className="animate-fade-up text-sm text-zinc-400">
          {STAGES[idx]}
        </p>
      </div>
      <div className="h-1 w-48 overflow-hidden rounded-full bg-white/10">
        <div className="h-full w-1/3 animate-shimmer rounded-full bg-gradient-to-r from-brand-400 to-accent-400" />
      </div>
    </div>
  );
}

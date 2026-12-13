import { useEffect, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import {
  DEFAULT_SLIDERS,
  REMIX_PRESETS,
  isDefaultSliders,
  tunePrompts,
  type RemixStyle,
  type SliderState,
  type TunedPromptSet,
} from "../lib/styleRemix";
import type { StyleAnalysis } from "../types";

interface Props {
  analysis: StyleAnalysis;
  savedStyles?: StyleAnalysis[];
  onChange: (tuned: TunedPromptSet | null) => void;
}

const SLIDERS: Array<{ key: keyof SliderState; label: string; low: string; high: string }> = [
  { key: "lightingContrast", label: "Lighting Contrast", low: "Soft", high: "Dramatic" },
  { key: "textureGrain", label: "Texture & Grain", low: "Smooth", high: "Heavy Grain" },
  { key: "colorVibrancy", label: "Color Vibrancy", low: "Muted", high: "Vivid" },
];

export function StyleTunerCard({ analysis, savedStyles = [], onChange }: Props) {
  const [sliders, setSliders] = useState<SliderState>(DEFAULT_SLIDERS);
  const [pick, setPick] = useState<string>("none");
  const [weight, setWeight] = useState(30);

  const remix: RemixStyle | null =
    pick === "none"
      ? null
      : pick.startsWith("preset:")
        ? REMIX_PRESETS[Number(pick.slice(7))]
        : (() => {
            const s = savedStyles.find((x) => x.id === pick);
            return s ? { name: s.style_name, dna: s.style_dna } : null;
          })();

  useEffect(() => {
    const tuned = tunePrompts(analysis, sliders, remix, remix ? weight : 0);
    onChange(tuned.isTuned ? tuned : null);
    // remix identity by name+weight is enough to recompute
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis, sliders, pick, weight]);

  const reset = () => {
    setSliders(DEFAULT_SLIDERS);
    setPick("none");
    setWeight(30);
  };
  const dirty = !isDefaultSliders(sliders) || pick !== "none";

  return (
    <div className="overflow-hidden rounded-2xl border border-brand-400/25 bg-black/30">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="size-4 text-brand-400" />
          <h4 className="text-sm font-semibold text-zinc-100">Style Tuner &amp; Remix</h4>
        </div>
        <button
          type="button"
          onClick={reset}
          disabled={!dirty}
          className="min-h-9 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:bg-white/15 active:scale-95 disabled:opacity-40"
        >
          Reset to Original
        </button>
      </div>

      <div className="space-y-4 px-4 py-4">
        {SLIDERS.map(({ key, label, low, high }) => (
          <div key={key}>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label htmlFor={`slider-${key}`} className="font-medium text-zinc-300">{label}</label>
              <span className="font-mono text-zinc-400">{sliders[key]}%</span>
            </div>
            <input
              id={`slider-${key}`}
              type="range"
              min={0}
              max={100}
              value={sliders[key]}
              aria-label={label}
              onChange={(e) => setSliders((s) => ({ ...s, [key]: Number(e.target.value) }))}
              className="w-full accent-brand-500"
            />
            <div className="flex justify-between text-[11px] text-zinc-500">
              <span>{low}</span>
              <span>{high}</span>
            </div>
          </div>
        ))}

        <div>
          <label htmlFor="remix-pick" className="mb-1.5 block text-xs font-medium text-zinc-300">
            Remix with another style
          </label>
          <select
            id="remix-pick"
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-brand-400/60"
          >
            <option value="none">None (Original Style Only)</option>
            {REMIX_PRESETS.map((p, i) => (
              <option key={p.name} value={`preset:${i}`}>{p.name} (preset)</option>
            ))}
            {savedStyles.map((s) => (
              <option key={s.id} value={s.id}>{s.style_name} (saved)</option>
            ))}
          </select>
        </div>

        {remix && (
          <div>
            <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-brand-500/20 px-2.5 py-1 font-semibold text-brand-200">
                {100 - weight}% {analysis.style_name}
              </span>
              <span className="text-zinc-500">+</span>
              <span className="rounded-full bg-white/10 px-2.5 py-1 font-semibold text-zinc-200">
                {weight}% {remix.name}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={70}
              value={weight}
              aria-label="Blend ratio"
              onChange={(e) => setWeight(Number(e.target.value))}
              className="w-full accent-brand-500"
            />
          </div>
        )}
      </div>
    </div>
  );
}

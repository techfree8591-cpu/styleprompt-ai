import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Download, ImagePlus, Sparkles, X } from "lucide-react";
import { cn } from "../lib/utils";
import { fetchLimits, generateStyledImage } from "../lib/api";
import type { StyleAnalysis } from "../types";

const ASPECTS = ["1:1", "16:9", "9:16", "4:5"] as const;
type Aspect = (typeof ASPECTS)[number];

export function ImageGeneratorCard({ analysis, token }: { analysis: StyleAnalysis; token?: string }) {
  const [subjectText, setSubjectText] = useState("");
  const [aspect, setAspect] = useState<Aspect>("1:1");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // null = unknown/unlimited; number = free credits left today
  const [remaining, setRemaining] = useState<number | null>(null);
  const [limit, setLimit] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!token) return;
    fetchLimits(token)
      .then((l) => {
        if (l.unlimited || l.plan === "pro") return; // unlimited (pro/dev)
        setLimit(l.generations_limit ?? 2);
        setRemaining(Math.max(0, (l.generations_limit ?? 2) - (l.generations_used ?? 0)));
      })
      .catch(() => undefined);
  }, [token]);

  const outOfCredits = remaining !== null && remaining <= 0;

  const onFile = (f: File | null) => {
    setFile(f);
    setPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return f ? URL.createObjectURL(f) : null;
    });
  };

  const generate = async () => {
    setError(null);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("prompt", analysis.generated_prompt);
      fd.set("negative_prompt", analysis.negative_prompt || "");
      fd.set("aspect_ratio", aspect);
      fd.set("subject_text", subjectText.trim());
      if (file) fd.set("subject_image", file);
      const res = await generateStyledImage(fd, token);
      setResult(
        res.image_base64.startsWith("data:")
          ? res.image_base64
          : `data:${res.mime_type};base64,${res.image_base64}`,
      );
      if (limit !== null) setRemaining(res.generations_remaining);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate the image.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-brand-400/25 bg-black/30">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <ImagePlus className="size-4 text-brand-400" />
          <h4 className="text-sm font-semibold text-zinc-100">Create Image With This Style</h4>
        </div>
        <p className="text-xs text-zinc-400">
          {remaining === null
            ? "Free Studio Credits: daily limit applies"
            : `Free Studio Credits: ${remaining} / ${limit ?? 2} left today`}
        </p>
      </div>

      <div className="space-y-4 px-4 py-4">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-zinc-400">Subject</span>
          <input
            value={subjectText}
            onChange={(e) => setSubjectText(e.target.value)}
            placeholder="Describe your subject, e.g. 'matte black perfume bottle'…"
            className="min-h-11 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-brand-400/60"
          />
        </label>

        <div>
          <span className="mb-1.5 block text-xs font-medium text-zinc-400">Your photo / product (optional)</span>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            aria-label="Upload your photo or product"
            onChange={(e) => onFile(e.target.files?.[0] ?? null)}
          />
          {preview ? (
            <div className="relative w-36">
              <img src={preview} alt="Subject preview" className="aspect-square w-full rounded-xl border border-white/10 object-cover" />
              <button
                type="button"
                aria-label="Remove subject image"
                onClick={() => onFile(null)}
                className="absolute -right-2 -top-2 grid size-7 place-items-center rounded-full bg-zinc-800 text-zinc-200 transition hover:bg-zinc-700 active:scale-95"
              >
                <X className="size-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white/5 px-4 py-2 text-sm font-medium text-zinc-300 transition hover:bg-white/10 active:scale-95"
            >
              <ImagePlus className="size-4" /> Upload Your Photo / Product
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Aspect ratio">
          {ASPECTS.map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={aspect === a}
              onClick={() => setAspect(a)}
              className={cn(
                "min-h-9 rounded-full px-3.5 text-xs font-semibold transition-all active:scale-95",
                aspect === a ? "bg-brand-500/25 text-brand-200" : "bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-zinc-200",
              )}
            >
              {a}
            </button>
          ))}
        </div>

        {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}

        {outOfCredits ? (
          <Link
            to="/settings"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition hover:bg-white/15"
          >
            Upgrade to Pro for Unlimited
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => void generate()}
            disabled={busy}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-400 active:scale-95 disabled:opacity-60"
          >
            <Sparkles className="size-4" /> {busy ? "Generating… (this can take a moment)" : result ? "Regenerate" : "Generate Styled Image"}
          </button>
        )}

        {result && (
          <div className="space-y-3">
            <img src={result} alt="Generated with this style" className="w-full rounded-2xl border border-white/10 object-contain" />
            <a
              href={result}
              download="styled-image.png"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition hover:bg-white/15 active:scale-95"
            >
              <Download className="size-4" /> Download PNG
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

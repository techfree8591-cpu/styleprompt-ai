import { useState } from "react";
import { MessageSquare, X } from "lucide-react";
import { cn } from "../lib/utils";
import { useToast } from "../context/ToastContext";
import { submitFeedback } from "../lib/api";
import type { FeedbackPayload } from "../types";

const FEATURES: Array<{ value: FeedbackPayload["favorite_feature"]; label: string }> = [
  { value: "style_dna", label: "Style DNA" },
  { value: "model_prompts", label: "Model Prompts" },
  { value: "style_tuner", label: "Style Tuner/Remix" },
  { value: "batch_campaign", label: "Batch Campaign" },
  { value: "image_studio", label: "Image Studio" },
];

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "min-h-9 rounded-full px-3.5 text-xs font-semibold transition-all active:scale-95",
        active ? "bg-brand-500/25 text-brand-200" : "bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-zinc-200",
      )}
    >
      {children}
    </button>
  );
}

export function FeedbackWidget({ variant = "nav" }: { variant?: "nav" | "banner" }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [clarity, setClarity] = useState<number | null>(null);
  const [feature, setFeature] = useState<FeedbackPayload["favorite_feature"] | null>(null);
  const [pay, setPay] = useState<FeedbackPayload["would_pay_pro"] | null>(null);
  const [text, setText] = useState("");
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (clarity === null || feature === null || pay === null) return;
    setBusy(true);
    try {
      await submitFeedback({
        clarity_score: clarity,
        favorite_feature: feature,
        confusion_or_bug: text.trim(),
        would_pay_pro: pay,
        contact_optional: contact.trim(),
      });
      toast("Thank you! Your feedback was received.");
      setOpen(false);
    } catch {
      toast("Could not send feedback. Please try again.", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {variant === "banner" ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
          <p className="text-sm text-zinc-300">Tried it? Tell us what worked (30 seconds).</p>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-zinc-100 transition hover:bg-white/15 active:scale-95"
          >
            <MessageSquare className="size-3.5" /> Give Feedback
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium text-zinc-400 transition-all duration-200 hover:bg-white/5 hover:text-zinc-100"
        >
          <MessageSquare className="size-4.5 shrink-0" />
          <span>Give Feedback</span>
        </button>
      )}

      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Give feedback"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/10 bg-zinc-950 p-5 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-100">Give Feedback</h3>
              <button
                type="button"
                aria-label="Close feedback"
                onClick={() => setOpen(false)}
                className="grid size-9 place-items-center rounded-xl text-zinc-400 transition hover:bg-white/10 hover:text-white"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="space-y-4">
              <fieldset>
                <legend className="mb-1.5 text-xs font-medium text-zinc-300">
                  Did you understand what the app does within 30 seconds?
                </legend>
                <div className="flex gap-1.5" role="group" aria-label="Clarity score">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Pill key={n} active={clarity === n} onClick={() => setClarity(n)}>{n}</Pill>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-1.5 text-xs font-medium text-zinc-300">Which feature was most useful?</legend>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Favorite feature">
                  {FEATURES.map((f) => (
                    <Pill key={f.value} active={feature === f.value} onClick={() => setFeature(f.value)}>{f.label}</Pill>
                  ))}
                </div>
              </fieldset>

              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-zinc-300">What was confusing or missing? (optional)</span>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={3}
                  maxLength={1000}
                  className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-brand-400/60"
                />
              </label>

              <fieldset>
                <legend className="mb-1.5 text-xs font-medium text-zinc-300">
                  Would you pay ~$9–$12/mo for unlimited studio generations &amp; brand kits?
                </legend>
                <div className="flex gap-1.5" role="group" aria-label="Would pay for Pro">
                  {(["yes", "maybe", "no"] as const).map((v) => (
                    <Pill key={v} active={pay === v} onClick={() => setPay(v)}>
                      {v === "yes" ? "Yes" : v === "maybe" ? "Maybe" : "No"}
                    </Pill>
                  ))}
                </div>
              </fieldset>

              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-zinc-300">Handle / email (optional)</span>
                <input
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  maxLength={200}
                  placeholder="@yourhandle or you@example.com"
                  className="min-h-11 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-brand-400/60"
                />
              </label>

              <button
                type="button"
                onClick={() => void submit()}
                disabled={busy || clarity === null || feature === null || pay === null}
                className="min-h-11 w-full rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-400 active:scale-95 disabled:opacity-40"
              >
                {busy ? "Sending…" : "Send Feedback"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

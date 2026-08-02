import { cn } from "../lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <span className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-accent-500 shadow-lg shadow-brand-500/30">
        <svg viewBox="0 0 24 24" className="size-5 text-white" fill="currentColor" aria-hidden="true">
          <path d="M12 2c.7 3.2 2.1 4.9 5.3 5.6-3.2.7-4.6 2.4-5.3 5.6-.7-3.2-2.1-4.9-5.3-5.6C9.9 6.9 11.3 5.2 12 2z" />
          <circle cx="18.5" cy="15" r="1.8" opacity="0.85" />
        </svg>
      </span>
      <span className="text-lg font-bold tracking-tight">
        Style<span className="bg-gradient-to-r from-brand-400 to-accent-400 bg-clip-text text-transparent">Prompt</span> AI
      </span>
    </span>
  );
}

import type { ReactNode } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "../../lib/utils";

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "glass flex flex-col items-center justify-center gap-3 rounded-3xl px-8 py-14 text-center",
        className,
      )}
    >
      <div className="grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-600/30 to-accent-500/30 ring-1 ring-white/10">
        {icon ?? <Sparkles className="size-6 text-brand-300" />}
      </div>
      <div>
        <p className="text-base font-semibold text-zinc-100">{title}</p>
        {description && <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-400">{description}</p>}
      </div>
      {action}
    </div>
  );
}

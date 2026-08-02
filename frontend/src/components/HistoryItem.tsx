import { Clock, Heart } from "lucide-react";
import type { HistoryItem as HistoryItemType } from "../types";
import { cn, formatDate } from "../lib/utils";

interface HistoryItemProps {
  item: HistoryItemType;
  onToggleFavorite: (id: string, favorite: boolean) => void;
  onClick: () => void;
}

export function HistoryItem({ item, onToggleFavorite, onClick }: HistoryItemProps) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => e.key === "Enter" && onClick()}
      className="group flex cursor-pointer items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-3 transition-all duration-200 hover:border-brand-400/40 hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
    >
      {item.image_url ? (
        <img
          src={item.image_url}
          alt=""
          className="size-16 shrink-0 rounded-xl object-cover ring-1 ring-white/10"
          loading="lazy"
        />
      ) : (
        <div className="grid size-16 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-600/40 to-accent-500/40">
          <span className="font-mono text-xs text-brand-200">SP</span>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-zinc-100">{item.style_name}</p>
        <p className="mt-0.5 line-clamp-1 text-xs text-zinc-500">{item.style_summary}</p>
        <p className="mt-1.5 flex items-center gap-1 text-[11px] text-zinc-500">
          <Clock className="size-3" /> {formatDate(item.created_at)}
        </p>
      </div>
      <button
        type="button"
        aria-label={item.favorite ? "Remove from favorites" : "Add to favorites"}
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite(item.id, !item.favorite);
        }}
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-xl transition-all active:scale-90",
          item.favorite
            ? "bg-accent-500/20 text-accent-400"
            : "text-zinc-500 hover:bg-white/10 hover:text-zinc-200",
        )}
      >
        <Heart className={cn("size-4.5", item.favorite && "fill-current")} />
      </button>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, RefreshCw, Trash2, UploadCloud } from "lucide-react";
import { cn } from "../lib/utils";
import { formatBytes, isAcceptedImage, MAX_UPLOAD_BYTES, ACCEPTED_TYPES } from "../lib/image";
import { trackEvent } from "../lib/analytics";
import { useToast } from "../context/ToastContext";

interface UploadZoneProps {
  image: File | null;
  onSelect: (file: File) => void;
  onClear: () => void;
  busy?: boolean;
}

export function UploadZone({ image, onSelect, onClear, busy }: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (image) {
      const url = URL.createObjectURL(image);
      setPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreviewUrl(null);
  }, [image]);

  const accept = useCallback((file: File | undefined) => {
    if (!file) return;
    if (!isAcceptedImage(file)) {
      toast("Please choose a JPG, PNG, or WEBP image.", "error");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      toast(`File too large (max ${formatBytes(MAX_UPLOAD_BYTES)}).`, "error");
      return;
    }
    // Anonymous usage event — no file contents or names are sent.
    trackEvent("image_upload");
    onSelect(file);
  }, [onSelect, toast]);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      if (busy) return;
      accept(e.dataTransfer.files?.[0]);
    },
    [accept, busy],
  );

  return (
    <div className="w-full">
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_TYPES.join(",")}
        className="hidden"
        onChange={(e) => {
          accept(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {!image ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            "group relative w-full rounded-3xl border-2 border-dashed p-10 transition-all duration-300 sm:p-16",
            "flex flex-col items-center justify-center gap-4 text-center",
            dragging
              ? "border-brand-400 bg-brand-500/10 scale-[1.01]"
              : "border-white/15 bg-white/[0.03] hover:border-brand-400/60 hover:bg-white/[0.05]",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400",
          )}
        >
          <div className="grid size-16 place-items-center rounded-2xl bg-gradient-to-br from-brand-600/30 to-accent-500/30 ring-1 ring-white/10 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3">
            <UploadCloud className="size-8 text-brand-300" />
          </div>
          <div>
            <p className="text-lg font-semibold text-zinc-100">
              Drop a reference image here
            </p>
            <p className="mt-1 text-sm text-zinc-400">
              or <span className="font-semibold text-brand-300">browse files</span> — JPG, PNG, WEBP · max 10 MB
            </p>
          </div>
        </button>
      ) : (
        <div className="animate-fade-up relative overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04]">
          {previewUrl && (
            // eslint-disable-next-line jsx-a11y/alt-text
            <img
              src={previewUrl}
              alt="Reference"
              className="max-h-[420px] w-full object-contain"
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-black/40 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-zinc-100">{image.name}</p>
              <p className="text-xs text-zinc-400">{formatBytes(image.size)}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-brand-400/50 hover:text-white"
              >
                <RefreshCw className="size-3.5" /> Replace
              </button>
              <button
                type="button"
                onClick={onClear}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-semibold text-zinc-300 transition hover:border-rose-400/50 hover:text-rose-300"
              >
                <Trash2 className="size-3.5" /> Remove
              </button>
            </div>
          </div>
        </div>
      )}
      <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-zinc-500">
        <ImagePlus className="size-3.5" />
        Your image is compressed before upload and never used to reproduce the original subject.
      </p>
    </div>
  );
}

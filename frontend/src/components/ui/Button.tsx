import { forwardRef, useCallback, useState, type ButtonHTMLAttributes, type MouseEvent } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../../lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "outline" | "danger";
type Size = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

const variantClasses: Record<Variant, string> = {
  primary:
    "bg-gradient-to-r from-brand-600 to-accent-500 text-white shadow-lg shadow-brand-600/25 hover:from-brand-500 hover:to-accent-400 focus-visible:ring-brand-400",
  secondary:
    "bg-white/10 text-zinc-100 border border-white/10 hover:bg-white/15 focus-visible:ring-white/40",
  ghost: "text-zinc-300 hover:bg-white/10 hover:text-zinc-50 focus-visible:ring-white/40",
  outline:
    "border border-white/15 bg-transparent text-zinc-200 hover:border-brand-400/60 hover:text-white focus-visible:ring-brand-400",
  danger: "bg-rose-600/90 text-white hover:bg-rose-500 focus-visible:ring-rose-400",
};

const sizeClasses: Record<Size, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-xl",
  lg: "h-12 px-6 text-base gap-2 rounded-2xl",
  icon: "size-9 rounded-xl",
};

interface Ripple {
  x: number;
  y: number;
  size: number;
  id: number;
}

let rippleId = 0;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", loading, disabled, onClick, children, ...props }, ref) => {
    const [ripples, setRipples] = useState<Ripple[]>([]);

    const spawnRipple = useCallback((e: MouseEvent<HTMLButtonElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 1.1;
      const id = ++rippleId;
      setRipples((prev) => [
        ...prev,
        { id, x: e.clientX - rect.left - size / 2, y: e.clientY - rect.top - size / 2, size },
      ]);
      window.setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== id));
      }, 500);
    }, []);

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        onClick={(e) => {
          spawnRipple(e);
          onClick?.(e);
        }}
        className={cn(
          "relative inline-flex items-center justify-center overflow-hidden font-semibold transition-all duration-200",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950",
          "active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50",
          variantClasses[variant],
          sizeClasses[size],
          className,
        )}
        {...props}
      >
        {ripples.map((r) => (
          <span
            key={r.id}
            aria-hidden="true"
            className="animate-ripple pointer-events-none absolute rounded-full bg-white/25"
            style={{ left: r.x, top: r.y, width: r.size, height: r.size }}
          />
        ))}
        {loading && <Loader2 className="size-4 animate-spin" />}
        {children}
      </button>
    );
  },
);
Button.displayName = "Button";

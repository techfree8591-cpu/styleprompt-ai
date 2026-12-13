import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

/** Shown on protected pages for anonymous/guest sessions only. */
export function GuestBanner() {
  const { isAnonymous } = useAuth();
  if (!isAnonymous) return null;
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-xs text-zinc-400">
      <p>Guest session — data is saved on this device. Sign in to sync across devices.</p>
      <Link to="/auth" className="font-semibold text-brand-300 transition hover:text-brand-200">
        Sign in
      </Link>
    </div>
  );
}

import { createClient } from "@supabase/supabase-js";

const rawUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const rawAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/**
 * A value counts as "real" only when it looks like a genuine Supabase project
 * credential. Placeholder defaults (e.g. from .env.example) must NOT make the
 * app think Supabase is configured — otherwise auth calls silently target a
 * dead domain and users see raw network errors.
 */
function isRealSupabaseUrl(value: string | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (/YOUR-PROJECT|placeholder|example\.com/i.test(trimmed)) return false;
  // Supabase hosts projects at *.supabase.co (most regions) and *.supabase.in (India).
  return /^https:\/\/[a-z0-9-]+\.supabase\.(co|in)\/?$/i.test(trimmed);
}

function isRealAnonKey(value: string | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed === "eyJ..." || /placeholder|your-anon-key/i.test(trimmed)) return false;
  // Legacy JWT anon keys start with "eyJ"; current publishable keys start with "sb_publishable_".
  return trimmed.startsWith("eyJ") || trimmed.startsWith("sb_publishable_");
}

/**
 * In production, route Supabase calls through the same-origin Vercel proxy
 * (`/supabase/*`) so networks blocking `*.supabase.co` at DNS level still work.
 * Local dev keeps the direct project URL.
 */
export function resolveSupabaseUrl(
  raw: string | undefined,
  isProd: boolean,
  origin: string,
): string {
  const trimmed = raw?.trim() ?? "";
  if (!isProd) return isRealSupabaseUrl(raw) ? trimmed : "https://placeholder.supabase.co";
  if (isRealSupabaseUrl(raw) || !trimmed) return `${origin}/supabase`;
  return trimmed;
}

const resolvedUrl = resolveSupabaseUrl(
  rawUrl,
  import.meta.env.PROD,
  typeof window !== "undefined" ? window.location.origin : "",
);

export const isSupabaseConfigured =
  isRealAnonKey(rawAnonKey) &&
  (isRealSupabaseUrl(rawUrl) || (import.meta.env.PROD && !(rawUrl?.trim() ?? "")));

/**
 * Email-verification gate.
 *
 * During development we skip the mandatory confirm-your-email flow so testers
 * can register and sign in immediately (the dev backend accepts any bearer
 * token). Flip this to `true` — or set VITE_REQUIRE_EMAIL_VERIFICATION=true —
 * in production, where confirmed accounts are required before signing in.
 */
export const REQUIRE_EMAIL_VERIFICATION = import.meta.env.VITE_REQUIRE_EMAIL_VERIFICATION === "true";

export const supabase = createClient(
  resolvedUrl,
  isRealAnonKey(rawAnonKey) ? rawAnonKey : "placeholder-anon-key",
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  },
);

/**
 * Read the project's auth settings (provider toggles) from the public
 * `/auth/v1/settings` endpoint. Used to decide which sign-in options to show.
 * Returns null when Supabase isn't configured or the call fails.
 */
export async function fetchAuthSettings(): Promise<{ googleEnabled: boolean } | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const res = await fetch(`${resolvedUrl}/auth/v1/settings`, {
      headers: { apikey: rawAnonKey as string },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { external?: { google?: boolean } };
    return { googleEnabled: Boolean(data.external?.google) };
  } catch {
    return null;
  }
}

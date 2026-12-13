import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase, isSupabaseConfigured, fetchAuthSettings, REQUIRE_EMAIL_VERIFICATION } from "../lib/supabase";
import { fetchProfile, updateProfile } from "../lib/api";
import { trackEvent } from "../lib/analytics";
import type { Profile } from "../types";

interface AuthResult {
  error?: string;
  needsEmailVerification?: boolean;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  configured: boolean;
  googleEnabled: boolean;
  isAnonymous: boolean;
  profile: Profile | null;
  refreshProfile: () => Promise<void>;
  saveProfile: (patch: Partial<Profile>) => Promise<{ error?: string }>;
  signInWithEmail: (email: string, password: string) => Promise<AuthResult>;
  signUp: (email: string, password: string) => Promise<AuthResult>;
  signInWithGoogle: () => Promise<AuthResult>;
  signInAsGuest: () => Promise<AuthResult>;
  resetPasswordForEmail: (email: string) => Promise<AuthResult>;
  updatePassword: (password: string) => Promise<AuthResult>;
  resendVerificationEmail: (email: string) => Promise<AuthResult>;
  migrateGuestHistory: (items: unknown[]) => Promise<number>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const NOT_CONFIGURED_MESSAGE =
  "Sign-in isn't available right now. Please try again shortly.";

/**
 * Map common Supabase auth errors to friendly, human-readable messages
 * instead of surfacing raw API errors.
 */
export function friendlyAuthError(message: string | null | undefined): string | undefined {
  if (!message) return undefined;
  const m = message.toLowerCase();
  if (m.includes("only request this after") || m.includes("429") || m.includes("rate limit") || m.includes("too many requests")) {
    return "For security purposes, please wait about 60 seconds before trying again. If you already created an account, switch to Sign in below.";
  }
  if (m.includes("invalid login credentials")) return "Incorrect email or password. Please try again.";
  if (m.includes("email not confirmed"))
    return "Please confirm your email first — check your inbox for the verification link.";
  if (m.includes("user already registered") || m.includes("already exists") || m.includes("already been registered"))
    return "An account with this email already exists. Switch to Sign in below — no need to sign up again.";
  if (m.includes("password should be at least"))
    return "Password must be at least 6 characters long.";
  if (m.includes("email address is invalid")) return "That email address doesn't look valid.";
  if (m.includes("provider is not enabled"))
    return "Google sign-in isn't enabled on this project yet. Try email instead.";
  if (m.includes("already confirmed") || m.includes("already verified"))
    return "Your email is already verified — you can sign in now.";
  if (m.includes("network") || m.includes("fetch") || m.includes("failed to fetch"))
    return "Couldn't reach the Supabase server. Check your connection and try again.";
  return message;
}

/** Token the local backend accepts in dev mode (any Bearer token works there). */
const DEV_TOKEN = "dev-local-token";
/** Persisted dev/guest session so a refresh keeps you signed in locally. */
const DEV_SESSION_KEY = "styleprompt:dev-session";

function createDevSession(anonymous: boolean): Session {
  const now = new Date();
  const user: User = {
    id: anonymous ? "guest-user" : "dev-user",
    aud: "authenticated",
    role: "authenticated",
    email: anonymous ? "guest@local.test" : "dev@local.test",
    email_confirmed_at: now.toISOString(),
    app_metadata: {},
    user_metadata: {},
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
    is_anonymous: anonymous,
  };
  return {
    access_token: DEV_TOKEN,
    refresh_token: "dev-refresh",
    expires_in: 60 * 60 * 24 * 30,
    expires_at: Math.floor(now.getTime() / 1000) + 60 * 60 * 24 * 30,
    token_type: "bearer",
    user,
  };
}

function readDevSession(): Session | null {
  try {
    const raw = localStorage.getItem(DEV_SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() =>
    isSupabaseConfigured ? null : readDevSession(),
  );
  const [loading, setLoading] = useState(true);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);

  // Supabase: restore + listen for auth changes. Local dev: restore persisted session.
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setLoading(false);
    });
    // Only surface Google sign-in once the project actually enables the provider.
    void fetchAuthSettings().then((s) => setGoogleEnabled(s?.googleEnabled ?? false));
    return () => sub.subscription.unsubscribe();
  }, []);

  // Load the profile whenever a session appears (including dev/guest mode).
  useEffect(() => {
    if (!session) {
      setProfile(null);
      return;
    }
    if (!isSupabaseConfigured) {
      // Dev/guest mode: keep a lightweight local profile shell.
      const email = session.user.email ?? "";
      setProfile({
        display_name: session.user.is_anonymous ? "Guest" : email.split("@")[0] ?? "User",
        username: "",
        email,
        avatar_url: "",
        country: "",
        language: localStorage.getItem("styleprompt:language") ?? "en",
        gender: "",
        bio: "",
      });
      return;
    }
    void fetchProfile(session.access_token)
      .then(setProfile)
      .catch(() => setProfile(null));
  }, [session]);

  const persistDevSession = useCallback((s: Session | null) => {
    if (s) localStorage.setItem(DEV_SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(DEV_SESSION_KEY);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    if (!isSupabaseConfigured) return { error: NOT_CONFIGURED_MESSAGE };
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        // Credentials were right but the account hasn't confirmed its email yet.
        if (/email not confirmed/i.test(error.message)) {
          // Dev mode: verification is disabled, so let the user straight in.
          if (!REQUIRE_EMAIL_VERIFICATION) return {};
          // Signal the caller to route to the verify screen (with resend).
          return { needsEmailVerification: true };
        }
        return { error: friendlyAuthError(error.message) };
      }
      return {};
    } catch (err) {
      return { error: friendlyAuthError(err instanceof Error ? err.message : undefined) ?? "Sign-in failed." };
    }
  }, []);

  const signUp = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    if (!isSupabaseConfigured) return { error: NOT_CONFIGURED_MESSAGE };
    try {
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) return { error: friendlyAuthError(error.message) };
      // Registration succeeded (may still need email verification).
      trackEvent("signup", { method: "email" });
      // When the project requires email confirmation the session is null until
      // verified. In dev, verification is disabled so a missing session just
      // means the user signs in normally (they were auto-confirmed).
      if (REQUIRE_EMAIL_VERIFICATION) return { needsEmailVerification: !data.session };
      // Confirm-email OFF: signUp returns an immediate session and the user
      // is routed straight into the app by AuthPage's user check.
      if (!data.session) return { error: "Sign-up did not create a session. Try signing in instead." };
      return {};
    } catch (err) {
      return { error: friendlyAuthError(err instanceof Error ? err.message : undefined) ?? "Registration failed." };
    }
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<AuthResult> => {
    if (!isSupabaseConfigured) return { error: NOT_CONFIGURED_MESSAGE };
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin },
      });
      return { error: friendlyAuthError(error?.message) };
    } catch (err) {
      return { error: friendlyAuthError(err instanceof Error ? err.message : undefined) ?? "Google sign-in failed." };
    }
  }, []);

  const signInAsGuest = useCallback(async (): Promise<AuthResult> => {
    // Explicit "Continue as guest" — always available, works in both modes.
    trackEvent("guest_session");
    if (!isSupabaseConfigured) {
      const s = createDevSession(true);
      setSession(s);
      persistDevSession(s);
      return {};
    }
    try {
      const { data, error } = await supabase.auth.signInAnonymously();
      if (!error && data.session) {
        setSession(data.session);
        return {};
      }
      // Anonymous sign-ins may be disabled in the dashboard — fall back to the
      // local guest session so "Continue as guest" still works.
      const s = createDevSession(true);
      setSession(s);
      persistDevSession(s);
      return {};
    } catch {
      const s = createDevSession(true);
      setSession(s);
      persistDevSession(s);
      return {};
    }
  }, [persistDevSession]);

  const resetPasswordForEmail = useCallback(async (email: string): Promise<AuthResult> => {
    if (!isSupabaseConfigured) return { error: NOT_CONFIGURED_MESSAGE };
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth`,
      });
      return { error: friendlyAuthError(error?.message) };
    } catch (err) {
      return { error: friendlyAuthError(err instanceof Error ? err.message : undefined) ?? "Could not send reset link." };
    }
  }, []);

  const updatePassword = useCallback(async (password: string): Promise<AuthResult> => {
    if (!isSupabaseConfigured) return { error: NOT_CONFIGURED_MESSAGE };
    try {
      const { error } = await supabase.auth.updateUser({ password });
      return { error: friendlyAuthError(error?.message) };
    } catch (err) {
      return { error: friendlyAuthError(err instanceof Error ? err.message : undefined) ?? "Could not update password." };
    }
  }, []);

  const resendVerificationEmail = useCallback(async (email: string): Promise<AuthResult> => {
    if (!isSupabaseConfigured) return { error: NOT_CONFIGURED_MESSAGE };
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
      });
      if (error) return { error: friendlyAuthError(error.message) };
      // A verification is still pending after resending — keep the banner alive.
      return { needsEmailVerification: true };
    } catch (err) {
      return { error: friendlyAuthError(err instanceof Error ? err.message : undefined) ?? "Could not resend verification." };
    }
  }, []);

  const refreshProfile = useCallback(async (): Promise<void> => {
    if (!session || !isSupabaseConfigured) return;
    try {
      setProfile(await fetchProfile(session.access_token));
    } catch {
      /* keep current profile */
    }
  }, [session]);

  const saveProfile = useCallback(
    async (patch: Partial<Profile>): Promise<{ error?: string }> => {
      if (!session) return { error: "Not signed in." };
      if (!isSupabaseConfigured) {
        setProfile((p) => (p ? { ...p, ...patch } : p));
        return {};
      }
      try {
        const updated = await updateProfile(session.access_token, patch);
        setProfile(updated);
        return {};
      } catch (err) {
        return { error: err instanceof Error ? err.message : "Could not save profile." };
      }
    },
    [session],
  );

  const migrateGuestHistory = useCallback(async (items: unknown[]): Promise<number> => {
    if (!isSupabaseConfigured || items.length === 0) return 0;
    const current = (await supabase.auth.getSession()).data.session;
    if (!current) return 0;
    const res = await fetch("/api/analyses/import", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${current.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ items }),
    });
    if (!res.ok) return 0;
    const body = (await res.json()) as { imported: number };
    return body.imported;
  }, []);

  const signOut = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setSession(null);
      persistDevSession(null);
      setProfile(null);
      return;
    }
    await supabase.auth.signOut();
  }, [persistDevSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      session,
      loading,
      configured: isSupabaseConfigured,
      googleEnabled,
      isAnonymous: session?.user?.is_anonymous ?? false,
      profile,
      refreshProfile,
      saveProfile,
      signInWithEmail,
      signUp,
      signInWithGoogle,
      signInAsGuest,
      resetPasswordForEmail,
      updatePassword,
      resendVerificationEmail,
      migrateGuestHistory,
      signOut,
    }),
    [
      session,
      loading,
      googleEnabled,
      profile,
      refreshProfile,
      saveProfile,
      signInWithEmail,
      signUp,
      signInWithGoogle,
      signInAsGuest,
      resetPasswordForEmail,
      updatePassword,
      resendVerificationEmail,
      migrateGuestHistory,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

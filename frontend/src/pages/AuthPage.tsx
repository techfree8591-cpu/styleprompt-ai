import { useCallback, useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ArrowRight, CheckCircle2, KeyRound, Mail, MailCheck, ShieldCheck, Sparkles, UserPlus } from "lucide-react";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Spinner } from "../components/ui/Spinner";
import { Logo } from "../components/Logo";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../i18n/I18nContext";
import { useLocalHistory } from "../hooks/useLocalHistory";

type Mode = "signin" | "signup" | "forgot" | "reset" | "verify";

export function AuthPage() {
  const {
    user,
    loading,
    signInWithEmail,
    signUp,
    signInWithGoogle,
    signInAsGuest,
    resetPasswordForEmail,
    updatePassword,
    resendVerificationEmail,
    migrateGuestHistory,
    googleEnabled,
  } = useAuth();
  const { t } = useI18n();
  const { items: localItems, clear } = useLocalHistory();
  const navigate = useNavigate();

  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState("");

  useEffect(() => {
    document.title = "Welcome — StylePrompt AI";
    const expired = sessionStorage.getItem("styleprompt:auth-expired");
    if (expired) {
      sessionStorage.removeItem("styleprompt:auth-expired");
      setError(expired);
    }
    if (window.location.hash.includes("type=recovery") || window.location.hash.includes("access_token")) {
      setMode("reset");
    }
  }, []);

  const migrateGuests = useCallback(async () => {
    if (localItems.length === 0) return;
    const imported = await migrateGuestHistory(localItems);
    if (imported > 0) {
      setNotice(`${imported} guest analysis${imported === 1 ? "" : "es"} imported to your account.`);
      clear();
    }
  }, [localItems, migrateGuestHistory, clear]);

  const run = async (
    fn: () => Promise<{ error?: string; needsEmailVerification?: boolean }>,
    onSuccess?: (res: { error?: string; needsEmailVerification?: boolean }) => void,
  ) => {
    setError(null);
    setNotice(null);
    setSubmitting(true);
    const res = await fn();
    setSubmitting(false);
    if (res.error) setError(res.error);
    else {
      setNeedsVerification(Boolean(res.needsEmailVerification));
      onSuccess?.(res);
    }
  };

  const submit = () => {
    if (submitting) return; // prevent double-submit (Supabase cooldown)
    if (mode === "forgot") {
      if (!email) return setError("Please enter your email.");
      void run(() => resetPasswordForEmail(email), () =>
        setNotice("If that email exists, we've sent a password reset link."),
      );
      return;
    }
    if (mode === "reset") {
      if (!password || password.length < 6) return setError("Password must be at least 6 characters.");
      void run(() => updatePassword(password), () => {
        setMode("signin");
        setNotice("Password updated — sign in with your new password.");
      });
      return;
    }
    if (!email || !password) return setError("Please enter an email and password.");
    if (mode === "signup") {
      void run(() => signUp(email, password), (res) => {
        // Only show the verify screen when a confirmation is actually pending;
        // with auto-confirm enabled a session is returned and the user goes straight in.
        if (res.needsEmailVerification) {
          setRegisteredEmail(email);
          setMode("verify");
        }
      });
    } else {
      void run(() => signInWithEmail(email, password), (res) => {
        // Unverified account: send the user to the verify screen (with resend)
        // so they can confirm their email, then sign in.
        if (res.needsEmailVerification) {
          setRegisteredEmail(email);
          setMode("verify");
          return;
        }
        void migrateGuests();
      });
    }
  };

  if (loading) {
    return (
      <div className="bg-ambient grid min-h-screen place-items-center">
        <Spinner className="size-8" />
      </div>
    );
  }

  if (user && mode !== "reset") {
    return <Navigate to="/" replace />;
  }

  const titleFor: Record<Mode, string> = {
    signin: t("auth.welcomeBack"),
    signup: t("auth.createAccount"),
    forgot: t("auth.resetPassword"),                    reset: t("auth.resetPassword"),
    verify: t("auth.checkYourEmail"),
  };

  return (
    <div className="bg-ambient min-h-screen">
      <div className="mx-auto grid min-h-screen w-full max-w-6xl grid-cols-1 md:grid-cols-2">
        {/* Brand panel */}
        <div className="relative flex flex-col justify-between overflow-hidden p-8 sm:p-12">
          <div className="absolute -left-24 top-16 size-72 rounded-full bg-brand-600/25 blur-3xl" />
          <div className="absolute -right-16 bottom-10 size-80 rounded-full bg-accent-500/20 blur-3xl" />
          <div className="relative">
            <Logo />
          </div>
          <div className="relative max-w-md space-y-6">
            <h1 className="text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl">
              {t("auth.welcomeBack")} —{" "}
              <span className="bg-gradient-to-r from-brand-400 to-accent-400 bg-clip-text text-transparent">
                {t("auth.createAccount")}
              </span>
            </h1>
            <p className="text-base text-zinc-400">{t("auth.signUpSubtitle")}</p>
            <ul className="space-y-3 text-sm text-zinc-300">
              <li className="flex items-center gap-3">
                <span className="grid size-8 place-items-center rounded-xl bg-brand-500/15 text-brand-300">
                  <Sparkles className="size-4" />
                </span>
                {t("auth.noAccountNeeded")}
              </li>
              <li className="flex items-center gap-3">
                <span className="grid size-8 place-items-center rounded-xl bg-accent-500/15 text-accent-300">
                  <ShieldCheck className="size-4" />
                </span>
                {t("auth.guestModeHint")}
              </li>
              <li className="flex items-center gap-3">
                <span className="grid size-8 place-items-center rounded-xl bg-emerald-500/15 text-emerald-300">
                  <UserPlus className="size-4" />
                </span>
                {t("auth.freeTierDaily")}
              </li>
            </ul>
          </div>
          <p className="relative mt-10 text-xs text-zinc-600">© {new Date().getFullYear()} StylePrompt AI</p>
        </div>

        {/* Form panel */}
        <div className="flex items-center justify-center p-6 sm:p-10">
          <Card className="w-full max-w-md p-7 sm:p-9">
            <h2 className="text-2xl font-extrabold tracking-tight">{titleFor[mode]}</h2>
            <p className="mt-1 text-sm text-zinc-500">
              {mode === "signin" && t("auth.signInSubtitle")}
              {mode === "signup" && t("auth.signUpSubtitle")}
              {mode === "forgot" && t("auth.forgotSubtitle")}
              {mode === "reset" && t("auth.resetSubtitle")}
              {mode === "verify" && t("auth.verifySubtitle")}
            </p>

            {error && (
              <div className="mt-4 rounded-xl border border-rose-400/30 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
                {error}
                {mode === "signup" && /already exists|already registered/i.test(error) && (
                  <button
                    type="button"
                    className="ml-2 font-semibold text-rose-100 underline-offset-2 hover:underline"
                    onClick={() => {
                      setError(null);
                      setMode("signin");
                    }}
                  >
                    Switch to Sign in
                  </button>
                )}
              </div>
            )}
            {notice && (
              <div className="mt-4 rounded-xl border border-emerald-400/30 bg-emerald-950/60 px-4 py-3 text-sm text-emerald-200">
                <CheckCircle2 className="mr-1.5 inline size-4" />
                {notice}
              </div>
            )}

            <div className="mt-6 space-y-4">
              {mode === "verify" && (
                <div className="flex flex-col items-center text-center">
                  <div className="grid size-16 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-300">
                    <MailCheck className="size-8" />
                  </div>
                  <p className="mt-4 text-sm text-zinc-300">
                    A confirmation link was sent to{" "}
                    <span className="font-semibold text-zinc-100">{registeredEmail || email}</span>
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-500">
                    Open the email and click <span className="text-zinc-300">Confirm your email</span> to activate
                    your account. Once verified, sign in below. Didn't get it? Resend below.
                  </p>
                  <div className="mt-5 w-full space-y-3">
                    <Button
                      variant="outline"
                      size="lg"
                      className="w-full"
                      loading={submitting}
                      onClick={() =>
                        run(() => resendVerificationEmail(registeredEmail || email), () =>
                          setNotice("Verification email sent — check your inbox."),
                        )
                      }
                    >
                      <Mail className="size-4" /> {t("auth.resendEmail")}
                    </Button>
                    <Button
                      size="lg"
                      className="w-full"
                      onClick={() => {
                        setRegisteredEmail("");
                        setMode("signin");
                      }}
                    >
                      {t("auth.goToSignIn")} <ArrowRight className="size-4" />
                    </Button>
                  </div>
                </div>
              )}

              {mode !== "verify" && mode !== "reset" && (
                <div>
                  <label htmlFor="email" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                    {t("auth.email")}
                  </label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && submit()}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-brand-400 focus:ring-2 focus:ring-brand-400/30"
                  />
                </div>
              )}

              {mode !== "verify" && mode !== "forgot" && (
                <div>
                  <label htmlFor="password" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                    {t("auth.password")}
                  </label>
                  <input
                    id="password"
                    type="password"
                    autoComplete={mode === "reset" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && submit()}
                    placeholder={mode === "reset" ? t("auth.newPassword") : "••••••••"}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-brand-400 focus:ring-2 focus:ring-brand-400/30"
                  />
                </div>
              )}

              {needsVerification && mode === "signin" && (
                <div className="rounded-xl border border-amber-400/25 bg-amber-950/50 px-4 py-3 text-xs text-amber-200">                      {t("auth.verifyEmailNotice")}
                      <button
                        type="button"
                        className="ml-2 font-semibold text-amber-100 underline-offset-2 hover:underline"
                        onClick={() => run(() => resendVerificationEmail(email))}
                      >
                        {t("auth.resendEmail")}
                      </button>
                </div>
              )}

              {mode !== "verify" && (
                <Button className="w-full" size="lg" loading={submitting} onClick={submit}>
                  {mode === "signin" && t("auth.signIn")}
                  {mode === "signup" && t("auth.signUp")}                    {mode === "forgot" && t("auth.sendResetLink")}
                    {mode === "reset" && t("auth.updatePassword")}
                  {!submitting && <ArrowRight className="size-4" />}
                </Button>
              )}

              {mode === "signin" && (
                <button
                  type="button"
                  onClick={() => setMode("forgot")}
                  className="text-xs font-medium text-zinc-400 transition hover:text-brand-300"
                >
                  {t("auth.forgotPassword")}
                </button>
              )}

              {(mode === "signin" || mode === "signup") && (
                <>
                  {googleEnabled && (
                    <>
                      <div className="flex items-center gap-3">
                        <div className="h-px flex-1 bg-white/10" />
                        <span className="text-xs text-zinc-500">{t("auth.or")}</span>
                        <div className="h-px flex-1 bg-white/10" />
                      </div>

                      <Button
                        variant="outline"
                        size="lg"
                        className="w-full"
                        loading={submitting}
                        onClick={() => run(signInWithGoogle, () => void migrateGuests())}
                      >
                        <svg className="size-4" viewBox="0 0 24 24" aria-hidden="true">
                          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
                          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
                          <path fill="#FBBC05" d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.1V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z" />
                          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
                        </svg>
                        {t("auth.continueWithGoogle")}
                      </Button>
                    </>
                  )}

                  <div className="relative my-1 flex items-center gap-3">
                    <div className="h-px flex-1 bg-white/10" />
                    <span className="text-xs text-zinc-500">{t("auth.noAccountNeeded")}</span>
                    <div className="h-px flex-1 bg-white/10" />
                  </div>

                  <Button
                    variant="ghost"
                    size="lg"
                    className="w-full"
                    disabled={submitting}
                    onClick={() => run(signInAsGuest, () => navigate("/"))}
                  >
                    <KeyRound className="size-4" />
                    {t("auth.continueAsGuest")}
                  </Button>
                  <p className="text-center text-[11px] text-zinc-600">{t("auth.guestModeHint")}</p>
                </>
              )}

              <p className="pt-2 text-center text-sm text-zinc-400">
                {mode === "signin" && (
                  <>
                    {t("auth.newHere")}{" "}
                    <button
                      type="button"
                      className="font-semibold text-brand-300 hover:underline"
                      onClick={() => setMode("signup")}
                    >
                      {t("auth.createAccountLink")}
                    </button>
                  </>
                )}
                {mode === "signup" && (
                  <>
                    {t("auth.alreadyHaveAccount")}{" "}
                    <button
                      type="button"
                      className="font-semibold text-brand-300 hover:underline"
                      onClick={() => setMode("signin")}
                    >
                      {t("auth.signInLink")}
                    </button>
                  </>
                )}
                {(mode === "forgot" || mode === "reset") && (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-semibold text-brand-300 hover:underline"
                    onClick={() => setMode("signin")}
                  >
                    <Mail className="size-3.5" /> {t("auth.backToSignIn")}
                  </button>
                )}
              </p>


            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

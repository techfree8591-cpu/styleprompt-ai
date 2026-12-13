import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell,
  ChevronRight,
  Crown,
  Download,
  EyeOff,
  Globe,
  Info,
  Languages,
  Lock,
  LogOut,
  Moon,
  Palette,
  ShieldCheck,
  Trash2,
  User,
  UserCircle,
  CreditCard,
} from "lucide-react";
import { Card } from "../components/ui/Card";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { ThemeToggle } from "../components/ThemeToggle";
import { GuestBanner } from "../components/GuestBanner";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../i18n/I18nContext";
import { useLocalHistory } from "../hooks/useLocalHistory";
import { fetchHistory, fetchLimits } from "../lib/api";
import { trackEvent } from "../lib/analytics";
import { COUNTRIES, detectCountry } from "../lib/countries";
import { initials, cn, interp } from "../lib/utils";
import type { Limits } from "../types";

const NOTIF_KEY = "styleprompt:notifications";

type Section =
  | "account"
  | "appearance"
  | "language"
  | "notifications"
  | "privacy"
  | "security"
  | "subscription"
  | "export"
  | "delete"
  | "about";

const SECTIONS: { id: Section; labelKey: string; icon: typeof User }[] = [
  { id: "account", labelKey: "settings.account", icon: UserCircle },
  { id: "appearance", labelKey: "settings.appearance", icon: Palette },
  { id: "language", labelKey: "settings.language", icon: Languages },
  { id: "notifications", labelKey: "settings.notifications", icon: Bell },
  { id: "privacy", labelKey: "settings.privacy", icon: EyeOff },
  { id: "security", labelKey: "settings.security", icon: Lock },
  { id: "subscription", labelKey: "settings.subscription", icon: CreditCard },
  { id: "export", labelKey: "settings.exportData", icon: Download },
  { id: "delete", labelKey: "settings.deleteAccount", icon: Trash2 },
  { id: "about", labelKey: "settings.about", icon: Info },
];

export function SettingsPage() {
  const { user, isAnonymous, signOut, session, profile, saveProfile, configured } = useAuth();
  const { t, lang, setLang, languages } = useI18n();
  const navigate = useNavigate();
  const { clear } = useLocalHistory();
  const [limits, setLimits] = useState<Limits | null>(null);
  const [section, setSection] = useState<Section>("account");
  const [notifications, setNotifications] = useState(() => localStorage.getItem(NOTIF_KEY) !== "off");
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const countryDetected = useRef(false);
  const [draft, setDraft] = useState({
    display_name: "",
    username: "",
    email: "",
    country: "",
    language: "",
    age: "",
    gender: "",
    bio: "",
  });

  useEffect(() => {
    document.title = "Settings — StylePrompt AI";
  }, []);

  useEffect(() => {
    if (profile) {
      setDraft({
        display_name: profile.display_name ?? "",
        username: profile.username ?? "",
        email: profile.email ?? "",
        country: profile.country ?? "",
        language: profile.language ?? "",
        age: profile.age ? String(profile.age) : "",
        gender: profile.gender ?? "",
        bio: profile.bio ?? "",
      });
      // Auto-detect the country on the first visit (only when nothing is saved yet).
      if (!profile.country && !countryDetected.current) {
        countryDetected.current = true;
        const detected = detectCountry();
        if (detected) setDraft((d) => (d.country ? d : { ...d, country: detected }));
      }
    }
  }, [profile]);

  const load = useCallback(async () => {
    if (session) {
      try {
        setLimits(await fetchLimits(session.access_token));
      } catch {
        setLimits(null);
      }
    }
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  const usedPct = limits && !limits.unlimited ? Math.min(100, (limits.used_today / limits.daily_limit) * 100) : 0;

  const exportData = useCallback(async () => {
    if (!session) return;
    // Anonymous usage event — no profile data is sent.
    trackEvent("export", { kind: "data", format: "json" });
    try {
      const history = await fetchHistory(session.access_token);
      const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), analyses: history }, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `styleprompt-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
  }, [session]);

  const onSaveProfile = useCallback(async () => {
    setSaving(true);
    const result = await saveProfile({
      display_name: draft.display_name,
      username: draft.username,
      country: draft.country,
      language: draft.language || lang,
      age: draft.age ? Number(draft.age) : undefined,
      gender: draft.gender,
      bio: draft.bio,
    });
    setSaving(false);
    if (!result.error) {
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 1800);
    }
  }, [draft, lang, saveProfile]);

  const onDeleteAccount = useCallback(async () => {
    if (!window.confirm(t("settings.deleteLocalDataConfirm"))) return;
    setDeleting(true);
    clear();
    await signOut();
    navigate("/auth");
  }, [t, clear, signOut, navigate]);

  const sectionNav = useMemo(
    () => (
      <nav aria-label="Settings sections" className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
        {SECTIONS.map(({ id, labelKey, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={cn(
              "flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2 text-sm font-medium transition-all duration-200",
              section === id
                ? "bg-gradient-to-r from-brand-600/90 to-accent-500/90 text-white shadow-lg shadow-brand-600/20"
                : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100",
            )}
          >
            <Icon className="size-4" />
            <span>{t(labelKey)}</span>
          </button>
        ))}
      </nav>
    ),
    [section, t],
  );

  return (
    <div className="animate-fade-up mx-auto max-w-5xl">
      <GuestBanner />
      <header className="mb-6">
        <h1 className="text-3xl font-extrabold tracking-tight">{t("settings.title")}</h1>
        <p className="mt-1 text-sm text-zinc-400">{t("settings.subtitle")}</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        {sectionNav}

        <div className="min-w-0 space-y-5">
          {/* ---------- Account ---------- */}
          {section === "account" && (
            <>
              <Card className="flex items-center gap-4 p-5">
                <div className="grid size-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-accent-500 text-xl font-bold text-white">
                  {profile?.avatar_url ? (
                    <img src={profile.avatar_url} alt="" className="size-16 rounded-2xl object-cover" />
                  ) : (
                    initials(profile?.display_name || user?.email)
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-semibold text-zinc-100">
                    <User className="size-4 text-zinc-500" />
                    {profile?.display_name || (isAnonymous ? t("settings.guest") : user?.email ?? t("settings.account"))}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-zinc-500">
                    {isAnonymous ? t("settings.guestSession") : profile?.email || user?.email || t("settings.signedIn")}
                  </p>
                </div>
                <Badge className={isAnonymous ? "" : "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"}>
                  {isAnonymous ? t("settings.guest") : t("settings.authenticated")}
                </Badge>
              </Card>

              <Card className="p-5">
                <h3 className="mb-4 text-sm font-semibold text-zinc-100">{t("settings.profile")}</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-400">{t("settings.displayName")}</label>
                    <input
                      value={draft.display_name}
                      onChange={(e) => setDraft((d) => ({ ...d, display_name: e.target.value }))}
                      placeholder="Ada Lovelace"
                      className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-brand-400/60"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-400">{t("settings.username")}</label>
                    <input
                      value={draft.username}
                      onChange={(e) => setDraft((d) => ({ ...d, username: e.target.value }))}
                      placeholder="ada"
                      className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-brand-400/60"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-400">{t("settings.emailLabel")}</label>
                    <input
                      value={draft.email}
                      onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
                      placeholder="you@example.com"
                      disabled={!isAnonymous && Boolean(configured)}
                      className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-brand-400/60 disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-400">{t("settings.country")}</label>
                    <select
                      value={draft.country}
                      onChange={(e) => setDraft((d) => ({ ...d, country: e.target.value }))}
                      aria-label={t("settings.country")}
                      className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-zinc-100 outline-none transition focus:border-brand-400/60"
                    >
                      <option value="">{t("settings.selectCountry")}</option>
                      {COUNTRIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-400">{t("settings.preferredLanguage")}</label>
                    <select
                      value={lang}
                      onChange={(e) => {
                        const code = e.target.value as (typeof languages)[number]["code"];
                        setLang(code);
                        setDraft((d) => ({ ...d, language: code }));
                      }}
                      aria-label={t("settings.preferredLanguage")}
                      className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-zinc-100 outline-none transition focus:border-brand-400/60"
                    >
                      {languages.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-400">{t("settings.ageOptional")}</label>
                    <input
                      type="number"
                      min={0}
                      max={130}
                      value={draft.age}
                      onChange={(e) => setDraft((d) => ({ ...d, age: e.target.value }))}
                      placeholder="30"
                      className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-brand-400/60"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-400">{t("settings.genderOptional")}</label>
                    <select
                      value={draft.gender}
                      onChange={(e) => setDraft((d) => ({ ...d, gender: e.target.value }))}
                      aria-label={t("settings.genderOptional")}
                      className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-zinc-100 outline-none transition focus:border-brand-400/60"
                    >
                      <option value="">{t("settings.preferNotToSay")}</option>
                      <option value="female">{t("settings.female")}</option>
                      <option value="male">{t("settings.male")}</option>
                      <option value="nonbinary">{t("settings.nonbinary")}</option>
                      <option value="other">{t("settings.other")}</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-400">{t("settings.bioOptional")}</label>
                    <textarea
                      rows={3}
                      value={draft.bio}
                      onChange={(e) => setDraft((d) => ({ ...d, bio: e.target.value }))}
                      placeholder="Designer, photographer, prompt engineer…"
                      className="w-full resize-none rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-brand-400/60"
                    />
                  </div>
                </div>
                <div className="mt-5 flex items-center gap-3">
                  <Button loading={saving} onClick={() => void onSaveProfile()}>
                    {savedFlash ? `${t("settings.savedCheck")} ✓` : t("settings.saveChanges")}
                  </Button>
                  {savedFlash && <span className="text-sm text-emerald-300">{t("settings.profileUpdated")}</span>}
                </div>
              </Card>
            </>
          )}

          {/* ---------- Appearance ---------- */}
          {section === "appearance" && (
            <Card className="flex items-center justify-between p-5">
              <div>
                <h3 className="flex items-center gap-2 font-semibold text-zinc-100">
                  <Moon className="size-4 text-brand-400" /> {t("settings.theme")}
                </h3>
                <p className="mt-0.5 text-sm text-zinc-500">{t("settings.themeDescription")}</p>
              </div>
              <ThemeToggle />
            </Card>
          )}

          {/* ---------- Language ---------- */}
          {section === "language" && (
            <Card className="p-5">
              <h3 className="flex items-center gap-2 font-semibold text-zinc-100">
                <Globe className="size-4 text-brand-400" /> {t("settings.interfaceLanguage")}
              </h3>
              <p className="mt-1 text-sm text-zinc-500">{t("settings.languageDescription")}</p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {languages.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => {
                      setLang(l.code);
                      setDraft((d) => ({ ...d, language: l.code }));
                    }}
                    className={cn(
                      "flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition-all",
                      lang === l.code
                        ? "border-brand-400/50 bg-brand-500/10 text-white"
                        : "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/[0.08]",
                    )}
                  >
                    <span className="flex items-center gap-3">
                      <Globe className="size-4 text-zinc-500" />
                      {l.label}
                    </span>
                    {lang === l.code && <ChevronRight className="size-4 text-brand-300" />}
                  </button>
                ))}
              </div>
            </Card>
          )}

          {/* ---------- Notifications ---------- */}
          {section === "notifications" && (
            <Card className="flex items-center justify-between p-5">
              <div>
                <h3 className="flex items-center gap-2 font-semibold text-zinc-100">
                  <Bell className="size-4 text-brand-400" /> {t("settings.notificationsTitle")}
                </h3>
                <p className="mt-0.5 text-sm text-zinc-500">{t("settings.notificationsDescription")}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={notifications}
                aria-label={t("settings.notificationsTitle")}
                onClick={() => {
                  const next = !notifications;
                  setNotifications(next);
                  localStorage.setItem(NOTIF_KEY, next ? "on" : "off");
                }}
                className={cn(
                  "relative h-7 w-12 rounded-full transition-colors duration-200",
                  notifications ? "bg-gradient-to-r from-brand-500 to-accent-500" : "bg-white/10",
                )}
              >
                <span
                  className={cn(
                    "absolute top-1 size-5 rounded-full bg-white shadow transition-all duration-200",
                    notifications ? "left-6" : "left-1",
                  )}
                />
              </button>
            </Card>
          )}

          {/* ---------- Privacy ---------- */}
          {section === "privacy" && (
            <Card className="flex items-start gap-3 p-5">
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-emerald-400" />
              <div>
                <h3 className="font-semibold text-zinc-100">{t("settings.privacyTitle")}</h3>
                <p className="mt-1 text-sm leading-relaxed text-zinc-400">{t("settings.privacyDescription")}</p>
              </div>
            </Card>
          )}

          {/* ---------- Security ---------- */}
          {section === "security" && (
            <Card className="p-5">
              <h3 className="flex items-center gap-2 font-semibold text-zinc-100">
                <Lock className="size-4 text-brand-400" /> {t("settings.securityTitle")}
              </h3>
              <p className="mt-1 text-sm text-zinc-500">{t("settings.securityDescription")}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {configured ? (
                  <Button variant="secondary" size="sm" onClick={() => void signOut()}>
                    <LogOut className="size-4" /> {t("settings.signOut")}
                  </Button>
                ) : (
                  <Button variant="secondary" size="sm" onClick={() => navigate("/auth")}>
                    <User className="size-4" /> {t("auth.createAccountLink")}
                  </Button>
                )}
              </div>
            </Card>
          )}

          {/* ---------- Subscription ---------- */}
          {section === "subscription" && (
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-semibold text-zinc-100">
                  <Crown className="size-4 text-amber-400" /> {t("settings.yourPlan")}
                </h3>
                <Badge>{limits ? (limits.plan === "pro" ? t("settings.proBadge") : t("settings.freeBadge")) : t("settings.freeBadge")}</Badge>
              </div>
              {limits?.unlimited ? (
                <p className="mt-3 text-sm text-zinc-300">{t("settings.unlimitedAnalyses")} 🎉</p>
              ) : (
                <div className="mt-3">
                  <p className="text-sm text-zinc-400">
                    {limits
                      ? interp(t("settings.usedOfFreeToday"), { used: limits.used_today })
                      : t("settings.freeTierFallback")}
                  </p>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-brand-500 to-accent-500 transition-all duration-500"
                      style={{ width: `${usedPct}%` }}
                    />
                  </div>
                </div>
              )}
            </Card>
          )}

          {/* ---------- Export Data ---------- */}
          {section === "export" && (
            <Card className="p-5">
              <h3 className="flex items-center gap-2 font-semibold text-zinc-100">
                <Download className="size-4 text-brand-400" /> {t("settings.exportDataTitle")}
              </h3>
              <p className="mt-1 text-sm text-zinc-500">{t("settings.exportDataDescription")}</p>
              <div className="mt-3">
                <Button variant="secondary" size="sm" onClick={() => void exportData()}>
                  <Download className="size-4" /> {t("settings.exportJson")}
                </Button>
              </div>
            </Card>
          )}

          {/* ---------- Delete Account ---------- */}
          {section === "delete" && (
            <Card className="border-rose-400/25 p-5">
              <h3 className="flex items-center gap-2 font-semibold text-rose-200">
                <Trash2 className="size-4" /> {t("settings.deleteAccountTitle")}
              </h3>
              <p className="mt-1 text-sm text-zinc-500">{t("settings.deleteAccountDescription")}</p>
              <div className="mt-3">
                <Button variant="danger" size="sm" loading={deleting} onClick={() => void onDeleteAccount()}>
                  <Trash2 className="size-4" /> {t("settings.deleteMyData")}
                </Button>
              </div>
            </Card>
          )}

          {/* ---------- About ---------- */}
          {section === "about" && (
            <Card className="p-5">
              <h3 className="flex items-center gap-2 font-semibold text-zinc-100">
                <Info className="size-4 text-brand-400" /> {t("settings.about")}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">{t("settings.aboutDescription")}</p>
              <dl className="mt-4 space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-zinc-500">{t("settings.version")}</dt>
                  <dd className="text-zinc-300">1.0.0</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-zinc-500">{t("settings.visionEngine")}</dt>
                  <dd className="text-zinc-300">Gemini (server-side)</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-zinc-500">{t("settings.persistence")}</dt>
                  <dd className="text-zinc-300">{configured ? "Supabase cloud" : "Local device"}</dd>
                </div>
              </dl>
            </Card>
          )}
        </div>
      </div>

      <div className="mt-6 flex justify-end">
        <Button
          variant="ghost"
          className="w-full lg:w-auto"
          onClick={async () => {
            await signOut();
            navigate("/auth");
          }}
        >
          <LogOut className="size-4" /> {t("settings.signOut")} <ChevronRight className="ml-auto size-4 opacity-50 lg:hidden" />
        </Button>
      </div>
    </div>
  );
}

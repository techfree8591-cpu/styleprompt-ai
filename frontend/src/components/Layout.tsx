import type { ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  Heart,
  History,
  LayoutDashboard,
  Library,
  Plus,
  Settings,
  Sparkles,
} from "lucide-react";
import { cn, initials } from "../lib/utils";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { FeedbackWidget } from "./FeedbackWidget";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../i18n/I18nContext";

interface NavItem {
  to: string;
  labelKey: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", labelKey: "nav.dashboard", icon: LayoutDashboard, end: true },
  { to: "/analyze", labelKey: "nav.newAnalysis", icon: Sparkles },
  { to: "/library", labelKey: "nav.styleLibrary", icon: Library },
  { to: "/history", labelKey: "nav.history", icon: History },
  { to: "/favorites", labelKey: "nav.favorites", icon: Heart },
  { to: "/compare", labelKey: "nav.compare", icon: ArrowLeftRight },
  { to: "/settings", labelKey: "nav.settings", icon: Settings },
];

/** Items shown in the mobile bottom bar (FAB covers New Analysis). */
const MOBILE_ITEMS = NAV_ITEMS.filter((n) => !["/analyze", "/compare"].includes(n.to)).slice(0, 4);

function navClass(isActive: boolean) {
  return cn(
    "group flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition-all duration-200",
    isActive
      ? "bg-gradient-to-r from-brand-600/90 to-accent-500/90 text-white shadow-lg shadow-brand-600/20"
      : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100",
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { user, isAnonymous } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();

  return (
    <div className="bg-ambient min-h-screen text-zinc-100">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-72 flex-col border-r border-white/10 bg-black/30 backdrop-blur-xl lg:flex">
        <div className="px-6 pb-4 pt-6">
          <Link to="/" className="inline-block transition-opacity hover:opacity-80">
            <Logo />
          </Link>
          <p className="mt-1 text-xs text-zinc-500">{t("nav.styleLibrary")}</p>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-4 py-2" aria-label="Primary">
          {NAV_ITEMS.map(({ to, labelKey, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => navClass(isActive)}>
              <Icon className="size-4.5 shrink-0" />
              <span>{t(labelKey)}</span>
            </NavLink>
          ))}
          <FeedbackWidget />
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="flex items-center justify-between gap-2">
            <ThemeToggle />
            <Link
              to="/settings"
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl px-2 py-1.5 transition hover:bg-white/5"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-accent-500 text-[11px] font-bold text-white">
                {initials(user?.email)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-semibold text-zinc-200">
                  {isAnonymous ? t("settings.guest") : user?.email ?? t("nav.account")}
                </span>
                <span className="block text-[10px] text-zinc-500">{t("settings.viewAccount")}</span>
              </span>
            </Link>
          </div>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b border-white/10 bg-black/40 px-4 backdrop-blur-xl lg:hidden">
        <Link to="/" className="transition-opacity hover:opacity-80">
          <Logo />
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link
            to="/settings"
            className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-accent-500 text-xs font-bold text-white ring-2 ring-white/10"
            aria-label={t("nav.settings")}
          >
            {initials(user?.email)}
          </Link>
        </div>
      </header>

      {/* Main content */}
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-6xl px-4 pb-28 pt-6 outline-none sm:px-6 sm:pt-8 lg:pb-12 lg:pl-[19rem] lg:pr-6 lg:pt-10"
      >
        {children}
      </main>

      {/* Mobile bottom navigation */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-black/60 backdrop-blur-xl lg:hidden"
        aria-label="Primary"
      >
        <div className="mx-auto flex max-w-md items-center justify-around px-2 py-2">
          {MOBILE_ITEMS.map(({ to, labelKey, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  "flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[10px] font-semibold transition-colors",
                  isActive ? "text-brand-300" : "text-zinc-500 hover:text-zinc-200",
                )
              }
            >
              <Icon className="size-5" />
              {t(labelKey)}
            </NavLink>
          ))}
        </div>
      </nav>

      {/* Floating action button (mobile) */}
      <button
        type="button"
        onClick={() => navigate("/analyze")}
        aria-label={t("nav.newAnalysis")}
        className="fixed bottom-20 right-4 z-40 grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-600 to-accent-500 text-white shadow-xl shadow-brand-600/40 transition-transform hover:scale-105 active:scale-95 lg:hidden"
      >
        <Plus className="size-6" />
      </button>
    </div>
  );
}

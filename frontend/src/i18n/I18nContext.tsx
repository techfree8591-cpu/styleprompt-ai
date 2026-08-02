import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  availableLanguages,
  DEFAULT_LANGUAGE,
  isTranslated,
  translations,
  type LanguageCode,
  type TranslationDict,
} from "./index";

const LANG_KEY = "styleprompt:language";

interface I18nContextValue {
  lang: LanguageCode;
  setLang: (lang: LanguageCode) => void;
  /** Translate a dotted key, e.g. t("nav.dashboard"). Falls back to the key. */
  t: (key: string) => string;
  /** Display language of the current locale (e.g. "en-US"). */
  locale: string;
  languages: typeof availableLanguages;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function readStoredLang(): LanguageCode {
  const stored = localStorage.getItem(LANG_KEY);
  return stored && isTranslated(stored) ? stored : DEFAULT_LANGUAGE;
}

function lookup(dict: TranslationDict, key: string): string {
  let node: unknown = dict;
  for (const part of key.split(".")) {
    if (node && typeof node === "object" && part in (node as Record<string, unknown>)) {
      node = (node as Record<string, unknown>)[part];
    } else {
      return key;
    }
  }
  return typeof node === "string" ? node : key;
}

/**
 * RTL scripts (Arabic is the only RTL language currently shipped).
 */
const RTL_LANGS = new Set<string>(["ar"]);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<LanguageCode>(readStoredLang);

  useEffect(() => {
    localStorage.setItem(LANG_KEY, lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = RTL_LANGS.has(lang) ? "rtl" : "ltr";
  }, [lang]);

  const setLang = useCallback((next: LanguageCode) => {
    setLangState(next);
  }, []);

  const t = useCallback(
    (key: string): string => {
      const direct = lookup(translations[lang], key);
      // Missing key in the active language: fall back to English, then the key.
      if (direct !== key) return direct;
      return lookup(translations[DEFAULT_LANGUAGE], key);
    },
    [lang],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLang,
      t,
      locale: availableLanguages.find((l) => l.code === lang)?.locale ?? "en-US",
      languages: availableLanguages,
    }),
    [lang, setLang, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}

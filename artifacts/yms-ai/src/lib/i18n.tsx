import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type AppLanguage = "en" | "ar";

interface LanguageContextValue {
  lang: AppLanguage;
  dir: "ltr";
  isArabic: boolean;
  setLang: (next: AppLanguage) => void;
  toggleLang: () => void;
  t: (en: string, ar: string) => string;
}

const STORAGE_KEY = "yms_ui_language";

function readInitialLanguage(): AppLanguage {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "ar" || saved === "en") return saved;
  } catch {
    // ignore storage restriction
  }
  return "en";
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>(readInitialLanguage);

  // Keep layout consistently LTR (left-aligned) regardless of text language.
  const dir: "ltr" = "ltr";

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = "ltr";
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore storage restriction
    }
  }, [lang]);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => (prev === "ar" ? "en" : "ar"));
  }, []);

  const t = useCallback(
    (en: string, ar: string) => (lang === "ar" ? ar : en),
    [lang],
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      dir,
      isArabic: lang === "ar",
      setLang,
      toggleLang,
      t,
    }),
    [lang, setLang, toggleLang, t],
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return ctx;
}

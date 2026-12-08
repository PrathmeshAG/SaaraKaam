import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export function isGTranslateAllowed(flag: string | undefined) {
  return flag === "true";
}

// The exact build-time flag controls GTranslate on every hostname, including production.
export const GTRANSLATE_ENABLED = isGTranslateAllowed(import.meta.env.VITE_GTRANSLATE_ENABLED);

// Keep every offered language here so unsupported entries can be removed in one place.
export const GTRANSLATE_LANGUAGES = [
  { code: "as", nativeName: "অসমীয়া" },
  { code: "bn", nativeName: "বাংলা" },
  { code: "doi", nativeName: "डोगरी" },
  { code: "gu", nativeName: "ગુજરાતી" },
  { code: "hi", nativeName: "हिन्दी" },
  { code: "kn", nativeName: "ಕನ್ನಡ" },
  { code: "gom", nativeName: "कोंकणी" },
  { code: "mai", nativeName: "मैथिली" },
  { code: "ml", nativeName: "മലയാളം" },
  { code: "mni-Mtei", nativeName: "ꯃꯩꯇꯩꯂꯣꯟ" },
  { code: "mr", nativeName: "मराठी" },
  { code: "ne", nativeName: "नेपाली" },
  { code: "or", nativeName: "ଓଡ଼ିଆ" },
  { code: "pa", nativeName: "ਪੰਜਾਬੀ" },
  { code: "sa", nativeName: "संस्कृतम्" },
  { code: "sat", nativeName: "ᱥᱟᱱᱛᱟᱲᱤ" },
  { code: "sd", nativeName: "سنڌي" },
  { code: "ta", nativeName: "தமிழ்" },
  { code: "te", nativeName: "తెలుగు" },
  { code: "ur", nativeName: "اردو" },
] as const;

type GTranslateWindowSettings = {
  default_language: "en";
  languages: string[];
  wrapper_selector: ".saara-gtranslate-wrapper";
  native_language_names: true;
};

declare global {
  interface Window {
    gtranslateSettings?: GTranslateWindowSettings;
  }
}

type GTranslateStatus = { loaded: boolean; failed: boolean };
const GTranslateStatusContext = createContext<GTranslateStatus>({ loaded: false, failed: false });

export function GTranslateProvider({ children }: { children: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!GTRANSLATE_ENABLED) return;

    window.gtranslateSettings = {
      default_language: "en",
      languages: ["en", ...GTRANSLATE_LANGUAGES.map((language) => language.code)],
      wrapper_selector: ".saara-gtranslate-wrapper",
      native_language_names: true,
    };

    let disposed = false;
    let observer: MutationObserver | undefined;
    let activeWrapper: Element | null = null;

    const loadWidget = () => {
      const wrapper = document.querySelector(".saara-gtranslate-wrapper");
      if (disposed || !wrapper) return;

      // Settings is a lazy route: when it remounts, GTranslate's old script is still
      // present but its generated select belonged to the previous, now-removed wrapper.
      if (wrapper === activeWrapper && wrapper.querySelector("select.gt_selector")) return;
      activeWrapper = wrapper;

      const existing = document.querySelector<HTMLScriptElement>('script[data-saara-gtranslate="true"]');
      if (existing) {
        if (existing.dataset.loaded === "true" && wrapper.querySelector("select.gt_selector")) {
          setLoaded(true);
          return;
        }
        // Re-run the widget against the newly mounted Settings selector.
        existing.remove();
      }

      setLoaded(false);
      setFailed(false);
      const script = document.createElement("script");
      script.src = "https://cdn.gtranslate.net/widgets/latest/dropdown.js";
      script.defer = true;
      script.dataset.saaraGtranslate = "true";
      script.addEventListener(
        "load",
        () => {
          script.dataset.loaded = "true";
          setLoaded(true);
        },
        { once: true },
      );
      script.addEventListener(
        "error",
        () => {
          script.dataset.failed = "true";
          setFailed(true);
          script.remove();
        },
        { once: true },
      );
      document.body.appendChild(script);
    };

    // Keep observing for Settings route remounts; the old script cannot populate a new wrapper.
    observer = new MutationObserver(loadWidget);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    loadWidget();

    return () => {
      disposed = true;
      observer?.disconnect();
    };
  }, []);

  return (
    <GTranslateStatusContext.Provider value={{ loaded, failed }}>
      {children}
    </GTranslateStatusContext.Provider>
  );
}

export function useGTranslateStatus() {
  return useContext(GTranslateStatusContext);
}

function hasSelectedTranslation() {
  const values = document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .filter((cookie) => cookie.startsWith("googtrans="));

  return values.some((cookie) => {
    try {
      const value = decodeURIComponent(cookie.slice("googtrans=".length));
      const language = value.split("/").filter(Boolean).at(-1);
      return Boolean(language && language !== "en");
    } catch {
      return false;
    }
  });
}

export function TranslationNotice({ pathname }: { pathname: string }) {
  const { loaded } = useGTranslateStatus();
  const [translated, setTranslated] = useState(false);

  useEffect(() => {
    if (!GTRANSLATE_ENABLED || !loaded) {
      setTranslated(false);
      return;
    }
    const sync = () => setTranslated(hasSelectedTranslation());
    sync();
    const interval = window.setInterval(sync, 1000);
    return () => window.clearInterval(interval);
  }, [loaded]);

  if (!GTRANSLATE_ENABLED || !translated) return null;

  const legalPage = pathname.startsWith("/legal/") || pathname === "/careers";
  return (
    <div className="status-banner banner-info notranslate" role="status" translate="no">
      {legalPage
        ? "Legal pages are available in English only."
        : "Auto-translated. English version is official."}
    </div>
  );
}

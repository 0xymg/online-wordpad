"use client";

// wordpad.info's language provider: URL-fixed languages (/ar), the document's
// lang/dir, the lazily loaded dictionary, and leaving a localized URL when its
// visitor picks another language. The editor reads it through EditorI18nContext.
import { useRouter } from "next/navigation";
import { Direction } from "radix-ui";
import { useContext, useEffect, useMemo } from "react";
import { DEFAULT_LOCALE, LOCALE_TAGS, loadDictionary, type Dictionary, type Locale } from "@/lib/i18n";
import {
  getLocaleSnapshot, getServerLocaleSnapshot, setStoredLocale, subscribeLocale,
} from "@/lib/i18n/store";
import type { EditorLocaleSource } from "./editor-host";
import { EditorI18nContext, useLocale, type EditorI18n } from "./I18nProvider";

// The cookie-backed locale store (lib/i18n/store.ts): browser detection and the
// shared language preference.
const storedLocale: EditorLocaleSource = {
  subscribe: subscribeLocale,
  getSnapshot: getLocaleSnapshot,
  getServerSnapshot: getServerLocaleSnapshot,
  setLocale: setStoredLocale,
};

/** URL-specific pages use the same dictionary on the server and client.
 * Other pages retain browser detection and the shared language preference. */
export function I18nProvider({ children, fixedLocale, dictionary }: {
  children: React.ReactNode;
  fixedLocale?: Locale;
  dictionary?: Dictionary;
}) {
  const router = useRouter();
  const value = useMemo<EditorI18n>(() => {
    const fixed = fixedLocale && dictionary ? { locale: fixedLocale, dictionary } : null;
    if (!fixed) return { fixed, source: storedLocale };
    return {
      fixed,
      source: {
        ...storedLocale,
        setLocale: (next: Locale) => {
          setStoredLocale(next);
          // A localized URL must keep its advertised language. Switching languages
          // explicitly leaves that URL instead of swapping its indexable content.
          if (next !== fixed.locale) router.push("/");
        },
      },
    };
  }, [fixedLocale, dictionary, router]);
  return (
    <EditorI18nContext.Provider value={value}>
      <LocaleEffects>{children}</LocaleEffects>
    </EditorI18nContext.Provider>
  );
}

function LocaleEffects({ children }: { children: React.ReactNode }) {
  const { locale } = useLocale();
  const { fixed } = useContext(EditorI18nContext);

  useEffect(() => {
    document.documentElement.lang = LOCALE_TAGS[locale];
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
    // Carry a URL's language into /pad when the visitor opens the editor.
    if (fixed) setStoredLocale(locale);
  }, [locale, fixed]);

  useEffect(() => {
    if (locale !== DEFAULT_LOCALE) loadDictionary(locale).catch(() => {});
  }, [locale]);

  return <Direction.Provider dir={locale === "ar" ? "rtl" : "ltr"}>{children}</Direction.Provider>;
}

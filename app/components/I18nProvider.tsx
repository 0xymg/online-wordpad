"use client";

// The editor's strings and language. What the active language is and what
// choosing one does come from the product that mounts the editor, through
// EditorI18nContext; this file holds no routing. wordpad.info's provider is
// SiteI18nProvider.tsx.
import { createContext, useContext, useSyncExternalStore } from "react";
import {
  DEFAULT_LOCALE, getDictionary, isLocale, subscribeDictionaries,
  type Dictionary, type Locale,
} from "@/lib/i18n";
import {
  getLocaleSnapshot, getServerLocaleSnapshot, setStoredLocale, subscribeLocale,
} from "@/lib/i18n/store";

export type EditorI18n = {
  /** A page whose URL fixes its language, with that language's dictionary. */
  fixed: { locale: Locale; dictionary: Dictionary } | null;
  /** Chooses a language. Must keep its identity across renders. */
  setLocale: (next: Locale) => void;
};

export const EditorI18nContext = createContext<EditorI18n>({ fixed: null, setLocale: setStoredLocale });

function useLocaleValue(): Locale {
  const { fixed } = useContext(EditorI18nContext);
  const detected = useSyncExternalStore(subscribeLocale, getLocaleSnapshot, getServerLocaleSnapshot);
  return fixed?.locale ?? detected;
}

export function useT(): Dictionary {
  const { fixed } = useContext(EditorI18nContext);
  const locale = useLocaleValue();
  return useSyncExternalStore(
    subscribeDictionaries,
    () => fixed?.dictionary ?? getDictionary(locale),
    () => fixed?.dictionary ?? getDictionary(DEFAULT_LOCALE)
  );
}

export function useLocale(): { locale: Locale; setLocale: (l: Locale) => void } {
  const locale = useLocaleValue();
  const { setLocale } = useContext(EditorI18nContext);
  return { locale, setLocale };
}

export { isLocale };

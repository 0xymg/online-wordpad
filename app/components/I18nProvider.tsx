"use client";

// The editor's strings and language. The active language and what choosing one
// does come from the product that mounts the editor, as an EditorLocaleSource
// in EditorI18nContext; this file holds no routing or storage. wordpad.info's
// provider is SiteI18nProvider.tsx. Without a provider the editor is English.
import { createContext, useContext, useSyncExternalStore } from "react";
import {
  DEFAULT_LOCALE, getDictionary, isLocale, subscribeDictionaries,
  type Dictionary, type Locale,
} from "@/lib/i18n";
import type { EditorLocaleSource } from "./editor-host";

export type EditorI18n = {
  /** A page whose URL fixes its language, with that language's dictionary. */
  fixed: { locale: Locale; dictionary: Dictionary } | null;
  source: EditorLocaleSource;
};

const ENGLISH: EditorLocaleSource = {
  subscribe: () => () => {},
  getSnapshot: () => DEFAULT_LOCALE,
  getServerSnapshot: () => DEFAULT_LOCALE,
  setLocale: () => {},
};

export const EditorI18nContext = createContext<EditorI18n>({ fixed: null, source: ENGLISH });

function useLocaleValue(): Locale {
  const { fixed, source } = useContext(EditorI18nContext);
  const detected = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getServerSnapshot);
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
  const { source } = useContext(EditorI18nContext);
  return { locale, setLocale: source.setLocale };
}

/** The language source itself, for code outside React (ProseMirror node views). */
export function useLocaleSource(): EditorLocaleSource {
  return useContext(EditorI18nContext).source;
}

export { isLocale };

// The editor outside Next: the BUILT library (../dist), React from node_modules, and a host that
// keeps everything in memory. No account, no server, English until the visitor picks a language.
// Guest documents may be seeded through localStorage ("wordpad-files"/"wordpad-active", read once at
// load), as scripts/probe-typing.mjs does on wordpad.info; edits stay in memory.
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  EditorShell, EditorI18nContext, DEFAULT_LOCALE, Direction, LOCALE_TAGS, TooltipProvider, loadDictionary, useLocale,
  type EditorHost, type EditorI18n, type EditorLocaleSource, type EditorGuestVersion, type Locale,
} from "../dist/index.js";

// ── Language: an in-memory external store, English first ──
let locale: Locale = DEFAULT_LOCALE;
const localeListeners = new Set<() => void>();
let requested: Locale = locale;
const localeSource: EditorLocaleSource = {
  subscribe: (fn) => { localeListeners.add(fn); return () => { localeListeners.delete(fn); }; },
  getSnapshot: () => locale,
  getServerSnapshot: () => DEFAULT_LOCALE,
  setLocale: (next) => {
    requested = next;
    const apply = () => {
      if (requested !== next || locale === next) return;
      locale = next;
      for (const fn of localeListeners) fn();
    };
    loadDictionary(next).then(apply, apply);
  },
};
const i18n: EditorI18n = { fixed: null, source: localeSource };

// What SiteI18nProvider does on wordpad.info: <html lang/dir> and Radix's direction.
function LocaleEffects({ children }: { children: React.ReactNode }) {
  const { locale: current } = useLocale();
  useEffect(() => {
    document.documentElement.lang = LOCALE_TAGS[current];
    document.documentElement.dir = current === "ar" ? "rtl" : "ltr";
  }, [current]);
  return <Direction.Provider dir={current === "ar" ? "rtl" : "ltr"}>{children}</Direction.Provider>;
}

// ── Guest storage in memory ──
type Doc = { id: string; name: string; html: string };
function seed(): { list: Doc[]; active: string; stored: boolean } {
  try {
    const raw = localStorage.getItem("wordpad-files");
    if (raw) {
      const list = (JSON.parse(raw) as Doc[]).filter((d) => d && typeof d.id === "string");
      return { list, active: localStorage.getItem("wordpad-active") || list[0]?.id || "", stored: true };
    }
  } catch { /* blocked storage: start empty */ }
  return { list: [{ id: "harness", name: "Untitled document", html: "<p></p>" }], active: "harness", stored: false };
}
const guest = { ...seed(), unrecognized: [] as unknown[] };
const versions = new Map<string, EditorGuestVersion[]>();

const signedOut = { user: undefined, pending: false };
const noAccount = () => Promise.reject(new Error("No account in the harness"));

function SignInDialog() {
  return null;
}

const host: EditorHost = {
  documents: {
    bootstrap: noAccount, fetchDocument: noAccount, getHtml: noAccount,
    create: noAccount, update: noAccount, rename: noAccount, remove: noAccount,
  },
  versions: { save: noAccount, list: noAccount, getHtml: noAccount },
  preferences: { load: () => Promise.resolve({}), save: () => Promise.resolve() },
  session: {
    subscribe: () => () => {},
    getSnapshot: () => signedOut,
    signOut: () => Promise.resolve({ error: null }),
    sendVerificationEmail: () => Promise.resolve(),
  },
  guestStore: {
    loadLibrary: () => ({ list: guest.list.map((d) => ({ ...d })), active: guest.active, unrecognized: guest.unrecognized, stored: guest.stored }),
    writeLibrary: (entries) => { guest.list = entries as Doc[]; guest.stored = true; },
    writeActiveId: (id) => { guest.active = id; },
    clearLibrary: () => { guest.list = []; guest.active = ""; },
    saveVersion: (id, html) => { versions.set(id, [{ t: Date.now(), html }, ...(versions.get(id) ?? [])].slice(0, 20)); },
    listVersions: (id) => versions.get(id) ?? [],
    removeVersions: (id) => { versions.delete(id); },
  },
  ui: { SignInDialog },
  assets: { pdfFontUrl: (file) => `/docs-core/fonts/pdf/${file}` },
};

function App() {
  return (
    <EditorI18nContext.Provider value={i18n}>
      <TooltipProvider delayDuration={400}>
        <LocaleEffects>
          <EditorShell host={host} />
        </LocaleEffects>
      </TooltipProvider>
    </EditorI18nContext.Provider>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);

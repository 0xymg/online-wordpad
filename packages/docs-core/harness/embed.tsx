// Embed mode in the harness: the BUILT library mounted the way another product mounts it, inside a
// framed page (a 48 px top bar and a 240 px sidebar, styled in embed.html with plain CSS so the
// frame adds no utilities to wordpad.info's Tailwind build) with `host.embed`. The host keeps one document
// in memory and owns the theme (the .dark class on <html>, toggled from its top bar), navigation and
// messages. Every host call is logged on window.__embed for the probes.
//
// Query: ?features=on turns the editor's features on (default: all off, as Mornin starts);
//        ?title=1 passes a title formatter (default: none, so document.title stays the host's);
//        ?pdf=print exports PDF as Mornin does: vector only, Print for a document it cannot draw.
// Seed: window.__embedSeedHtml (e.g. from a Playwright init script) replaces the sample document.
import { StrictMode, useEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import {
  EditorShell, EditorI18nContext, DEFAULT_LOCALE, Direction, TooltipProvider,
  type EditorEmbed, type EditorHost, type EditorI18n, type EditorLocaleSource, type EditorTheme, type EditorVersionRow,
} from "../dist/index.js";

type Call = { method: string; id?: string; size?: number; t: number };
type Log = {
  calls: Call[];
  home: number;
  toasts: { message: string; kind: string; action?: { label: string; onClick(): void } }[];
  html: () => string;
  mounted: () => boolean;
  setMounted: (on: boolean) => void;
  setTheme: (next: EditorTheme) => void;
};
declare global {
  interface Window { __embed: Log; __embedSeedHtml?: string }
}

const params = new URLSearchParams(location.search);
const featuresOn = params.get("features") === "on";
const DOC_ID = "embed-doc";
const SAMPLE = "<h1>Embedded document</h1><p>This editor runs inside a host page: a top bar, a sidebar and this content area.</p>";

const calls: Call[] = [];
const log = (method: string, id?: string, html?: string) => { calls.push({ method, id, size: html?.length, t: Math.round(performance.now()) }); };

// ── The host's one document ──
const doc = { id: DOC_ID, name: "Embedded document", html: window.__embedSeedHtml ?? SAMPLE };
const versions: { id: string; createdAt: string; html: string }[] = [];
const noSuchDocument = () => Promise.reject(new Error("Only one document in this host"));

// ── Language: English, fixed by the host ──
const localeSource: EditorLocaleSource = {
  subscribe: () => () => {},
  getSnapshot: () => DEFAULT_LOCALE,
  getServerSnapshot: () => DEFAULT_LOCALE,
  setLocale: () => {},
};
const i18n: EditorI18n = { fixed: null, source: localeSource };

// ── Theme: the host's store; the host writes .dark on <html> ──
let theme: EditorTheme = "light";
const themeListeners = new Set<() => void>();
const themeStore: EditorEmbed["theme"] = {
  subscribe: (fn) => { themeListeners.add(fn); return () => { themeListeners.delete(fn); }; },
  getSnapshot: () => theme,
};
function setTheme(next: EditorTheme) {
  theme = next;
  document.documentElement.classList.toggle("dark", next === "dark");
  for (const fn of themeListeners) fn();
}

// ── Toasts: the host's own toaster (a strip in its top bar) ──
const toasts: Log["toasts"] = [];
const toastListeners = new Set<() => void>();
let toastVersion = 0;

let homeCalls = 0;
// The host's name for the document (?hostTitle=1): renames from the editor are echoed back.
let hostName = params.get("hostTitle") ? doc.name : "";
const nameListeners = new Set<() => void>();
const nameStore: NonNullable<EditorEmbed["name"]> = {
  subscribe(fn) { nameListeners.add(fn); return () => { nameListeners.delete(fn); }; },
  getSnapshot: () => hostName,
};
const signedOutPending = { user: undefined, pending: true };
const guest = (method: string) => () => { log(`guestStore.${method}`); throw new Error("No guest storage in an embed host"); };

const host: EditorHost = {
  documents: {
    bootstrap: async (activeId) => { log("documents.bootstrap", activeId ?? undefined); return { documents: activeId === doc.id ? [{ ...doc }] : [], activeId }; },
    fetchDocument: async (id) => { log("documents.fetchDocument", id); if (id !== doc.id) throw new Error("missing"); return { html: doc.html }; },
    getHtml: async (id) => { log("documents.getHtml", id); return id === doc.id ? doc.html : null; },
    create: (name, html) => { log("documents.create", name, html); return noSuchDocument(); },
    update: async (id, html) => { log("documents.update", id, html); if (id === doc.id) doc.html = html; },
    rename: async (id, name) => {
      log("documents.rename", id);
      if (id !== doc.id) return;
      doc.name = name;
      if (params.get("hostTitle")) { hostName = name; for (const fn of nameListeners) fn(); }
    },
    remove: async (id) => { log("documents.remove", id); },
  },
  versions: {
    save: async (id, html) => { log("versions.save", id, html); versions.unshift({ id: String(versions.length + 1), createdAt: new Date().toISOString(), html }); },
    list: async (id) => { log("versions.list", id); return versions.map(({ id: vid, createdAt }): EditorVersionRow => ({ id: vid, createdAt })); },
    getHtml: async (id) => { log("versions.getHtml", id); return versions.find((v) => v.id === id)?.html ?? null; },
  },
  preferences: {
    load: async () => { log("preferences.load"); return {}; },
    save: async (prefs) => { log("preferences.save", Object.keys(prefs).join(",")); },
  },
  // The host's own session is irrelevant in embed mode: never resolved here, on purpose.
  session: {
    subscribe: () => () => {},
    getSnapshot: () => signedOutPending,
    signOut: () => Promise.resolve({ error: null }),
    sendVerificationEmail: () => Promise.resolve(),
  },
  guestStore: {
    loadLibrary: guest("loadLibrary"), writeLibrary: guest("writeLibrary"), writeActiveId: guest("writeActiveId"),
    clearLibrary: guest("clearLibrary"), saveVersion: guest("saveVersion"), listVersions: guest("listVersions"),
    removeVersions: guest("removeVersions"),
  },
  ui: { SignInDialog: () => null },
  assets: { pdfFontUrl: (file) => `/docs-core/fonts/pdf/${file}` },
  embed: {
    onHome: () => { homeCalls++; log("embed.onHome"); },
    theme: themeStore,
    title: params.get("title") ? (name) => `${name} · Host` : null,
    // ?hostTitle=1: the host owns the name (no title bar; window.__embed.setName renames from "outside")
    name: params.get("hostTitle") ? nameStore : undefined,
    toast: (message, kind, action) => {
      toasts.push({ message, kind, action }); toastVersion++;
      for (const fn of toastListeners) fn();
    },
    features: {
      ...(featuresOn ? {} : { import: false, export: false, versionHistory: false, templates: false, googleFonts: false, emojiImages: false }),
      ...(params.get("hostTitle") ? { titleBar: false } : {}),
      ...(params.get("pdf") === "print" ? { export: true, exportPdf: true, vectorPdf: true, rasterPdf: false } : {}),
      ...(params.get("hostStatus") ? { saveStatus: false } : {}),
      ...(params.get("toolbar") === "compact" ? { compactToolbar: true } : {}),
    ...(params.get("zoom") === "slider" ? { zoomSlider: true } : {}),
    ...(params.get("ruler") === "word" ? { rulerMargins: true } : {}),
    ...(params.get("ruler") === "hidden" ? { rulerHidden: true } : {}),
    },
  },
};

let setMountedFromProbe: (on: boolean) => void = () => {};
let mountedNow = true;
window.__embed = {
  calls,
  setName(name: string) { hostName = name; for (const fn of nameListeners) fn(); },
  get name() { return hostName; },
  get home() { return homeCalls; },
  toasts,
  html: () => doc.html,
  mounted: () => mountedNow,
  setMounted: (on) => setMountedFromProbe(on),
  setTheme,
} as Log;

function useToastVersion() {
  return useSyncExternalStore((fn) => { toastListeners.add(fn); return () => { toastListeners.delete(fn); }; }, () => toastVersion);
}

function Frame() {
  const [mounted, setMounted] = useState(true);
  const dark = useSyncExternalStore(themeStore.subscribe, () => themeStore.getSnapshot() === "dark");
  useToastVersion();
  useEffect(() => { setMountedFromProbe = setMounted; mountedNow = mounted; }, [mounted]);
  const last = toasts.at(-1);
  return (
    <div className="host-app">
      <header data-host-topbar className="host-topbar">
        <strong>Host app</strong>
        <span data-host-toast className="host-toast">{last ? `${last.kind}: ${last.message}` : ""}</span>
        {last?.action && <button type="button" data-host-toast-action onClick={last.action.onClick}>{last.action.label}</button>}
        <button type="button" data-host-mount onClick={() => setMounted((m) => !m)}>
          {mounted ? "Unmount editor" : "Mount editor"}
        </button>
        <button type="button" data-host-theme onClick={() => setTheme(dark ? "light" : "dark")}>
          {dark ? "Light" : "Dark"}
        </button>
      </header>
      <div className="host-body">
        <nav data-host-sidebar className="host-sidebar">
          <div className="host-heading">Documents</div>
          <div className="host-item">{doc.name}</div>
        </nav>
        <main data-host-content className="host-content">
          {mounted && <EditorShell key={DOC_ID} host={host} documentId={DOC_ID} />}
        </main>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <EditorI18nContext.Provider value={i18n}>
      <TooltipProvider delayDuration={400}>
        <Direction.Provider dir="ltr">
          <Frame />
        </Direction.Provider>
      </TooltipProvider>
    </EditorI18nContext.Provider>
  </StrictMode>,
);

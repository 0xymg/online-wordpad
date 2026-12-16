// The seam between the editor and the product that embeds it. Everything the
// editor needs from a backend, an account session or the browser's guest
// storage goes through one `EditorHost` object, so the editor itself carries no
// knowledge of server actions, auth or storage keys.
//
// Types only: no Next, server-action, auth or database imports belong here.
import type { ComponentType, ReactElement } from "react";
import type { Locale } from "@/lib/i18n";
// A host must be referentially stable for the editor's lifetime (a module
// constant or a memoised object) — the editor keeps it in effects and callbacks.

/**
 * Where the editor's language comes from and what choosing one does, as an
 * external store (`useSyncExternalStore`). The product supplies it through
 * EditorI18nContext (I18nProvider.tsx) rather than this host object, because
 * the editor's dialogs and menus read strings below many components.
 * Must keep its identity across renders.
 */
export type EditorLocaleSource = {
  subscribe(onChange: () => void): () => void;
  getSnapshot(): Locale;
  /** The language rendered on the server and during hydration. */
  getServerSnapshot(): Locale;
  setLocale(next: Locale): void;
};

/** One entry of the document library. Members' lists may omit `html` until it is fetched. */
export type EditorDocumentItem = { id: string; name: string; html?: string; folder?: string | null };

/** A document as returned by `create`, with its full html. */
export type EditorDocumentRow = { id: string; name: string; html: string; folder?: string | null };

/** The signed-in library plus the body of its active document, read in one request. */
export type EditorDocumentBootstrap = { documents: EditorDocumentItem[]; activeId: string | null };

/** A member's version-history row. */
export type EditorVersionRow = { id: string; createdAt: string };

/** A guest's version snapshot, newest first in `listVersions`. */
export type EditorGuestVersion = { t: number; html: string };

/** What the guest store holds: the readable documents, the active id, and entries it could not interpret (kept verbatim on write). */
export type EditorGuestLibrary = {
  list: EditorDocumentItem[];
  active: string;
  unrecognized: unknown[];
  /** False when nothing was stored yet (first visit). */
  stored: boolean;
};

/** The editor's colour scheme as an embedding host sets it. */
export type EditorTheme = "light" | "dark";

/**
 * Embed mode: the editor shows one document inside another product's page. The host owns
 * navigation, the theme, the language and the document list; the editor writes no URLs,
 * no `.dark` class and no theme or locale preference, and leaves out its own start screen
 * and product chrome. Everything here is optional to wordpad.info, which passes no `embed`.
 */
export interface EditorEmbed {
  /** Home / back to the host's own document list (File → Home, the home button). */
  onHome(): void;
  /** The host owns the theme: the editor reads it and never writes the `.dark` class, `wordpad-theme`,
   *  or a theme preference, and hides its own dark-mode toggles. Same identity for the editor's lifetime. */
  theme: { subscribe(onChange: () => void): () => void; getSnapshot(): EditorTheme };
  /** Window title for the open document; null/absent: the editor leaves document.title alone. */
  title?: ((documentName: string) => string) | null;
  /** Messages the editor would show in its own toaster. Absent: the editor's toaster is used.
   *  `action`, when given, is a button the message needs (e.g. Print when a PDF cannot be made). */
  toast?(message: string, kind: "info" | "success" | "error", action?: { label: string; onClick(): void }): void;
  /** The open document's name as the host knows it (a rename made in the host's own title field):
   *  the editor adopts every change (window title, export name; auto-titling stops unless it is still
   *  an "Untitled" name) and does not call `documents.rename` back for it. Renames made in the editor
   *  still go to `documents.rename`. Absent: the editor's title is its own. Same identity for the
   *  editor's lifetime. */
  name?: { subscribe(onChange: () => void): () => void; getSnapshot(): string };
  /** The menus in the host's own bar: one menu button (`trigger`, the host's element: its icon,
   *  label and style) whose menu holds File, Edit, View, Insert, Format, Table and Help as
   *  submenus, rendered into the element `slot` gives (null: not shown yet). The editor then
   *  shows no menu row, no Home button (the host has its own) and no title bar (the host shows the
   *  name: see `name`, `features.titleBar`). Absent: the menu row as usual.
   *  `narrowOnly`: only on a phone (under 640px, where the menu row folds into one button anyway);
   *  wider, and while `slot` gives null, the menu row as usual.
   *  Same identity for the editor's lifetime. */
  menu?: {
    slot: { subscribe(onChange: () => void): () => void; getSnapshot(): HTMLElement | null };
    trigger: ReactElement;
    narrowOnly?: boolean;
  };
  /** Version history kept by the host (its own storage, its own panel): File → Version history
   *  calls `open` instead of opening the editor's dialog, whatever `features.versionHistory`
   *  says, right after handing what it holds to `documents.update` (no 800 ms wait). The host restores outside the editor and reopens the document itself. Absent: the
   *  editor's dialog over `EditorHost.versions`, as `features.versionHistory` allows. */
  versions?: { open(): void };
  /** Turned-off features (default: everything on). */
  features?: {
    /** .docx/.html/.md/.txt import: menu items, Cmd/Ctrl+O, dropped/pasted files that open as documents. */
    import?: boolean;
    /** Download/export as .docx/.pdf/.md/.html/.txt. */
    export?: boolean;
    /** PDF among the export formats (it renders every page to an image on the main thread).
     *  Off: Export offers the others; Print (Save as PDF in the browser's dialog) stays. */
    exportPdf?: boolean;
    /** PDF export draws real text, boxes and images (searchable, sharp, small) instead of a picture
     *  of each page; a document it cannot draw as the screen shows it is still made as pictures,
     *  unless `rasterPdf` is off. Default off. */
    vectorPdf?: boolean;
    /** PDF made as a picture of each page (slow: seconds per page on the main thread). Off: with
     *  `vectorPdf`, a document the vector renderer cannot draw gets no file and a message pointing
     *  to Print (Save as PDF); without `vectorPdf`, Export offers no PDF. Default on. */
    rasterPdf?: boolean;
    /** The toolbar as one row of small controls (28 px), full width and left-aligned, with no
     *  group labels: the density of a host whose other editors use a one-row ribbon. Off (the
     *  default): the two-row, labelled toolbar, centred on the page. wordpad.info itself
     *  always has the one row. */
    compactToolbar?: boolean;
    /** The status bar's zoom as Word's: −, a slider (25–300 %, 100 % in the middle), +, the
     *  percentage and Fit (the page's width to the editor's). Off: the zoom list alone.
     *  wordpad.info itself always has it. */
    zoomSlider?: boolean;
    /** The ruler as Word's: ticks in its middle, numbers counted from the margins, and handles
     *  on the margin boundaries (left/right on the top ruler, top/bottom on the caret's page's
     *  side ruler) that set the caret's section's page margins. Off: the ruler as before. */
    rulerMargins?: boolean;
    /** The ruler starts hidden, as Word's, until View → Ruler; the user's saved choice still
     *  applies. Off: the ruler shows until the user hides it. */
    rulerHidden?: boolean;
    /** Version history UI (File → Version history). */
    versionHistory?: boolean;
    /** Templates / new-document-from-template entry points. */
    templates?: boolean;
    /** Google Fonts loading (lib/editor-fonts.ts). Off: no network request; families fall back by metrics. */
    googleFonts?: boolean;
    /** Emoji picker images from a CDN. Off: native emoji only, no network request. */
    emojiImages?: boolean;
    /** Images that load from another site: in pasted or dropped content, and Insert → Picture
     *  from URL. Off: they are left out of the paste (text and the document's own images stay)
     *  and the menu item is not offered, so nothing fetches them. */
    remoteImages?: boolean;
    /** The title bar (the document name field above the menus). Off: the host shows the name
     *  (see `name`); File → Rename asks for the new name in a dialog. */
    titleBar?: boolean;
    /** The status bar's save state ("Saving…", "Saved", a failure). Off: the host shows it. */
    saveStatus?: boolean;
  };
}

export type EditorUser = { id: string; name: string; email: string; emailVerified: boolean };

/** Session state as the editor reads it; `user` is undefined when signed out. */
export type EditorSessionSnapshot = { user: EditorUser | undefined; pending: boolean };

export interface EditorHost {
  /** Signed-in document storage. */
  documents: {
    /** Library list plus the active document's body; `activeId` asks for that document's body. Rejects when unavailable. */
    bootstrap(activeId: string | null, signal: AbortSignal): Promise<EditorDocumentBootstrap>;
    /** One document's body for opening it in the editor (abortable). Rejects when unavailable. */
    fetchDocument(id: string, signal: AbortSignal): Promise<{ html: string }>;
    /** One document's body for export/download; resolves null when it does not exist. */
    getHtml(id: string): Promise<string | null>;
    create(name: string, html: string): Promise<EditorDocumentRow>;
    update(id: string, html: string): Promise<void>;
    rename(id: string, name: string): Promise<void>;
    remove(id: string): Promise<void>;
  };
  /** Signed-in version history. */
  versions: {
    save(documentId: string, html: string): Promise<void>;
    list(documentId: string): Promise<EditorVersionRow[]>;
    getHtml(versionId: string): Promise<string | null>;
  };
  /** Signed-in editor preferences. */
  preferences: {
    load(): Promise<Record<string, unknown>>;
    save(preferences: Record<string, unknown>): Promise<void>;
  };
  /** The account session, as an external store (`useSyncExternalStore`). */
  session: {
    subscribe(onChange: () => void): () => void;
    /** Must return the same object until the session changes. */
    getSnapshot(): EditorSessionSnapshot;
    signOut(): Promise<{ error: { message?: string } | null }>;
    sendVerificationEmail(email: string): Promise<unknown>;
  };
  /**
   * Signed-out storage on this device. The library methods throw on storage
   * errors (blocked storage, quota, unreadable data) and callers decide what to
   * swallow; the version methods never throw.
   */
  guestStore: {
    loadLibrary(): EditorGuestLibrary;
    /** Replaces the stored library with exactly these entries. */
    writeLibrary(entries: readonly unknown[]): void;
    writeActiveId(id: string): void;
    /** Forgets the library and the active id (after moving them to an account). */
    clearLibrary(): void;
    saveVersion(documentId: string, html: string): void;
    listVersions(documentId: string): EditorGuestVersion[];
    removeVersions(documentId: string): void;
  };
  /** Product UI the editor opens but does not own. */
  ui: {
    /**
     * The sign-in / sign-up dialog. Mounted only while open, inside a Suspense
     * boundary, so it may be `React.lazy`. Must be a module-level component:
     * a new identity would remount it.
     */
    SignInDialog: ComponentType<{ open: boolean; onClose: () => void }>;
    /**
     * The product's credit line, shown at the foot of the start screen and the
     * About dialog. Without it those footers are left out.
     */
    BrandCredit?: ComponentType;
  };
  /** Files the editor fetches at run time. Without it they come from this origin. */
  assets?: {
    /** URL of an embedded PDF font (e.g. "Carlito-Regular.ttf"); default `${location.origin}/pdf-fonts/${file}`. */
    pdfFontUrl(file: string): string;
  };
  /**
   * Embed mode (see EditorEmbed). With it, the editor opens the `documentId` it is given through
   * `documents.bootstrap`/`fetchDocument` and saves through `documents.update`, whatever `session`
   * says; without it, the editor behaves as on wordpad.info.
   */
  embed?: EditorEmbed;
}

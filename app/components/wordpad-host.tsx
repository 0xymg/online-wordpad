"use client";
// wordpad.info's EditorHost: server actions and the /api/editor/documents read
// endpoint for members, better-auth for the session, localStorage for guests.
import { createContext, lazy, useContext, useEffect, type ComponentProps } from "react";
import { Editor, type EditorDocumentBootstrap, type EditorHost, type EditorSessionSnapshot } from "@edtr/docs-core";
import {
  createDocument, updateDocument, renameDocument, deleteDocument,
  getDocumentHtml, getPreferences, savePreferences,
  saveVersion, listVersions, getVersionHtml,
} from "@/app/actions/user-data";
import { authClient, type useSession } from "@/lib/auth-client";
import { saveGuestVersion, listGuestVersions, removeGuestVersions } from "@/lib/versions";
import { readLocalDocumentIndex, type LocalEditorDocument } from "@/lib/local-editor-documents";
import BrandCredit from "./BrandCredit";

// Closed for the vast majority of a session — its chunk (and better-auth's
// client) loads only when it is first opened.
const AuthModal = lazy(() => import("./AuthModal"));
// Whether the server has Google OAuth credentials: a page prop, so it reaches
// the dialog through context and the host itself stays a module constant.
const GoogleEnabledContext = createContext(false);

function WordpadSignInDialog(props: { open: boolean; onClose: () => void }) {
  const googleEnabled = useContext(GoogleEnabledContext);
  return <AuthModal {...props} googleEnabled={googleEnabled} />;
}

const FILES_KEY = "wordpad-files";
const ACTIVE_KEY = "wordpad-active";

// Reads stay outside the server-action queue used by writes.
async function readEditorDocuments<T>(query: URLSearchParams, signal: AbortSignal): Promise<T> {
  const search = query.toString();
  const response = await fetch(`/api/editor/documents${search ? `?${search}` : ""}`, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Documents unavailable");
  return response.json();
}

function newId(): string {
  try { return crypto.randomUUID(); } catch { return `f-${Date.now()}-${Math.floor(Math.random() * 1e6)}`; }
}

function loadFiles(): { list: LocalEditorDocument[]; active: string; unrecognized: unknown[]; stored: boolean } {
  const raw = localStorage.getItem(FILES_KEY);
  const stored = raw !== null;
  const { list, unrecognized } = raw === null ? { list: [] as LocalEditorDocument[], unrecognized: [] } : readLocalDocumentIndex(raw);
  // An empty stored list means the visitor deleted everything — respect that
  // and let the start screen offer a new document instead of conjuring one.
  // First visit ever: a blank page, ready to type into.
  if (!list.length && !stored) {
    const legacy = localStorage.getItem("wordpad-content-pm");
    const legacyTitle = localStorage.getItem("wordpad-title");
    list.push({
      id: newId(),
      name: legacy ? (legacyTitle || "Untitled document") : "Untitled document",
      html: legacy || "<p></p>",
    });
  }
  let active = localStorage.getItem(ACTIVE_KEY) || "";
  if (!list.find((f) => f.id === active)) active = list[0]?.id ?? "";
  return { list, active, unrecognized, stored };
}

// The same atom better-auth's `useSession` hook reads. Touched lazily: reading
// it mounts the atom, which starts the session request.
type SessionValue = ReturnType<typeof useSession>;
const sessionAtom = () => authClient.$store.atoms.session;
let lastSessionValue: SessionValue | undefined;
let lastSessionSnapshot: EditorSessionSnapshot | undefined;

export const wordpadHost: EditorHost = {
  documents: {
    bootstrap: (activeId, signal) =>
      readEditorDocuments<EditorDocumentBootstrap>(new URLSearchParams(activeId ? { active: activeId } : {}), signal),
    fetchDocument: (id, signal) => readEditorDocuments<{ html: string }>(new URLSearchParams({ id }), signal),
    getHtml: getDocumentHtml,
    create: createDocument,
    update: updateDocument,
    rename: renameDocument,
    remove: deleteDocument,
  },
  versions: {
    save: saveVersion,
    list: listVersions,
    getHtml: getVersionHtml,
  },
  preferences: {
    load: getPreferences,
    save: savePreferences,
  },
  session: {
    subscribe: (onChange) => sessionAtom().listen(() => onChange()),
    getSnapshot: () => {
      const value = sessionAtom().get() as SessionValue;
      if (value !== lastSessionValue || !lastSessionSnapshot) {
        lastSessionValue = value;
        lastSessionSnapshot = { user: value.data?.user, pending: value.isPending };
      }
      return lastSessionSnapshot;
    },
    signOut: () => authClient.signOut(),
    sendVerificationEmail: (email) => authClient.sendVerificationEmail({ email, callbackURL: "/pad" }),
  },
  guestStore: {
    loadLibrary: loadFiles,
    writeLibrary: (entries) => localStorage.setItem(FILES_KEY, JSON.stringify(entries)),
    writeActiveId: (id) => localStorage.setItem(ACTIVE_KEY, id),
    clearLibrary: () => {
      localStorage.removeItem(FILES_KEY);
      localStorage.removeItem(ACTIVE_KEY);
    },
    saveVersion: saveGuestVersion,
    listVersions: listGuestVersions,
    removeVersions: removeGuestVersions,
  },
  ui: {
    SignInDialog: WordpadSignInDialog,
    BrandCredit,
  },
};

/** The editor wired to wordpad.info's backend — the server-rendered pages mount this. */
export default function WordpadEditor({
  googleEnabled = false,
  ...props
}: Omit<ComponentProps<typeof Editor>, "host"> & { googleEnabled?: boolean }) {
  // Installable/offline shell (production only). wordpad.info's worker, so it is registered here
  // rather than by the editor, which other products embed on their own origin.
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  return (
    <GoogleEnabledContext.Provider value={googleEnabled}>
      <Editor {...props} host={wordpadHost} />
    </GoogleEnabledContext.Provider>
  );
}

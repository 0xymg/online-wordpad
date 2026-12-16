"use client";
import { bibliographyLabel } from "@/lib/bibliography-i18n";

import { referenceLabels } from "@/lib/reference-i18n";
import type { ReferenceDialogMode } from "./ReferencesDialog";
import type { NoteDialogMode } from "./NotesDialog";
import type { NoteKind } from "@/lib/document-notes";
import { FOOTNOTE_EDITING_ENABLED } from "@/lib/note-features";
import { noteLabels } from "@/lib/note-labels";

import { memo, useRef, useSyncExternalStore, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { EditorEmbed } from "./editor-host";
import {
  Menubar,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarSeparator,
  MenubarShortcut,
  MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger,
  MenubarCheckboxItem,
  MenubarSubOffset,
} from "@/components/ui/menubar";
import type { ComponentProps } from "react";
import { EditorView } from "prosemirror-view";
import { undo, redo } from "prosemirror-history";
import { toggleMark } from "prosemirror-commands";
import { wrapInList } from "prosemirror-schema-list";
import { EditorState, Transaction, AllSelection } from "prosemirror-state";
import {
  addColumnAfter, addColumnBefore, addRowAfter, addRowBefore,
  deleteColumn, deleteRow, deleteTable,
  mergeCells, splitCell, toggleHeaderRow, toggleHeaderColumn,
} from "prosemirror-tables";
import { setTextAlign, adjustIndent } from "@/lib/editor-commands";
import { SignIn, House, PencilSimple, Check, List } from "./icons";
import { toast } from "./toast";
import { MARGIN_PRESETS } from "@/lib/page-margins";
import { useT, useLocale } from "./I18nProvider";
import { LOCALES, LOCALE_NAMES, LOCALE_TAGS } from "@/lib/i18n";
import AccountMenu from "./AccountMenu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getTemplates } from "@/lib/templates";
import { DATE_FORMATS, formatDate } from "@/lib/doc-variables";
import { tabLabels } from "@/lib/tab-i18n";
import { sectionLabels } from "@/lib/section-i18n";
import { textBoxLabels } from "@/lib/text-box-i18n";

const subscribePlatform = () => () => {};
const macPlatform = () => /Mac|iP(hone|[oa]d)/.test(navigator.platform);
const serverPlatform = () => false;

export interface MenuBarProps {
  headerCollapsed?: boolean;
  viewRef: React.MutableRefObject<EditorView | null>;
  schema: any;
  marginPreset?: string;
  onMarginPreset: (id:string) => void;
  onCustomMargins: () => void;
  onSectionLayout: () => void;
  onTabStops: () => void;
  onInsertTab: () => void;
  onInsertColumnBreak: () => void;
  pageOrientation: "portrait" | "landscape";
  onPageOrientationChange: (o: "portrait" | "landscape") => void;
  onPrint?: () => void;
  docTitle: string;
  onTitleChange: (title: string) => void;
  onNewDoc: () => void;
  onShowHome: () => void;
  onSave: () => void;
  onCopyLink: () => void;
  onRenameDoc: () => void;
  onDeleteDoc: () => void;
  onReplace: () => void;
  onNewFromTemplate: (t: { name: string; html: string }) => void;
  onOpenFile: () => void;
  onExport: (fmt: "html" | "txt" | "docx" | "rtf" | "md" | "pdf") => void;
  onShowVersions: () => void;
  onShowShortcuts: () => void;
  onShowAbout: () => void;
  onFind: () => void;
  onTableProperties: () => void;
  onParagraph: () => void;
  onStyles: () => void;
  onHeaderFooter: () => void;
  onInsertTable: (rows: number, cols: number) => void;
  onPageBreakAdd: () => void;
  onLinkAdd: () => void;
  onImageAdd: () => void;
  /** Absent: Insert → Picture from URL is not offered (EditorEmbed.features.remoteImages off). */
  onImageUrlAdd?: () => void;
  onInsertTextBox: () => void;
  onInsertDivider: () => void;
  onInsertSymbol: (text: string) => void;
  onInsertDate: () => void;
  /** Inserts a document variable's value (see lib/doc-variables). */
  onInsertVariable: (name: string, format?: string) => void;
  onLineSpacing: (lineHeight: number | null) => void;
  onClearFormatting: () => void;
  zoomPercent: number;
  onZoomChange: (zoom: number) => void;
  showToolbar: boolean;
  onToggleToolbar: () => void;
  showImageLayers: boolean;
  onToggleImageLayers: () => void;
  showSectionMarkers: boolean;
  onToggleSectionMarkers: () => void;
  showRuler: boolean;
  onToggleRuler: () => void;
  spellcheckOn: boolean;
  onToggleSpellcheck: () => void;
  spellLang: string;
  onSpellLangChange: (lang: string) => void;
  onChangeCase: (kind: "upper" | "lower" | "title" | "sentence") => void;
  onInsertTOC: () => void;
  onReference: (mode: ReferenceDialogMode) => void;
  onBibliography: () => void;
  onNote: (mode: NoteDialogMode, kind?: NoteKind) => void;
  onUpdateReferences: () => void;
  readingAloud: boolean;
  onToggleReadAloud: () => void;
  focusMode: boolean;
  onToggleFocusMode: () => void;
  printHeaderFooter: boolean;
  onTogglePrintHeaderFooter: () => void;
  pageNumbers: "off" | "bottom" | "top";
  onPageNumbersChange: (position: "off" | "bottom" | "top") => void;
  pageNumberFormat: "plain" | "of";
  onPageNumberFormatChange: (format: "plain" | "of") => void;
  isDark: boolean;
  onToggleDark: () => void;
  user: { name: string; email: string; initials: string } | null;
  onLogin: () => void;
  onLogout: () => Promise<void>;
  onOpenProfile: () => Promise<void>;
  /** Embed mode: no product chrome (lockup, language, account, dark mode, About, copy link, New);
   *  Home always calls onShowHome. */
  embedded?: boolean;
  /** Embed mode: the host shows the document name itself; no title bar is rendered. */
  titleBar?: boolean;
  /** Embed mode: the menus as one menu button in the host's bar (EditorEmbed.menu). */
  hostMenu?: EditorEmbed["menu"];
  /** With the grouped toolbar (features.compactToolbar): the menu row full width and
   *  left-aligned over it; on a phone the seven menus fold under one menu button. */
  menuRowWide?: boolean;
  /** Feature switches of an embedding host (default on). */
  canImport?: boolean;
  canExport?: boolean;
  canExportPdf?: boolean;
  canVersions?: boolean;
  canTemplates?: boolean;
}

const TEXT_COLORS = ["#000000", "#e11d48", "#ea580c", "#ca8a04", "#16a34a", "#2563eb", "#7c3aed", "#6b7280"];
const HIGHLIGHTS = ["#fef08a", "#bbf7d0", "#bfdbfe", "#fbcfe8", "#fed7aa", "#e9d5ff"];
export const SYMBOLS = ["©", "®", "™", "§", "¶", "•", "–", "—", "…", "€", "£", "¥", "°", "±", "×", "÷", "≈", "≠", "≤", "≥", "→", "←", "↑", "↓", "✓", "★"];
export const ZOOM_LEVELS = [50, 75, 90, 100, 110, 125, 150];
export const PAGE_NUMBER_POSITIONS = ["off", "bottom", "top"] as const;
export const PAGE_NUMBER_FORMATS = ["plain", "of"] as const;
export const LINE_SPACINGS: Array<{ key: "single" | "num" | "double" | "reset"; num?: string; value: number | null }> = [
  { key: "single", value: 1 },
  { key: "num", num: "1.15", value: 1.15 },
  { key: "num", num: "1.5", value: 1.5 },
  { key: "double", value: 2 },
  { key: "reset", value: null },
];

const noSlot = () => () => {};
const nullSlot = () => null;
// A phone: no room beside the host's menu for a submenu, so each one opens over its parent, 24px in.
const NARROW = "(max-width: 639px)";
const subscribeNarrow = (onChange: () => void) => {
  const m = window.matchMedia(NARROW);
  m.addEventListener("change", onChange);
  return () => m.removeEventListener("change", onChange);
};
const narrowNow = () => window.matchMedia(NARROW).matches;
const STACKED_SUB_OFFSET = -184; // the host menu's 13rem (208px) less 24px

/** One of the seven menus: its own menu in the menu row, or a submenu of the host's menu button. */
function MenuGroup({ label, sub, triggerClass, triggerRef, contentProps, children }: {
  label: string;
  sub: boolean;
  triggerClass: string;
  triggerRef?: React.Ref<HTMLButtonElement>;
  contentProps?: Omit<ComponentProps<typeof MenubarContent>, "children">;
  children: ReactNode;
}) {
  if (sub) {
    return (
      <MenubarSub>
        <MenubarSubTrigger>{label}</MenubarSubTrigger>
        <MenubarSubContent className="max-h-[min(70dvh,560px)] max-w-[calc(100vw-2rem)] overflow-y-auto">{children}</MenubarSubContent>
      </MenubarSub>
    );
  }
  return (
    <MenubarMenu>
      <MenubarTrigger ref={triggerRef} className={triggerClass}>{label}</MenubarTrigger>
      <MenubarContent {...contentProps}>{children}</MenubarContent>
    </MenubarMenu>
  );
}

/** Back to the start screen — documents, templates, and recent files. */
function HomeBtn({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-foreground/70 transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
    >
      <House size={17} weight="regular" />
    </button>
  );
}

export const SPELL_LANGS: Array<{ value: string; label: string }> = [
  { value: "auto", label: "" }, // filled from the dictionary at render time
  { value: "en", label: "English" },
  { value: "ar", label: "العربية" },
  { value: "tr", label: "Türkçe" },
  { value: "de", label: "Deutsch" },
  { value: "fr", label: "Français" },
  { value: "es", label: "Español" },
  { value: "pt", label: "Português" },
  { value: "it", label: "Italiano" },
];

/** Shows each date format as today's date, so the menu reads as a preview. */
function previewDate(format: string, locale: keyof typeof LOCALE_TAGS): string {
  return formatDate(new Date(), format, LOCALE_TAGS[locale]);
}

// Memoized so per-keystroke Editor re-renders (tick/docInfo/saveStatus) skip
// this ~700-line tree — every prop Editor passes is referentially stable.
function MenuBar({
  headerCollapsed = false,
  viewRef, schema, onPrint,
  marginPreset, onMarginPreset, onCustomMargins,
  pageOrientation, onPageOrientationChange, onSectionLayout, onTabStops, onInsertTab, onInsertColumnBreak,
  docTitle, onTitleChange, onNewDoc, onShowHome, onNewFromTemplate, onOpenFile, onExport,
  onSave, onCopyLink, onRenameDoc, onDeleteDoc, onReplace,
  onShowVersions, onShowShortcuts, onShowAbout, onFind,
  onParagraph, onStyles, onTableProperties, onHeaderFooter, onInsertTable, onPageBreakAdd, onLinkAdd, onImageAdd, onImageUrlAdd, onInsertTextBox,
  onInsertDivider, onInsertSymbol, onInsertDate, onInsertVariable,
  onLineSpacing, onClearFormatting,
  zoomPercent, onZoomChange,
  showToolbar, onToggleToolbar, showRuler, onToggleRuler, showSectionMarkers, onToggleSectionMarkers,
  showImageLayers, onToggleImageLayers,
  spellcheckOn, onToggleSpellcheck,
  spellLang, onSpellLangChange,
  onChangeCase, onInsertTOC, onReference, onNote, onBibliography, onUpdateReferences,
  readingAloud, onToggleReadAloud,
  focusMode, onToggleFocusMode,
  printHeaderFooter, onTogglePrintHeaderFooter,
  pageNumbers, onPageNumbersChange, pageNumberFormat, onPageNumberFormatChange,
  isDark, onToggleDark,
  user, onLogin, onLogout, onOpenProfile,
  embedded = false, titleBar = true, hostMenu, menuRowWide = false, canImport = true, canExport = true, canExportPdf = true, canVersions = true, canTemplates = true,
}: MenuBarProps) {
  const t = useT();
  const isMac = useSyncExternalStore(subscribePlatform, macPlatform, serverPlatform);
  const { locale, setLocale } = useLocale();
  const cmd = (command: (state: EditorState, dispatch?: (tr: Transaction) => void) => boolean) => {
    const v = viewRef.current;
    if (!v) return;
    command(v.state, v.dispatch);
    v.focus();
  };

  const applyColor = (markName: "textColor" | "bgColor", color: string) => {
    const v = viewRef.current;
    if (!v || v.state.selection.empty) return;
    const mt = schema.marks[markName];
    const tr = v.state.tr;
    v.state.selection.ranges.forEach(({ $from, $to }: any) => {
      tr.removeMark($from.pos, $to.pos, mt);
      tr.addMark($from.pos, $to.pos, mt.create({ color }));
    });
    v.dispatch(tr); v.focus();
  };

  const removeColor = (markName: "textColor" | "bgColor") => {
    const v = viewRef.current;
    if (!v || v.state.selection.empty) return;
    const mt = schema.marks[markName];
    const tr = v.state.tr;
    v.state.selection.ranges.forEach(({ $from, $to }: any) => tr.removeMark($from.pos, $to.pos, mt));
    v.dispatch(tr); v.focus();
  };

  // Programmatic paste via the async Clipboard API (execCommand("paste") is
  // blocked in modern browsers). Falls back to a hint when permission is denied.
  const pasteFromClipboard = async () => {
    const v = viewRef.current;
    if (!v) return;
    v.focus();
    try {
      if (navigator.clipboard?.read) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          if (item.types.includes("text/html")) {
            const html = await (await item.getType("text/html")).text();
            v.pasteHTML(html);
            return;
          }
        }
      }
      const text = await navigator.clipboard.readText();
      if (text) v.pasteText(text);
    } catch {
      toast.warning(t.toast.pasteBlocked);
    }
  };

  const cutOrCopy = (command: "cut" | "copy") => {
    const v = viewRef.current;
    if (!v) return;
    v.focus();
    document.execCommand(command);
  };

  const pastePlainFromClipboard = async () => {
    const v = viewRef.current;
    if (!v) return;
    v.focus();
    try {
      const text = await navigator.clipboard.readText();
      if (text) v.pasteText(text);
    } catch {
      toast.warning(t.toast.pastePlainBlocked);
    }
  };

  const print = () => onPrint?.();

  const TRIGGER = "text-sm font-normal px-0 py-1 h-7";

  // Signed-in users get the start screen; guests have no document library, so
  // Home simply takes them to the landing page.
  const titleInputRef = useRef<HTMLInputElement>(null);
  const restoreEditorAfterReferenceUpdate = useRef(false);
  const insertTriggerRef = useRef<HTMLButtonElement>(null);
  const slot = useSyncExternalStore(hostMenu?.slot.subscribe ?? noSlot, hostMenu?.slot.getSnapshot ?? nullSlot, nullSlot);
  const watchNarrow = !!hostMenu || menuRowWide;
  const narrow = useSyncExternalStore(watchNarrow ? subscribeNarrow : noSlot, watchNarrow ? narrowNow : serverPlatform, serverPlatform);
  // the menus as submenus of one button: the host's (a narrowOnly host's on a phone only, once its
  // slot is there), or the menu row's own on a phone
  const hostNow = !!hostMenu && (!hostMenu.narrowOnly || (narrow && slot !== null));
  const folded = !hostNow && menuRowWide && narrow;
  const hosted = hostNow || folded;

  const goHome = () => {
    if (user || embedded) onShowHome();
    else window.location.href = "/";
  };

  // The seven menus: the menu row's, or the submenus of the host's menu button.
  const menuGroups = (
    <>
      {/* File */}
      <MenuGroup label={t.menu.file} sub={hosted} triggerClass={TRIGGER}>
          <MenubarItem onClick={goHome}>{t.file.home}</MenubarItem>
          {(!embedded || canTemplates || canImport) && <MenubarSeparator />}
          {!embedded && <MenubarItem onClick={onNewDoc}>{t.file.new}</MenubarItem>}
          {canTemplates && <MenubarSub>
            <MenubarSubTrigger>{t.file.newFromTemplate}</MenubarSubTrigger>
            <MenubarSubContent className="max-h-[70dvh] overflow-y-auto">
              {getTemplates(locale).map((t) => (
                <MenubarItem key={t.id} onClick={() => onNewFromTemplate({ name: t.name, html: t.html })}>
                  <div>
                    <div>{t.name}</div>
                    <div className="text-xs text-muted-foreground">{t.description}</div>
                  </div>
                </MenubarItem>
              ))}
            </MenubarSubContent>
          </MenubarSub>}
          {canImport && <MenubarItem onClick={onOpenFile}>
            {t.file.open} <MenubarShortcut>Ctrl+O</MenubarShortcut>
          </MenubarItem>}
          <MenubarSeparator />
          <MenubarItem onClick={onSave}>
            {t.file.saveNow} <MenubarShortcut>Ctrl+S</MenubarShortcut>
          </MenubarItem>
          {canVersions && <MenubarItem onClick={onShowVersions}>{t.file.versionHistory}</MenubarItem>}
          <MenubarSeparator />
          <MenubarItem onClick={onRenameDoc}>{t.file.rename}</MenubarItem>
          {!embedded && <MenubarItem onClick={onCopyLink}>{t.file.copyLink}</MenubarItem>}
          <MenubarSeparator />
          {canExport && <MenubarSub>
            <MenubarSubTrigger>{t.file.export}</MenubarSubTrigger>
            <MenubarSubContent>
              <MenubarItem onClick={() => onExport("docx")}>{t.file.exportDocx}</MenubarItem>
              {canExportPdf && <MenubarItem onClick={() => onExport("pdf")}>{t.file.exportPdf}</MenubarItem>}
              <MenubarItem onClick={() => onExport("rtf")}>{t.file.exportRtf}</MenubarItem>
              <MenubarItem onClick={() => onExport("html")}>{t.file.exportHtml}</MenubarItem>
              <MenubarItem onClick={() => onExport("md")}>{t.file.exportMd}</MenubarItem>
              <MenubarItem onClick={() => onExport("txt")}>{t.file.exportTxt}</MenubarItem>
            </MenubarSubContent>
          </MenubarSub>}
          {canExport && <MenubarSeparator />}
          {/* Everything about the paper itself lives in one place. */}
          <MenubarSub>
            <MenubarSubTrigger>{t.file.pageSetup}</MenubarSubTrigger>
            <MenubarSubContent>
              <MenubarCheckboxItem
                checked={pageOrientation === "portrait"}
                onClick={() => onPageOrientationChange("portrait")}
              >
                {t.file.portrait}
              </MenubarCheckboxItem>
              <MenubarCheckboxItem
                checked={pageOrientation === "landscape"}
                onClick={() => onPageOrientationChange("landscape")}
              >
                {t.file.landscape}
              </MenubarCheckboxItem>
              <MenubarSeparator />
              {MARGIN_PRESETS.map(p=><MenubarCheckboxItem key={p.id} checked={marginPreset===p.id} onClick={()=>onMarginPreset(p.id)}>
                <div><div>{t.margins[p.id]}</div><div className="text-[10px] text-muted-foreground">{t.margins.top}: {(p.margins.top*2.54/1440).toFixed(2)} · {t.margins.left}: {(p.margins.left*2.54/1440).toFixed(2)}</div></div>
              </MenubarCheckboxItem>)}
              <MenubarSeparator/>
              <MenubarItem onClick={onSectionLayout}>{sectionLabels(locale).title}…</MenubarItem>
              <MenubarItem onClick={onCustomMargins}>{t.margins.custom}</MenubarItem>
            </MenubarSubContent>
          </MenubarSub>
          <MenubarSub>
            <MenubarSubTrigger>{t.file.pageNumbers}</MenubarSubTrigger>
            <MenubarSubContent>
              {PAGE_NUMBER_POSITIONS.map((position) => (
                <MenubarCheckboxItem
                  key={position}
                  checked={pageNumbers === position}
                  onCheckedChange={() => onPageNumbersChange(position)}
                >
                  {t.file.pageNumberPosition[position]}
                </MenubarCheckboxItem>
              ))}
              <MenubarSeparator />
              {PAGE_NUMBER_FORMATS.map((format) => (
                <MenubarCheckboxItem
                  key={format}
                  checked={pageNumberFormat === format}
                  disabled={pageNumbers === "off"}
                  onCheckedChange={() => onPageNumberFormatChange(format)}
                >
                  {t.file.pageNumberFormat[format]}
                </MenubarCheckboxItem>
              ))}
            </MenubarSubContent>
          </MenubarSub>
          {/* Plain item + trailing check: keeps the label flush-left with its
              sibling items (checkbox items reserve leading indicator space). */}
          <MenubarItem onClick={onTogglePrintHeaderFooter} aria-checked={printHeaderFooter} role="menuitemcheckbox">
            {t.file.printHeaderFooter}
            {printHeaderFooter && <MenubarShortcut><Check size={14} /></MenubarShortcut>}
          </MenubarItem>
          <MenubarItem onClick={print}>
            {t.file.print} <MenubarShortcut>Ctrl+P</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem variant="destructive" onClick={onDeleteDoc}>
            {t.file.deleteDoc}
          </MenubarItem>
      </MenuGroup>

      {/* Edit */}
      <MenuGroup label={t.menu.edit} sub={hosted} triggerClass={TRIGGER}>
          <MenubarItem onClick={() => cmd(undo)}>
            {t.edit.undo} <MenubarShortcut>Ctrl+Z</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onClick={() => cmd(redo)}>
            {t.edit.redo} <MenubarShortcut>Ctrl+Y</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => cutOrCopy("cut")}>
            {t.edit.cut} <MenubarShortcut>Ctrl+X</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onClick={() => cutOrCopy("copy")}>
            {t.edit.copy} <MenubarShortcut>Ctrl+C</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onClick={pasteFromClipboard}>
            {t.edit.paste} <MenubarShortcut>Ctrl+V</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onClick={pastePlainFromClipboard}>
            {t.edit.pastePlain} <MenubarShortcut>Ctrl+Shift+V</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={onFind}>
            {t.edit.find} <MenubarShortcut>Ctrl+F</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onClick={onReplace}>
            {t.edit.replace} <MenubarShortcut>Ctrl+H</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => {
            const v = viewRef.current;
            if (!v) return;
            const { tr, doc } = v.state;
            v.dispatch(tr.setSelection(new AllSelection(doc)));
            v.focus();
          }}>
            {t.edit.selectAll} <MenubarShortcut>Ctrl+A</MenubarShortcut>
          </MenubarItem>
      </MenuGroup>

      {/* View */}
      <MenuGroup label={t.menu.view} sub={hosted} triggerClass={TRIGGER}>
          <MenubarSub>
            <MenubarSubTrigger>{t.view.zoom}</MenubarSubTrigger>
            <MenubarSubContent>
              {ZOOM_LEVELS.map((z) => (
                <MenubarCheckboxItem key={z} checked={zoomPercent === z} onClick={() => onZoomChange(z)}>
                  {z}%
                </MenubarCheckboxItem>
              ))}
            </MenubarSubContent>
          </MenubarSub>
          <MenubarSeparator />
          {/* What is visible around the page */}
          <MenubarCheckboxItem checked={showToolbar} onClick={onToggleToolbar}>
            {t.view.toolbar}
          </MenubarCheckboxItem>
          <MenubarCheckboxItem checked={showImageLayers} onClick={onToggleImageLayers}>
            {t.image.layersTitle}
          </MenubarCheckboxItem>
          <MenubarCheckboxItem checked={showSectionMarkers} onClick={onToggleSectionMarkers}>{sectionLabels(locale).showBoundaries}</MenubarCheckboxItem>
          <MenubarCheckboxItem checked={showRuler} onCheckedChange={onToggleRuler}>
            {t.view.ruler}
          </MenubarCheckboxItem>
          <MenubarSeparator />
          {/* Spellcheck and its language belong together */}
          <MenubarCheckboxItem checked={spellcheckOn} onClick={onToggleSpellcheck}>
            {t.view.spellcheck}
          </MenubarCheckboxItem>
          <MenubarSub>
            <MenubarSubTrigger>{t.view.spellcheckLanguage}</MenubarSubTrigger>
            <MenubarSubContent>
              {SPELL_LANGS.map((l) => (
                <MenubarCheckboxItem key={l.value} checked={spellLang === l.value} onClick={() => onSpellLangChange(l.value)}>
                  {l.value === "auto" ? t.view.automatic : l.label}
                </MenubarCheckboxItem>
              ))}
            </MenubarSubContent>
          </MenubarSub>
          {!embedded && <MenubarSeparator />}
          {!embedded && <MenubarSub>
            <MenubarSubTrigger>{t.locale.label}</MenubarSubTrigger>
            <MenubarSubContent>
              {LOCALES.map((code) => (
                <MenubarCheckboxItem
                  key={code}
                  checked={locale === code}
                  onClick={() => setLocale(code)}
                >
                  {LOCALE_NAMES[code]}
                </MenubarCheckboxItem>
              ))}
            </MenubarSubContent>
          </MenubarSub>}
          <MenubarSeparator />
          {/* Reading / writing modes */}
          {!embedded && <MenubarCheckboxItem checked={isDark} onClick={onToggleDark}>
            {t.view.darkMode}
          </MenubarCheckboxItem>}
          <MenubarCheckboxItem checked={focusMode} onClick={onToggleFocusMode}>
            {t.view.focusMode}
          </MenubarCheckboxItem>
          <MenubarCheckboxItem checked={readingAloud} onClick={onToggleReadAloud}>
            {t.view.readAloud}
          </MenubarCheckboxItem>
          <MenubarSeparator />
          <MenubarItem
            onClick={() => {
              if (document.fullscreenElement) document.exitFullscreen?.();
              else document.documentElement.requestFullscreen?.();
            }}
          >
            {t.view.fullScreen} <MenubarShortcut>F11</MenubarShortcut>
          </MenubarItem>
      </MenuGroup>

      {/* Insert */}
      <MenuGroup label={t.menu.insert} sub={hosted} triggerClass={TRIGGER} triggerRef={insertTriggerRef} contentProps={{ onCloseAutoFocus: event => {
          if (!restoreEditorAfterReferenceUpdate.current) return;
          restoreEditorAfterReferenceUpdate.current = false;
          event.preventDefault();
          const view = viewRef.current, active = document.activeElement;
          if (view && !view.isDestroyed && active !== view.dom && (active === document.body || active === insertTriggerRef.current || (event.currentTarget instanceof HTMLElement && event.currentTarget.contains(active)))) view.focus();
        }}}>
          <MenubarItem onClick={onLinkAdd}>
            {t.insert.link} <MenubarShortcut>Ctrl+K</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onClick={onImageAdd}>{t.insert.pictureFile}</MenubarItem>
          {onImageUrlAdd && <MenubarItem onClick={onImageUrlAdd}>{t.insert.pictureUrl}</MenubarItem>}
          <MenubarItem onClick={onInsertTextBox}>{textBoxLabels(locale).insert}</MenubarItem>
          <MenubarItem onClick={() => onInsertTable(3, 3)}>{`${t.insert.table} (${t.tableMenu.rowsByCols(3, 3)})`}</MenubarItem>
          <MenubarItem onClick={onHeaderFooter}>{t.running.title}…</MenubarItem>
          <MenubarItem onClick={onInsertTOC}>{t.insert.tableOfContents}…</MenubarItem>
          <MenubarItem onClick={() => onReference("bookmark")}>{referenceLabels(locale).bookmark}…</MenubarItem>
          <MenubarItem onClick={() => onReference("caption")}>{referenceLabels(locale).caption}…</MenubarItem>
          <MenubarItem onClick={() => onReference("reference")}>{referenceLabels(locale).reference}…</MenubarItem>
          <MenubarItem onClick={() => { restoreEditorAfterReferenceUpdate.current = true; onUpdateReferences(); }}>{referenceLabels(locale).update}</MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={onBibliography}>{bibliographyLabel(locale, "Sources and bibliography") + "…"}</MenubarItem>
          <MenubarItem onClick={() => onNote("insert")}>{noteLabels(locale).insert}…</MenubarItem>
          <MenubarItem onClick={() => onNote("edit")}>{noteLabels(locale).edit}…</MenubarItem>
          <MenubarItem onClick={() => onNote("settings")}>{noteLabels(locale).settings}…</MenubarItem>
          {FOOTNOTE_EDITING_ENABLED && <>
            <MenubarItem onClick={() => onNote("insert", "footnote")}>{noteLabels(locale).footnoteInsert}…</MenubarItem>
            <MenubarItem onClick={() => onNote("edit", "footnote")}>{noteLabels(locale).footnoteEdit}…</MenubarItem>
            <MenubarItem onClick={() => onNote("settings", "footnote")}>{noteLabels(locale).footnoteSettings}…</MenubarItem>
          </>}
          <MenubarSeparator />
          <MenubarItem onClick={onInsertDivider}>{t.insert.horizontalLine}</MenubarItem>
          <MenubarItem onClick={onInsertTab}>{tabLabels(locale).insertTab}<MenubarShortcut>{isMac ? "⌘⌥T" : "Ctrl+Alt+T"}</MenubarShortcut></MenubarItem>
          <MenubarItem onClick={onPageBreakAdd}>{t.insert.pageBreak}</MenubarItem>
          <MenubarItem onClick={onInsertColumnBreak}>{sectionLabels(locale).insertColumnBreak}<MenubarShortcut>{isMac ? "⌘⇧↵" : "Ctrl+Shift+Enter"}</MenubarShortcut></MenubarItem>
          <MenubarItem onClick={onSectionLayout}>{sectionLabels(locale).title}…</MenubarItem>
          <MenubarSeparator />
          <MenubarSub>
            <MenubarSubTrigger>{t.insert.symbol}</MenubarSubTrigger>
            <MenubarSubContent className="min-w-0">
              <div className="grid grid-cols-6 gap-0.5 p-1">
                {SYMBOLS.map((sym) => (
                  <button key={sym} type="button"
                    onClick={() => onInsertSymbol(sym)}
                    className="h-7 w-7 rounded text-sm hover:bg-accent hover:text-accent-foreground">
                    {sym}
                  </button>
                ))}
              </div>
            </MenubarSubContent>
          </MenubarSub>
          <MenubarItem onClick={onInsertDate}>{t.insert.dateTime}</MenubarItem>
          {/* The same values `[[name]]` / `[[today::…]]` produce while typing —
              here so the date formats are pickable instead of memorised. */}
          <MenubarSub>
            <MenubarSubTrigger>{t.insert.variable}</MenubarSubTrigger>
            <MenubarSubContent>
              <MenubarItem onClick={() => onInsertVariable("name")}>
                {t.insert.variableName} <MenubarShortcut>[[name]]</MenubarShortcut>
              </MenubarItem>
              <MenubarItem onClick={() => onInsertVariable("email")}>
                {t.insert.variableEmail} <MenubarShortcut>[[email]]</MenubarShortcut>
              </MenubarItem>
              <MenubarSeparator />
              {DATE_FORMATS.map((fmt) => (
                <MenubarItem key={fmt} onClick={() => onInsertVariable("today", fmt)}>
                  {previewDate(fmt, locale)} <MenubarShortcut>{fmt}</MenubarShortcut>
                </MenubarItem>
              ))}
            </MenubarSubContent>
          </MenubarSub>
      </MenuGroup>

      {/* Format */}
      <MenuGroup label={t.menu.format} sub={hosted} triggerClass={TRIGGER}>
          <MenubarItem onClick={() => cmd(toggleMark(schema.marks.strong))}>
            {t.format.bold} <MenubarShortcut>Ctrl+B</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onClick={() => cmd(toggleMark(schema.marks.em))}>
            {t.format.italic} <MenubarShortcut>Ctrl+I</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onClick={() => cmd(toggleMark(schema.marks.underline))}>
            {t.format.underline} <MenubarShortcut>Ctrl+U</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onClick={() => cmd(toggleMark(schema.marks.strikethrough))}>
            {t.format.strikethrough}
          </MenubarItem>
          <MenubarItem onClick={() => cmd(toggleMark(schema.marks.superscript))}>
            {t.format.superscript} <MenubarShortcut>Ctrl+.</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onClick={() => cmd(toggleMark(schema.marks.subscript))}>
            {t.format.subscript} <MenubarShortcut>Ctrl+,</MenubarShortcut>
          </MenubarItem>
          <MenubarSub>
            <MenubarSubTrigger>{t.format.changeCase}</MenubarSubTrigger>
            <MenubarSubContent>
              <MenubarItem onClick={() => onChangeCase("sentence")}>{t.format.sentenceCase}</MenubarItem>
              <MenubarItem onClick={() => onChangeCase("lower")}>{t.format.lowercase}</MenubarItem>
              <MenubarItem onClick={() => onChangeCase("upper")}>{t.format.uppercase}</MenubarItem>
              <MenubarItem onClick={() => onChangeCase("title")}>{t.format.titleCase}</MenubarItem>
            </MenubarSubContent>
          </MenubarSub>
          <MenubarSeparator />
          <MenubarSub>
            <MenubarSubTrigger>{t.format.textColor}</MenubarSubTrigger>
            <MenubarSubContent className="min-w-0">
              <div className="grid grid-cols-4 gap-1 p-1.5">
                {TEXT_COLORS.map((c) => (
                  <button key={c} type="button" title={c}
                    onClick={() => applyColor("textColor", c)}
                    className="h-6 w-6 rounded border border-black/10"
                    style={{ backgroundColor: c }} />
                ))}
              </div>
              <MenubarSeparator />
              <MenubarItem onClick={() => removeColor("textColor")}>{t.format.automatic}</MenubarItem>
            </MenubarSubContent>
          </MenubarSub>
          <MenubarSub>
            <MenubarSubTrigger>{t.format.highlight}</MenubarSubTrigger>
            <MenubarSubContent className="min-w-0">
              <div className="grid grid-cols-3 gap-1 p-1.5">
                {HIGHLIGHTS.map((c) => (
                  <button key={c} type="button" title={c}
                    onClick={() => applyColor("bgColor", c)}
                    className="h-6 w-6 rounded border border-black/10"
                    style={{ backgroundColor: c }} />
                ))}
              </div>
              <MenubarSeparator />
              <MenubarItem onClick={() => removeColor("bgColor")}>{t.format.noHighlight}</MenubarItem>
            </MenubarSubContent>
          </MenubarSub>
          <MenubarSeparator />
          <MenubarSub>
            <MenubarSubTrigger>{t.format.align}</MenubarSubTrigger>
            <MenubarSubContent>
              <MenubarItem onClick={() => setTextAlign(viewRef.current, schema, "left")}>
                {t.format.alignLeft} <MenubarShortcut>Ctrl+Shift+L</MenubarShortcut>
              </MenubarItem>
              <MenubarItem onClick={() => setTextAlign(viewRef.current, schema, "center")}>
                {t.format.alignCenter} <MenubarShortcut>Ctrl+Shift+E</MenubarShortcut>
              </MenubarItem>
              <MenubarItem onClick={() => setTextAlign(viewRef.current, schema, "right")}>
                {t.format.alignRight} <MenubarShortcut>Ctrl+Shift+R</MenubarShortcut>
              </MenubarItem>
              <MenubarItem onClick={() => setTextAlign(viewRef.current, schema, "justify")}>
                {t.format.alignJustify} <MenubarShortcut>Ctrl+Shift+J</MenubarShortcut>
              </MenubarItem>
            </MenubarSubContent>
          </MenubarSub>
          <MenubarItem onClick={() => adjustIndent(viewRef.current, schema, 1)}>
            {t.format.increaseIndent} <MenubarShortcut>Tab</MenubarShortcut>
          </MenubarItem>
          <MenubarItem onClick={() => adjustIndent(viewRef.current, schema, -1)}>
            {t.format.decreaseIndent} <MenubarShortcut>Shift+Tab</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => cmd(wrapInList(schema.nodes.bullet_list))}>
            {t.format.bulletList}
          </MenubarItem>
          <MenubarItem onClick={() => cmd(wrapInList(schema.nodes.ordered_list))}>
            {t.format.numberedList}
          </MenubarItem>
          <MenubarSub>
            <MenubarSubTrigger>{t.format.lineSpacing}</MenubarSubTrigger>
            <MenubarSubContent>
              {LINE_SPACINGS.map((ls) => {
                const label =
                  ls.key === "single" ? `${t.format.single} (1.0)`
                  : ls.key === "double" ? "2.0"
                  : ls.key === "reset" ? t.format.default
                  : ls.num!;
                return (
                  <MenubarItem key={label} onClick={() => onLineSpacing(ls.value)}>
                    {label}
                  </MenubarItem>
                );
              })}
            </MenubarSubContent>
          </MenubarSub>
          <MenubarSeparator />
          <MenubarItem onClick={onTabStops}>{tabLabels(locale).title}…</MenubarItem>
          <MenubarItem onClick={onParagraph}>{t.paragraph.title}…</MenubarItem>
          <MenubarItem onClick={onStyles}>{t.styles.title}…</MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={onClearFormatting}>
            {t.format.clearFormatting}
          </MenubarItem>
      </MenuGroup>

      {/* Table */}
      <MenuGroup label={t.menu.table} sub={hosted} triggerClass={TRIGGER}>
          <MenubarSub>
            <MenubarSubTrigger>{t.tableMenu.insertTable}</MenubarSubTrigger>
            <MenubarSubContent>
              <MenubarItem onClick={() => onInsertTable(2, 2)}>{t.tableMenu.rowsByCols(2, 2)}</MenubarItem>
              <MenubarItem onClick={() => onInsertTable(3, 3)}>{t.tableMenu.rowsByCols(3, 3)}</MenubarItem>
              <MenubarItem onClick={() => onInsertTable(4, 4)}>{t.tableMenu.rowsByCols(4, 4)}</MenubarItem>
              <MenubarItem onClick={() => onInsertTable(5, 3)}>{t.tableMenu.rowsByCols(5, 3)}</MenubarItem>
            </MenubarSubContent>
          </MenubarSub>
          <MenubarSeparator />
          <MenubarItem onClick={onTableProperties}>{t.tableProperties.title}</MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => cmd(addRowBefore)}>{t.tableMenu.rowAbove}</MenubarItem>
          <MenubarItem onClick={() => cmd(addRowAfter)}>{t.tableMenu.rowBelow}</MenubarItem>
          <MenubarItem onClick={() => cmd(addColumnBefore)}>{t.tableMenu.columnLeft}</MenubarItem>
          <MenubarItem onClick={() => cmd(addColumnAfter)}>{t.tableMenu.columnRight}</MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => cmd(mergeCells)}>{t.tableMenu.mergeCells}</MenubarItem>
          <MenubarItem onClick={() => cmd(splitCell)}>{t.tableMenu.splitCell}</MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => cmd(toggleHeaderRow)}>{t.tableMenu.toggleHeaderRow}</MenubarItem>
          <MenubarItem onClick={() => cmd(toggleHeaderColumn)}>{t.tableMenu.toggleHeaderColumn}</MenubarItem>
          <MenubarSeparator />
          <MenubarItem onClick={() => cmd(deleteRow)}>{t.tableMenu.deleteRow}</MenubarItem>
          <MenubarItem onClick={() => cmd(deleteColumn)}>{t.tableMenu.deleteColumn}</MenubarItem>
          <MenubarItem variant="destructive" onClick={() => cmd(deleteTable)}>{t.tableMenu.deleteTable}</MenubarItem>
      </MenuGroup>

      {/* Help */}
      <MenuGroup label={t.menu.help} sub={hosted} triggerClass={TRIGGER}>
          <MenubarItem onClick={onShowShortcuts}>{t.help.shortcuts}</MenubarItem>
          {!embedded && <MenubarSeparator />}
          {!embedded && <MenubarItem onClick={onShowAbout}>{t.help.about}</MenubarItem>}
      </MenuGroup>
    </>
  );

  // The menus under one menu button: the host's (in its bar) or the menu row's own on a phone
  const menuButton = (trigger: ReactElement) => (
          <Menubar className="h-auto border-0 bg-transparent p-0 shadow-none">
            <MenubarMenu>
              <MenubarTrigger asChild>{trigger}</MenubarTrigger>
              <MenubarContent
                className="w-[13rem]"
                onCloseAutoFocus={(event) => {
                  // back to the text after a command, as a click in the menu row would leave it;
                  // a dialog a command opened keeps its focus
                  restoreEditorAfterReferenceUpdate.current = false;
                  const view = viewRef.current, active = document.activeElement;
                  if (!view || view.isDestroyed) return;
                  event.preventDefault();
                  if (active === null || active === document.body || (event.currentTarget instanceof HTMLElement && event.currentTarget.contains(active))) view.focus();
                }}
              >
                <MenubarSubOffset value={narrow ? STACKED_SUB_OFFSET : undefined}>{menuGroups}</MenubarSubOffset>
              </MenubarContent>
            </MenubarMenu>
          </Menubar>
  );

  if (hostMenu && hostNow) return slot ? createPortal(menuButton(hostMenu.trigger), slot) : null;

  return (
    <div className="border-b border-border bg-card">
      {/* Top bar: brand on the left, document title centered, account on the right */}
      {titleBar && <div className="editor-title-bar" data-collapsed={headerCollapsed} aria-hidden={headerCollapsed} inert={headerCollapsed}>
      <div className="min-h-0 overflow-hidden">
      <div className="relative flex min-h-9 flex-wrap items-center border-b border-border/60 px-3 sm:h-9 sm:flex-nowrap">
        {!embedded && <div className="flex min-w-0 items-center gap-1.5">
          <span className="font-brand shrink-0 select-none leading-none">
            <span className="text-lg font-bold tracking-tight text-foreground dark:text-[#FFFFE3]">EDTR</span>
            <span className="text-sm font-semibold tracking-wider text-muted-foreground dark:text-[#FFFFE3]/70">DOCS</span>
          </span>
          {menuRowWide && <HomeBtn onClick={goHome} label={t.header.home} />}
        </div>}
        <div className="pointer-events-none order-last flex w-full items-center justify-center border-t border-border/60 py-1 sm:absolute sm:inset-x-0 sm:order-none sm:w-auto sm:border-0 sm:py-0">
          <div className="group pointer-events-auto flex items-center">
            <input
              ref={titleInputRef}
              data-document-title
              dir="auto"
              value={docTitle}
              onChange={(e) => onTitleChange(e.target.value)}
              onFocus={(e) => e.target.select()}
              spellCheck={false}
              aria-label={t.header.documentTitle}
              className="w-[220px] max-w-[70vw] sm:max-w-[42vw] truncate rounded border border-transparent bg-transparent px-2 py-0.5 text-center text-[13px] text-foreground/80 outline-none hover:border-border focus:border-border focus:bg-background"
            />
            <button
              type="button"
              aria-label={t.header.renameDocument}
              onClick={() => { titleInputRef.current?.focus(); titleInputRef.current?.select(); }}
              className="ms-0.5 rounded p-1 text-muted-foreground opacity-60 transition-opacity hover:bg-accent hover:text-foreground group-focus-within:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring"
            >
              <PencilSimple size={13} />
            </button>
          </div>
        </div>
        {!embedded && <div className="ms-auto flex items-center gap-1.5">
          <Select value={locale} onValueChange={(v) => setLocale(v as typeof locale)}>
            <SelectTrigger
              size="sm"
              aria-label={t.locale.label}
              title={t.locale.label}
              className="h-6 border-transparent bg-transparent px-1.5 text-[11px] text-foreground/70 shadow-none hover:border-border hover:bg-background"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {LOCALES.map((code) => (
                <SelectItem key={code} value={code} className="text-xs">
                  {LOCALE_NAMES[code]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {user ? (
            <AccountMenu user={user} onOpenProfile={onOpenProfile} onLogout={onLogout} />
          ) : (
            <button
              type="button"
              onClick={onLogin}
              className="flex items-center gap-1 rounded px-2 py-0.5 text-xs transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              <SignIn size={13} /> {t.header.logIn}
            </button>
          )}
        </div>}
      </div>
      </div>
      </div>}
      {/* Menu row stays available while the title bar is collapsed. Over the grouped toolbar it
          runs full width from the left, as the toolbar does; a phone folds it into one button. */}
      {menuRowWide ? (
        <div data-edtr-menu-row="" className="flex h-8 items-center gap-1 px-3">
          {/* Home sits by the EDTRDocs name in the title bar; an embed's host has its own */}
          {!embedded && !titleBar && <HomeBtn onClick={goHome} label={t.header.home} />}
          {folded ? menuButton(
            <button type="button" aria-label={t.header.menu} title={t.header.menu} data-edtr-menu=""
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-foreground/70 transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring data-[state=open]:bg-accent data-[state=open]:text-accent-foreground">
              <List size={17} aria-hidden="true" />
            </button>
          ) : (
            <Menubar className="h-8 gap-[14px] rounded-none border-0 bg-transparent p-0 shadow-none">
              {menuGroups}
            </Menubar>
          )}
        </div>
      ) : (
      <Menubar className="h-8 rounded-none border-0 bg-transparent px-0">
      <div className="max-w-[800px] w-full mx-auto flex items-center gap-[15px]">
      <HomeBtn onClick={goHome} label={t.header.home} />
      {menuGroups}
      </div>
      </Menubar>
      )}
    </div>
  );
}

export default memo(MenuBar);

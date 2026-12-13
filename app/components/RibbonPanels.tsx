"use client";

/*
 * The one-row toolbar's tabs other than Home (features.compactToolbar): Insert
 * (after the toolbar's own Insert group), Layout and View, as Mornin Sheets'
 * ribbon shows its tabs; and the File menu, which drops down from the start of
 * the tab row instead of filling the row (tab "file"). Every control calls a handler the editor
 * already gives the menus (MenuBar), and shows only when the menu shows it:
 * the same embed switches (canImport, canExport, canExportPdf, canVersions,
 * Picture from URL only with remote images). Nothing here is new command
 * logic. The menus stay (☰ in a host's bar): some commands are in both.
 *
 * Rendered as a fragment of groups and separators straight into the toolbar's
 * row, so the row's wrapping (whole groups onto new rows, separators at a row's
 * edge hidden) treats them like the Home groups.
 */
import { useRef, useSyncExternalStore, type ReactNode } from "react";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub,
  DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { MARGIN_PRESETS } from "@/lib/page-margins";
import { sectionLabels } from "@/lib/section-i18n";
import { textBoxLabels } from "@/lib/text-box-i18n";
import { CaretDown } from "./icons";
import { useT, useLocale } from "./I18nProvider";
import {
  LINE_SPACINGS, PAGE_NUMBER_FORMATS, PAGE_NUMBER_POSITIONS, SPELL_LANGS, SYMBOLS, ZOOM_LEVELS, narrowNow, subscribeNarrow,
  type MenuBarProps,
} from "./MenuBar";

import { RIBBON_TAB_CLASS, type RibbonTab } from "./ribbon-tabs";

export type RibbonPanelProps = Pick<MenuBarProps,
  | "viewRef" | "onShowHome" | "onOpenFile" | "onSave" | "onShowVersions" | "onRenameDoc" | "onExport" | "onPrint"
  | "printHeaderFooter" | "onTogglePrintHeaderFooter" | "onDeleteDoc"
  | "onImageUrlAdd" | "onInsertTextBox" | "onHeaderFooter" | "onInsertTOC" | "onInsertSymbol" | "onInsertDate"
  | "pageOrientation" | "onPageOrientationChange" | "marginPreset" | "onMarginPreset" | "onCustomMargins" | "onSectionLayout"
  | "pageNumbers" | "onPageNumbersChange" | "pageNumberFormat" | "onPageNumberFormatChange" | "onLineSpacing" | "onParagraph"
  | "zoomPercent" | "onZoomChange" | "showRuler" | "onToggleRuler" | "showSectionMarkers" | "onToggleSectionMarkers"
  | "showImageLayers" | "onToggleImageLayers" | "spellcheckOn" | "onToggleSpellcheck" | "spellLang" | "onSpellLangChange"
  | "focusMode" | "onToggleFocusMode" | "readingAloud" | "onToggleReadAloud"
  | "canImport" | "canExport" | "canExportPdf" | "canVersions"
> & { tab: Exclude<RibbonTab, "home"> | "file" };

// The File menu is 15rem (240px) wide; on a phone its Export submenu opens over it, 24px in,
// as the ☰ menu's submenus do: beside it there is no room
const FILE_SUB_STACKED = -216;
const wideNow = () => false;

// Sheets' ToolButton with text: 28 px, md radius, the label as the control
const RB = cn(
  "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 text-xs whitespace-nowrap",
  "hover:bg-accent hover:text-accent-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
);

function Group({ label, children }: { label: string; children: ReactNode }) {
  // display: contents, as the toolbar's groups: the items wrap one by one
  return <div role="group" aria-label={label} data-edtr-group data-edtr-contents className="contents">{children}</div>;
}
function Sep() {
  return <div aria-hidden="true" data-edtr-sep className="mx-1 h-5 w-px bg-border shrink-0" />;
}

/** A command: the editor keeps the focus (mousedown), the action runs on click. */
function Cmd({ label, onClick, pressed }: { label: string; onClick: () => void; pressed?: boolean }) {
  return (
    <button type="button" className={RB} aria-pressed={pressed} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      {label}
    </button>
  );
}

/** A menu of choices under a text button with a caret; `onClosed` decides where the focus goes. */
function Drop({ label, onClosed, children }: { label: string; onClosed: (event: Event) => void; children: ReactNode }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" className={RB} onMouseDown={(e) => { if (e.button === 0) e.preventDefault(); }}>
          {label}<CaretDown size={10} aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-[min(70dvh,480px)] overflow-y-auto"
        onCloseAutoFocus={onClosed}
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function RibbonPanel(p: RibbonPanelProps) {
  const t = useT();
  const { locale } = useLocale();
  // Closing a menu returns the focus to the editor, unless the chosen item opened a dialog
  const dialog = useRef(false);
  const toDialog = (fn: () => void) => () => { dialog.current = true; fn(); };
  const onClosed = (event: Event) => {
    event.preventDefault();
    if (dialog.current) { dialog.current = false; return; }
    p.viewRef.current?.focus();
  };
  const drop = (label: string, children: ReactNode) => <Drop label={label} onClosed={onClosed}>{children}</Drop>;
  const section = sectionLabels(locale);
  const narrow = useSyncExternalStore(subscribeNarrow, narrowNow, wideNow);

  // File: a menu under a tab-like button before the tabs, never a row of its own
  if (p.tab === "file") return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" data-edtr-file-menu="" className={cn(RIBBON_TAB_CLASS, "hover:bg-accent data-[state=open]:bg-accent data-[state=open]:text-foreground")}
          onMouseDown={(e) => { if (e.button === 0) e.preventDefault(); }}>
          {t.menu.file}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[15rem] max-w-[calc(100vw-2rem)] max-h-[min(70dvh,560px)] overflow-y-auto" onCloseAutoFocus={onClosed}>
        <DropdownMenuItem onSelect={toDialog(p.onShowHome)}>{t.file.home}</DropdownMenuItem>
        <DropdownMenuSeparator />
        {p.canImport !== false && <DropdownMenuItem onSelect={toDialog(p.onOpenFile)}>{t.file.open}</DropdownMenuItem>}
        <DropdownMenuItem onSelect={p.onSave}>{t.file.saveNow}</DropdownMenuItem>
        {p.canVersions !== false && <DropdownMenuItem onSelect={toDialog(p.onShowVersions)}>{t.file.versionHistory}</DropdownMenuItem>}
        <DropdownMenuItem onSelect={toDialog(p.onRenameDoc)}>{t.file.rename}</DropdownMenuItem>
        {p.canExport !== false && <>
          <DropdownMenuSeparator />
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>{t.file.export}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent sideOffset={narrow ? FILE_SUB_STACKED : undefined} className="max-w-[calc(100vw-2rem)]">
              <DropdownMenuItem onSelect={() => p.onExport("docx")}>{t.file.exportDocx}</DropdownMenuItem>
              {p.canExportPdf !== false && <DropdownMenuItem onSelect={() => p.onExport("pdf")}>{t.file.exportPdf}</DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => p.onExport("rtf")}>{t.file.exportRtf}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => p.onExport("html")}>{t.file.exportHtml}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => p.onExport("md")}>{t.file.exportMd}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => p.onExport("txt")}>{t.file.exportTxt}</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </>}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={toDialog(() => p.onPrint?.())}>{t.file.print}</DropdownMenuItem>
        <DropdownMenuCheckboxItem checked={!!p.printHeaderFooter} onSelect={(e) => e.preventDefault()}
          onCheckedChange={() => p.onTogglePrintHeaderFooter()}>{t.file.printHeaderFooter}</DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={toDialog(p.onDeleteDoc)}>{t.file.deleteDoc}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  if (p.tab === "insert") return (
    <>
      <Sep />
      <Group label={t.menu.insert}>
        {p.onImageUrlAdd && <Cmd label={t.insert.pictureUrl} onClick={p.onImageUrlAdd} />}
        <Cmd label={textBoxLabels(locale).insert} onClick={p.onInsertTextBox} />
        <Cmd label={`${t.running.title}…`} onClick={p.onHeaderFooter} />
        <Cmd label={`${t.insert.tableOfContents}…`} onClick={p.onInsertTOC} />
      </Group>
      <Sep />
      <Group label={t.insert.symbol}>
        {drop(t.insert.symbol, (
          <div className="grid grid-cols-6 gap-0.5 p-1">
            {SYMBOLS.map((sym) => (
              <DropdownMenuItem key={sym} onSelect={() => p.onInsertSymbol(sym)} className="h-7 w-7 justify-center p-0 text-sm">{sym}</DropdownMenuItem>
            ))}
          </div>
        ))}
        <Cmd label={t.insert.dateTime} onClick={p.onInsertDate} />
      </Group>
    </>
  );

  if (p.tab === "layout") return (
    <>
      <Group label={t.file.pageSetup}>
        {drop(t.toolbar.orientation, <>
          <DropdownMenuCheckboxItem checked={p.pageOrientation === "portrait"} onSelect={() => p.onPageOrientationChange("portrait")}>{t.file.portrait}</DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem checked={p.pageOrientation === "landscape"} onSelect={() => p.onPageOrientationChange("landscape")}>{t.file.landscape}</DropdownMenuCheckboxItem>
        </>)}
        {drop(t.toolbar.margins, <>
          {MARGIN_PRESETS.map((m) => (
            <DropdownMenuCheckboxItem key={m.id} checked={p.marginPreset === m.id} onSelect={() => p.onMarginPreset(m.id)}>
              <div><div>{t.margins[m.id]}</div><div className="text-[10px] text-muted-foreground">{t.margins.top}: {(m.margins.top * 2.54 / 1440).toFixed(2)} · {t.margins.left}: {(m.margins.left * 2.54 / 1440).toFixed(2)}</div></div>
            </DropdownMenuCheckboxItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={toDialog(p.onCustomMargins)}>{t.margins.custom}</DropdownMenuItem>
        </>)}
        <Cmd label={`${section.title}…`} onClick={p.onSectionLayout} />
      </Group>
      <Sep />
      <Group label={t.file.pageNumbers}>
        {drop(t.file.pageNumbers, <>
          {PAGE_NUMBER_POSITIONS.map((position) => (
            <DropdownMenuCheckboxItem key={position} checked={p.pageNumbers === position} onSelect={() => p.onPageNumbersChange(position)}>
              {t.file.pageNumberPosition[position]}
            </DropdownMenuCheckboxItem>
          ))}
          <DropdownMenuSeparator />
          {PAGE_NUMBER_FORMATS.map((format) => (
            <DropdownMenuCheckboxItem key={format} checked={p.pageNumberFormat === format} disabled={p.pageNumbers === "off"} onSelect={() => p.onPageNumberFormatChange(format)}>
              {t.file.pageNumberFormat[format]}
            </DropdownMenuCheckboxItem>
          ))}
        </>)}
        <Cmd label={`${t.running.title}…`} onClick={p.onHeaderFooter} />
      </Group>
      <Sep />
      <Group label={t.paragraph.title}>
        {drop(t.format.lineSpacing, <>
          {LINE_SPACINGS.map((ls) => {
            const label = ls.key === "single" ? `${t.format.single} (1.0)` : ls.key === "double" ? "2.0" : ls.key === "reset" ? t.format.default : ls.num!;
            return <DropdownMenuItem key={label} onSelect={() => p.onLineSpacing(ls.value)}>{label}</DropdownMenuItem>;
          })}
        </>)}
        <Cmd label={`${t.paragraph.title}…`} onClick={p.onParagraph} />
      </Group>
    </>
  );

  return (
    <>
      <Group label={t.view.zoom}>
        {drop(`${t.view.zoom} ${p.zoomPercent}%`, <>
          {ZOOM_LEVELS.map((z) => (
            <DropdownMenuCheckboxItem key={z} checked={p.zoomPercent === z} onSelect={() => p.onZoomChange(z)}>{z}%</DropdownMenuCheckboxItem>
          ))}
        </>)}
      </Group>
      <Sep />
      <Group label={t.menu.view}>
        <Cmd label={t.view.ruler} pressed={p.showRuler} onClick={p.onToggleRuler} />
        <Cmd label={section.showBoundaries} pressed={p.showSectionMarkers} onClick={p.onToggleSectionMarkers} />
        <Cmd label={t.image.layersTitle} pressed={p.showImageLayers} onClick={p.onToggleImageLayers} />
      </Group>
      <Sep />
      <Group label={t.view.spellcheck}>
        <Cmd label={t.view.spellcheck} pressed={p.spellcheckOn} onClick={p.onToggleSpellcheck} />
        {drop(t.view.spellcheckLanguage, <>
          {SPELL_LANGS.map((l) => (
            <DropdownMenuCheckboxItem key={l.value} checked={p.spellLang === l.value} onSelect={() => p.onSpellLangChange(l.value)}>
              {l.value === "auto" ? t.view.automatic : l.label}
            </DropdownMenuCheckboxItem>
          ))}
        </>)}
      </Group>
      <Sep />
      <Group label={t.view.focusMode}>
        <Cmd label={t.view.focusMode} pressed={p.focusMode} onClick={p.onToggleFocusMode} />
        <Cmd label={t.view.readAloud} pressed={p.readingAloud} onClick={p.onToggleReadAloud} />
      </Group>
    </>
  );
}

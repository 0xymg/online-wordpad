"use client";
// First, so the editor's base styles precede its feature stylesheets, as when they lived in globals.css.
import "./editor.css";
import { escapeHtmlText, exportBaseName } from "@/lib/export-name";
import { dropRemoteImagesFromSlice } from "@/lib/remote-images";
import { typingCaretPlugin } from "@/lib/typing-caret";
import { nativeKerningPlugin } from "@/lib/native-kerning";

import { alignSelection, imageAlignment, setTextAlign as applyTextAlign } from "@/lib/editor-commands";

import { tabLayoutPlugin, createTabNodeView } from "@/lib/tab-layout";
import { resolveColumnTabGeometry } from "@/lib/column-flow";
import "@/lib/tab-layout.css";
import { insertTabCharacter, tabCharactersPlugin } from "@/lib/tab-node";
import { insertColumnBreak } from "@/lib/column-break";
import { referenceIdentityPlugin } from "@/lib/document-references";
import { REFERENCE_LAYOUT_STATUS_EVENT } from "@/lib/reference-layout";
import { flushDocumentOutputLayout } from "@/lib/document-output-layout";
import { cloneBibliographyDocumentGraph } from "@/lib/document-bibliography";
import { bibliographyPlugin } from "@/lib/document-bibliography";
import { bibliographyLabel } from "@/lib/bibliography-i18n";
import { bibliographyLayoutPlugin } from "@/lib/bibliography-layout";
import { notePlugin } from "@/lib/document-notes";
import { noteSeparatorPlugin } from "@/lib/note-separator";
import "./references.css";
import { referenceLabels } from "@/lib/reference-i18n";
import type { ReferenceDialogMode } from "./ReferencesDialog";
import type { NoteDialogMode, NoteDialogRequest } from "./NotesDialog";
import { insertNote, navigateNoteOwner, type NoteKind } from "@/lib/document-notes";
import { noteKindEditingEnabled } from "@/lib/note-features";
import { noteLabels } from "@/lib/note-labels";
import "./notes.css";
import { parseDocumentHtml, documentModelPlugin, getDocumentModel, projectDocumentModel } from "@/lib/document-model";
import { sectionMarkersPlugin, sectionMarkersKey } from "@/lib/section-markers";
import "./section-markers.css";
import { sectionLabels } from "@/lib/section-i18n";
import { documentSections } from "@/lib/document-sections";
import { MARGIN_PRESETS, marginPreset, setPageMargins, activeSection, requestedMargins, type PageMargins } from "@/lib/page-margins";
import { paragraphStylePlugin, splitTypingBlock } from "@/lib/paragraph-style-plugin";
import { printPageStyle } from "@/lib/print-style";
import { updateRunningNumbering } from "@/lib/running-content";
import { wrapDocumentHtml, type DocumentLayout } from "@/lib/document-layout";
import { useEffect, useLayoutEffect, useRef, useCallback, useMemo, useState, useSyncExternalStore, lazy, Suspense, type CSSProperties } from "react";
import { useReactToPrint } from "react-to-print";
import { DOMSerializer, Node as PMNode } from "prosemirror-model";
import { EditorState, Transaction, AllSelection, TextSelection, NodeSelection } from "prosemirror-state";
import { EditorView, type ViewMutationRecord } from "prosemirror-view";
import type { CropperRef } from "react-advanced-cropper";

// react-colorful ships only when the paper-background popover is opened.
const HexColorPicker = lazy(() =>
  import("react-colorful").then((m) => ({ default: m.HexColorPicker }))
);
const HexColorInput = lazy(() =>
  import("react-colorful").then((m) => ({ default: m.HexColorInput }))
);

// Heavy and rarely used — LazyCropper pulls in react-advanced-cropper AND its
// stylesheet, so neither loads until the crop dialog opens.
const Cropper = lazy(() => import("./LazyCropper"));
import { documentHistory } from "@/lib/editor-history";
import { undo, redo, closeHistory } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { baseKeymap, toggleMark, setBlockType, wrapIn } from "prosemirror-commands";
import { wrapInList, liftListItem, sinkListItem } from "prosemirror-schema-list";
import { inputRules, wrappingInputRule, textblockTypeInputRule, InputRule, emDash, ellipsis, smartQuotes } from "prosemirror-inputrules";
import { tableEditing, columnResizing, goToNextCell, isInTable, findTable, CellSelection, TableMap, TableView } from "prosemirror-tables";
import { mySchema, sanitizeHref, normalizeIndent } from "./editor-schema";
import MenuBar from "./MenuBar";
import "./text-box.css";
import { insertTextBox } from "@/lib/text-box";
import { createTextBoxNodeView } from "@/lib/text-box-node-view";
import Toolbar from "./Toolbar";
import { RIBBON_TAB_CLASS, type RibbonTab } from "./ribbon-tabs";
import ZoomControl, { fitZoom } from "./ZoomControl";
// The tabs' panels load only in a host that turns them on (features.compactToolbar). Once
// fetched (on mount) they render directly: React.lazy alone would leave a tab empty for a
// moment at its first click, even with the module there.
let ribbonPanelLoaded: typeof import("./RibbonPanels").default | null = null;
const loadRibbonPanel = () => import("./RibbonPanels").then((m) => { ribbonPanelLoaded = m.default; return m; });
const LazyRibbonPanel = lazy(loadRibbonPanel);
import TableContextMenu from "./TableContextMenu";
import {
  paginationPlugin, paginationKey, remeasurePagination, COLUMN_LAYOUT_STATUS_EVENT,
  type PageLayoutConfig, type PageNumberPosition, type PageNumberFormat,
} from "./paginationPlugin";
import {
  searchPlugin, setSearch, findNext, findPrev,
  replaceCurrent, replaceAll, clearSearch, getSearchState,
} from "./searchPlugin";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ArrowClockwise, Crop, FlipHorizontal, FlipVertical,
  TextAlignLeft, TextAlignCenter, TextAlignRight,
  Sun, Moon, PencilSimple, Warning, X,
  ArrowSquareOut, LinkBreak,
  ArrowsInSimple,
} from "./icons";
import { cn } from "@/lib/utils";
import { DEFAULT_DOCUMENT_FONT_CSS } from "@/lib/document-font";
import { fixedImageWidth, imagePageAtPoint, imagePageContext, placePageImages } from "@/lib/page-image-position";
import { centerImageOnSheet } from "@/lib/ruler-geometry";
import { imageAnchorOnPage } from "@/lib/image-page-drag";
import { imageVisualElement, applyImageLayout, syncImageSelectionFrame } from "@/lib/image-layout";
import { prepareImageFile, insertWidth } from "@/lib/image-util";
import { imageCaretAfter, insertImagesAtSelection } from "@/lib/image-insertion";
import { OPEN_ACCEPT } from "@/lib/doc-import";
import WelcomeScreen from "./WelcomeScreen";

// Auth/profile dialogs are closed for the vast majority of a session — load
// their chunks only when they are first opened.
const AboutDialog = lazy(() => import("./AboutDialog"));
const HeaderFooterDialog = lazy(() => import("./HeaderFooterDialog"));
const TabsDialog = lazy(() => import("./TabsDialog"));
const TabRuler = lazy(() => import("./TabRuler"));
const ReferencesDialog = lazy(() => import("./ReferencesDialog"));
const BibliographyDialog = lazy(() => import("./BibliographyDialog"));
const NotesDialog = lazy(() => import("./NotesDialog"));
const SectionLayoutDialog = lazy(() => import("./SectionLayoutDialog"));
const PageMarginsDialog = lazy(() => import("./PageMarginsDialog"));
const ImageLayersPanel = lazy(() => import("./ImageLayersPanel"));
const ImageLayoutDialog = lazy(() => import("./ImageLayoutDialog"));
const TextBoxDialog = lazy(() => import("./TextBoxDialog"));
const ParagraphDialog = lazy(() => import("./ParagraphDialog"));
const StylesDialog = lazy(() => import("./StylesDialog"));
const TablePropertiesDialog = lazy(() => import("./TablePropertiesDialog"));
import { toast, Toaster, setToastSink } from "./toast";
import { useAskDialogs } from "./AskDialogs";
import { uiText } from "@/lib/i18n/ui";
import { useT, useLocale, useLocaleSource } from "./I18nProvider";
import { isLocale, LOCALE_TAGS, type Dictionary } from "@/lib/i18n";
import { VARIABLE_INPUT_RULE, resolveVariable, type VariableContext } from "@/lib/doc-variables";
import type { EditorDocumentItem, EditorGuestLibrary, EditorHost, EditorTheme } from "./editor-host";
import { ensureFontsInHtml, setGoogleFontsEnabled } from "@/lib/editor-fonts";


export function insertTable(rows: number, cols: number) {
  return (state: EditorState, dispatch?: (tr: Transaction) => void): boolean => {
    if (!dispatch) return true;
    const makeCell = () => mySchema.nodes.table_cell.createAndFill()!;
    const makeHeader = () => mySchema.nodes.table_header.createAndFill()!;
    const headerRow = mySchema.nodes.table_row.create(
      null,
      Array.from({ length: cols }, makeHeader)
    );
    const bodyRows = Array.from({ length: rows - 1 }, () =>
      mySchema.nodes.table_row.create(null, Array.from({ length: cols }, makeCell))
    );
    const table = mySchema.nodes.table.create(null, [headerRow, ...bodyRows]);
    const paragraph = mySchema.nodes.paragraph.create();
    const { tr } = state;
    const insertPos = tr.selection.$from.end(1);
    // Tablo + arkasına boş paragraf ekle
    tr.insert(insertPos, [table, paragraph]);
    // Cursor'ı paragrafın başına taşı (tablo sonrası)
    const afterTable = insertPos + table.nodeSize;
    tr.setSelection(TextSelection.create(tr.doc, afterTable + 1));
    tr.scrollIntoView();
    dispatch(tr);
    return true;
  };
}

function adjustBlockIndentByTab(direction: 1 | -1) {
  return (state: EditorState, dispatch?: (tr: Transaction) => void): boolean => {
    // List item içindeyse native list indent/outdent
    const listCmd =
      direction > 0
        ? sinkListItem(mySchema.nodes.list_item)
        : liftListItem(mySchema.nodes.list_item);
    if (listCmd(state, dispatch)) return true;

    const { from, to } = state.selection;
    let tr = state.tr;
    let changed = false;
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (node.type === mySchema.nodes.paragraph || node.type === mySchema.nodes.heading) {
        const current = normalizeIndent(node.attrs.indent);
        const next = normalizeIndent(current + direction);
        if (next !== current) {
          tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
          changed = true;
        }
      }
    });
    if (!changed) return false;
    if (dispatch) dispatch(tr.scrollIntoView());
    return true;
  };
}

// Bridge between the ProseMirror keymap (module scope) and React callbacks.
// Single-editor app, so a module-level mutable ref is safe.
const editorHandlers: {
  openLinkDialog?: () => void;
  flushSave?: () => void;
} = {};

// CSS reference pixel: 96px per inch, 2.54cm per inch.
const CM_TO_PX = 96 / 2.54;

// Current page geometry for the pagination plugin (single-editor app, same
// pattern as editorHandlers). Updated from React state; read at measure time.
const pageLayoutConfig: PageLayoutConfig = {
  pageHeightPx: 1123, marginPx: CM_TO_PX * 2.54, pageNumbers: "off", pageNumberFormat: "plain",
};

/** wordpad.info's stand-in for an embedding host's theme store (never read there). */
const NO_HOST_THEME = { subscribe: () => () => {}, getSnapshot: (): EditorTheme => "light" };

/** Filename for the bulk "download selected" archive. */
const ZIP_NAME = "edtrdocs-documents.zip";

function setTextAlignCmd(align: "left" | "center" | "right" | "justify") {
  return (state: EditorState, dispatch?: (tr: Transaction) => void): boolean => alignSelection(state, dispatch, align);
}

function parseHtmlToDoc(html: string): PMNode {
  return parseDocumentHtml(html, mySchema);
}


function buildPlugins() {
  return [
    nativeKerningPlugin(),
    typingCaretPlugin(),
    documentHistory(),
    documentModelPlugin(() => {
      const lang = document.documentElement.lang;
      toast.warning(sectionLabels(isLocale(lang) ? lang : "en").boundaryNesting);
    }),
    referenceIdentityPlugin(),
    bibliographyPlugin(),
    bibliographyLayoutPlugin(),
    noteSeparatorPlugin(),
    notePlugin({ finalize: tr => projectDocumentModel(tr, getDocumentModel(tr.doc)!), onBlocked: error => document.dispatchEvent(new CustomEvent("edtr-note-error", { bubbles: true, detail: { error } })) }),
    sectionMarkersPlugin(),
    tabCharactersPlugin(),
    paragraphStylePlugin(),
    columnResizing(),
    tableEditing(),
    searchPlugin(),
    paginationPlugin(() => pageLayoutConfig),
    tabLayoutPlugin({ resolveTabGeometry: resolveColumnTabGeometry }),
    keymap({
      "Mod-z":       undo,
      "Mod-y":       redo,
      "Mod-Shift-z": redo,
      "Mod-b":       toggleMark(mySchema.marks.strong),
      "Mod-i":       toggleMark(mySchema.marks.em),
      "Mod-u":       toggleMark(mySchema.marks.underline),
      "Mod-.":       toggleMark(mySchema.marks.superscript),
      "Mod-,":       toggleMark(mySchema.marks.subscript),
      "Mod-Shift-l": setTextAlignCmd("left"),
      "Mod-Shift-e": setTextAlignCmd("center"),
      "Mod-Shift-r": setTextAlignCmd("right"),
      "Mod-Shift-j": setTextAlignCmd("justify"),
      "Mod-k": () => { editorHandlers.openLinkDialog?.(); return true; },
      "Mod-s": () => { editorHandlers.flushSave?.(); return true; },
      "Mod-a": (state, dispatch) => {
        // Tablo içindeyse tüm tabloyu seç, değilse tüm belgeyi seç
        if (isInTable(state)) {
          const table = findTable(state.selection.$from);
          if (table && dispatch) {
            const map = TableMap.get(table.node);
            const anchorCell = table.start + map.map[0];
            const headCell = table.start + map.map[map.map.length - 1];
            const sel = CellSelection.create(state.doc, anchorCell, headCell);
            dispatch(state.tr.setSelection(sel));
            return true;
          }
        }
        if (dispatch) dispatch(state.tr.setSelection(new AllSelection(state.doc)));
        return true;
      },
      "Tab": (state, dispatch) => {
        if (isInTable(state)) return goToNextCell(1)(state, dispatch);
        for (let depth = state.selection.$from.depth; depth > 0; depth--) {
          if (state.selection.$from.node(depth).type === mySchema.nodes.list_item) return adjustBlockIndentByTab(1)(state, dispatch);
        }
        return insertTabCharacter(state, dispatch);
      },
      "Shift-Tab": (state, dispatch) => isInTable(state) ? goToNextCell(-1)(state, dispatch) : adjustBlockIndentByTab(-1)(state, dispatch),
      "Mod-Alt-t": insertTabCharacter,
      "Mod-Shift-Enter": (state, dispatch, view) => {
        if (view && !view.editable) return false;
        if (!insertColumnBreak(state, dispatch) && dispatch) {
          const lang = document.documentElement.lang;
          toast.warning(sectionLabels(isLocale(lang) ? lang : "en").columnBreakUnavailable);
        }
        return true;
      },
      "Enter": splitTypingBlock,
    }),
    keymap(baseKeymap),
    inputRules({ rules: [
      wrappingInputRule(/^\s*([-*])\s$/,     mySchema.nodes.bullet_list),
      wrappingInputRule(/^(\d+)\.\s$/,       mySchema.nodes.ordered_list, m => ({ order: +m[1] })),
      textblockTypeInputRule(/^(#{1,6})\s$/, mySchema.nodes.heading, m => ({ level: m[1].length })),
      emDash,
      ellipsis,
      new InputRule(/\(c\)$/i, "©"),
      new InputRule(/\(r\)$/i, "®"),
      new InputRule(/\(tm\)$/i, "™"),
      ...smartQuotes,
      autoLinkRule(),
      variableRule(),
    ]}),
  ];
}

/**
 * Session values the `[[name]]`/`[[email]]` variables read. Plugins are built
 * once per document, so — like `pageLayoutConfig` — this is a module-level box
 * the Editor keeps current instead of a captured value.
 */
const variableContext: VariableContext & { locale?: string } = {};

/** Typing the closing `]]` of a known `[[token]]` swaps it for its value. */
function variableRule(): InputRule {
  return new InputRule(VARIABLE_INPUT_RULE, (state, match, start, end) => {
    if (state.doc.resolve(end).parent.type === mySchema.nodes.code_block) return null;
    const value = resolveVariable(match[1], match[2], variableContext, variableContext.locale);
    // Unknown name, or known but empty (a guest has no email): leave the text
    // as typed rather than silently swallowing it.
    if (!value) return null;
    return state.tr.insertText(value, start, end);
  });
}

/** Typing a space after a URL turns the URL into a link. */
function autoLinkRule(): InputRule {
  return new InputRule(/(?:^|\s)((?:https?:\/\/|www\.)[^\s]{3,})\s$/, (state, match, start, end) => {
    if (state.doc.resolve(end).parent.type === mySchema.nodes.code_block) return null;
    const url = match[1];
    const href = sanitizeHref(url.startsWith("www.") ? `https://${url}` : url);
    if (!href) return null;
    // Doc range [start, end] holds the match minus the just-typed space.
    const urlStart = start + match[0].indexOf(url);
    const urlEnd = urlStart + url.length;
    const linkMark = mySchema.marks.link;
    if (state.doc.rangeHasMark(urlStart, urlEnd, linkMark)) return null;
    return state.tr
      .insertText(" ", urlEnd, end)
      .addMark(urlStart, urlEnd, linkMark.create({ href, title: "" }))
      .removeStoredMark(linkMark);
  });
}

export function insertPageBreak() {
  return (state: EditorState, dispatch?: (tr: Transaction) => void, view?: EditorView): boolean => {
    const pageBreakType = mySchema.nodes.page_break,paragraphType=mySchema.nodes.paragraph;
    if(!dispatch)return true;
    let tr=state.tr.deleteSelection();
    const point=tr.selection.$from;
    if(point.parent.isTextblock){
      const attrs={...point.parent.attrs,docxProperties:null};
      tr=tr.split(point.pos,1,[{type:point.parent.type,attrs}]);
      tr.insert(point.pos+1,pageBreakType.create());
      tr.setSelection(TextSelection.create(tr.doc,point.pos+3));
    }else{
      tr=tr.replaceSelectionWith(pageBreakType.create());
      let position=-1;tr.doc.descendants((node,pos)=>{if(position<0&&node.type===pageBreakType&&pos>=state.selection.from-1)position=pos;});
      if(position<0)return false;
      const after=position+1;
      if(tr.doc.nodeAt(after)?.isTextblock)tr.setSelection(TextSelection.create(tr.doc,after+1));
      else{tr.insert(after,paragraphType.create());tr.setSelection(TextSelection.create(tr.doc,after+1));}
    }
    const cursor=tr.selection.from;
    dispatch(tr.scrollIntoView());
    if(view)requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(view.isDestroyed||view.state.selection.from!==cursor)return;
      view.focus();view.dispatch(view.state.tr.scrollIntoView());
      const shell=view.dom.closest<HTMLElement>('.editor-shell'),page=view.dom.parentElement;
      if(shell&&page){const scale=page.getBoundingClientRect().width/Number.parseFloat(getComputedStyle(page).width),g=documentSections(view.state.doc)[activeSection(view.state)].geometry;
        const coords=view.coordsAtPos(cursor);shell.scrollTop+=coords.top-shell.getBoundingClientRect().top-g.margins.top/15*scale-40;
      }
    }));
    return true;
  };
}

// ── Table NodeView with drag handle ───────────────────────────────────────
class TableNodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  private handle: HTMLElement;
  private tableView: TableView;

  constructor(
    node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
    handleTitle: string
  ) {
    // prosemirror-tables TableView'ını kullan (column resizing desteği için)
    this.tableView = new TableView(node, 25);

    // Wrapper
    this.dom = document.createElement("div");
    this.dom.className = "pm-table-wrapper";
    this.applyTableStyle(node);

    // Drag handle
    this.handle = document.createElement("div");
    this.handle.className = "pm-table-drag-handle";
    this.handle.setAttribute("contenteditable", "false");
    this.handle.draggable = true;
    this.handle.title = handleTitle;
    this.handle.innerHTML = `<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
      <circle cx="4" cy="3" r="1.2"/><circle cx="10" cy="3" r="1.2"/>
      <circle cx="4" cy="7" r="1.2"/><circle cx="10" cy="7" r="1.2"/>
      <circle cx="4" cy="11" r="1.2"/><circle cx="10" cy="11" r="1.2"/>
    </svg>`;

    this.handle.addEventListener("dragstart", (e) => {
      const pos = this.getPos();
      if (pos === undefined || !e.dataTransfer) return;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("application/pm-table-pos", String(pos));
      e.dataTransfer.setDragImage(this.dom, 20, 20);
      requestAnimationFrame(() => this.dom.classList.add("pm-table-dragging"));
    });

    this.handle.addEventListener("dragend", () => {
      this.dom.classList.remove("pm-table-dragging");
    });

    // TableView'ın dom'unu (table element + colgroup) wrapper'a ekle
    this.dom.appendChild(this.handle);
    this.dom.appendChild(this.tableView.dom);
    this.contentDOM = this.tableView.contentDOM;
  }

  private applyTableStyle(node: PMNode) {
    this.dom.style.margin = node.attrs.docxProperties || node.attrs.docxGrid || node.attrs.docxRows ? "0" : "";
    const table = this.tableView.dom.querySelector("table");
    if (table) {
      const style = document.createElement("table");
      style.style.cssText = node.attrs.layoutStyle || "";
      table.style.marginLeft = style.style.marginLeft;
      table.style.marginRight = style.style.marginRight;
    }
  }
  update(node: PMNode) {
    const updated = this.tableView.update(node);
    if (updated) this.applyTableStyle(node);
    return updated;
  }

  stopEvent(event: Event) {
    return this.handle.contains(event.target as Node);
  }

  ignoreMutation(mutation: ViewMutationRecord) {
    // The noneditable drag handle is node-view chrome, not table content.
    // Locale updates can change its title outside a ProseMirror transaction.
    if (mutation.type !== "selection" && this.handle.contains(mutation.target)) return true;
    return this.tableView.ignoreMutation(mutation);
  }

  destroy() {}
}

// The contiguous link range (same href) containing pos, or null if pos isn't inside a link.
function linkRangeAt(doc: PMNode, pos: number): { from: number; to: number; href: string } | null {
  const $pos = doc.resolve(pos);
  const parent = $pos.parent;
  const start = $pos.start();
  const ranges: Array<{ from: number; to: number; href: string }> = [];
  parent.forEach((child, offset) => {
    const mk = mySchema.marks.link.isInSet(child.marks);
    if (!mk) return;
    const href = String(mk.attrs.href || "");
    const s = start + offset;
    const e = s + child.nodeSize;
    const last = ranges[ranges.length - 1];
    if (last && last.href === href && last.to === s) last.to = e;
    else ranges.push({ from: s, to: e, href });
  });
  return ranges.find((r) => pos >= r.from && pos <= r.to) ?? null;
}

class ImageNodeView {
  dom: HTMLElement;
  private img: HTMLImageElement;
  private frame: HTMLElement;
  private node: PMNode;
  private view: EditorView;
  private getPos: () => number | undefined;
  private onMove?: (event: MouseEvent) => void;
  private onUp?: () => void;
  private cancelDrag?: () => void;
  private dragDocument?: PMNode;

  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined) {
    this.node = node;
    this.view = view;
    this.getPos = getPos;

    this.dom = document.createElement("span");
    this.dom.className = "pm-image-wrapper";

    this.img = document.createElement("img");
    this.frame = document.createElement("span");
    this.frame.className = "pm-image-frame";
    this.frame.appendChild(this.img);
    this.dom.appendChild(this.frame);
    this.applyAttrs(node);

    const handles = ["tl", "tr", "bl", "br"] as const;
    handles.forEach((corner) => {
      const handle = document.createElement("span");
      handle.className = `pm-image-handle pm-image-handle-${corner}`;
      handle.setAttribute("contenteditable", "false");
      // touch-action:none + pointer events so resizing also works on touch screens.
      handle.style.touchAction = "none";
      handle.addEventListener("pointerdown", (event) => this.startResize(event, corner));
      this.frame.appendChild(handle);
    });

    this.img.draggable = false;
    this.dom.addEventListener("pointerdown", (event) => this.startDrag(event));
    this.dom.addEventListener("dragstart", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
  }

  private startDrag(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || (event.target as HTMLElement).closest(".pm-image-handle")) return;
    const pos = this.getPos();
    const host = this.view.dom.parentElement;
    if (pos === undefined || !host || this.view.isDestroyed || !this.view.editable) return;
    event.preventDefault();
    this.cancelDrag?.();
    this.view.dispatch(this.view.state.tr.setSelection(NodeSelection.create(this.view.state.doc, pos)));
    this.view.focus();

    const originalDoc = this.view.state.doc;
    this.dragDocument = originalDoc;
    const $anchor = originalDoc.resolve(pos);
    const blockPos = $anchor.depth ? $anchor.before(1) : -1;
    const block = blockPos >= 0 ? originalDoc.nodeAt(blockPos) : null;
    const previousBlock = $anchor.index(0) > 0 ? originalDoc.child($anchor.index(0) - 1) : null;
    // Removing a flow image's height must not pull its whole anchor paragraph
    // back onto the preceding sheet. Preserve that existing page boundary.
    const keepAnchorPage = this.node.attrs.position !== "page"
      && block && ["paragraph", "heading"].includes(block.type.name)
      && previousBlock?.type.name !== "page_break"
      && paginationKey.getState(this.view.state)?.breaks.some(point => point.pos === blockPos);
    const page = imagePageContext(this.view, pos);
    const visualRect = imageVisualElement(this.dom).getBoundingClientRect();
    const scale = this.view.dom.getBoundingClientRect().width / Number.parseFloat(getComputedStyle(this.view.dom).width) || 1;
    const sourcePage = imagePageAtPoint(this.view, visualRect.left + visualRect.width / 2, visualRect.top + visualRect.height / 2);
    const shell = this.view.dom.closest<HTMLElement>(".editor-shell");
    const width = page.imageWidth, height = page.imageHeight;
    const grabX = (event.clientX - visualRect.left) / scale;
    const grabY = (event.clientY - visualRect.top) / scale;
    let clientX = event.clientX, clientY = event.clientY;
    let x = page.x, y = page.y;
    let target: ReturnType<typeof imagePageAtPoint> = null;
    let scrollFrame = 0;
    let preview: HTMLElement | null = null;
    let guides: HTMLElement | null = null;
    let moved = false;
    let finished = false;
    const blockClick = (click: MouseEvent) => { click.preventDefault(); click.stopImmediatePropagation(); };
    const valid = () => !this.view.isDestroyed && this.view.editable && this.view.state.doc === originalDoc && this.dom.isConnected;
    const cleanup = () => {
      if (finished) return;
      finished = true;
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", cancel, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("blur", cancel);
      cancelAnimationFrame(scrollFrame);
      preview?.remove();
      guides?.remove();
      this.dom.classList.remove("pm-image-dragging");
      document.documentElement.classList.remove("pm-image-drag-active");
      this.cancelDrag = undefined;
      this.dragDocument = undefined;
    };
    const preservedBoundaries = (destination: NonNullable<ReturnType<typeof imagePageAtPoint>>): number[] | null => {
      const boundaries: number[] = [];
      if (!sourcePage) return null;
      if (this.node.attrs.position === "page" || destination.index <= sourcePage.index) return boundaries;
      const breaks = paginationKey.getState(this.view.state)?.breaks || [];
      for (let i = sourcePage.index; i < destination.index; i++) {
        const point = breaks[i];
        if (!point) return null;
        const resolved = originalDoc.resolve(point.pos), next = originalDoc.nodeAt(point.pos);
        if (resolved.depth !== 0 || !next || !["paragraph", "heading"].includes(next.type.name)) return null;
        const previous = resolved.index(0) ? originalDoc.child(resolved.index(0) - 1) : null;
        if (previous?.type.name !== "page_break") boundaries.push(point.pos);
      }
      return boundaries;
    };
    const paintGuides = (destination: NonNullable<typeof target>, centerX: boolean, centerY: boolean) => {
      if (!centerX && !centerY) { guides?.remove(); guides = null; return; }
      if (!guides) {
        guides = document.createElement("div");
        guides.className = "pm-image-alignment-guides";
        guides.setAttribute("aria-hidden", "true");
        for (const axis of ["x", "y"]) {
          const line = document.createElement("span");
          line.dataset.imageCenterGuide = axis;
          guides.appendChild(line);
        }
        document.body.appendChild(guides);
      }
      const { rect, scale, page, left, width, height } = destination;
      const pageLeft = rect.left + left * scale, pageTop = rect.top + page.top * scale;
      const viewport = shell?.getBoundingClientRect();
      const clipX = (viewport?.left ?? 0) + (shell?.clientLeft ?? 0);
      const clipY = (viewport?.top ?? 0) + (shell?.clientTop ?? 0);
      const clipRight = clipX + (shell?.clientWidth ?? window.innerWidth);
      const clipBottom = clipY + (shell?.clientHeight ?? window.innerHeight);
      guides.style.left = `${pageLeft}px`;
      guides.style.top = `${pageTop}px`;
      guides.style.width = `${width * scale}px`;
      guides.style.height = `${height * scale}px`;
      guides.style.clipPath = `inset(${Math.max(0, clipY - pageTop)}px ${Math.max(0, pageLeft + width * scale - clipRight)}px ${Math.max(0, pageTop + height * scale - clipBottom)}px ${Math.max(0, clipX - pageLeft)}px)`;
      (guides.children[0] as HTMLElement).hidden = !centerX;
      (guides.children[1] as HTMLElement).hidden = !centerY;
    };
    const paint = () => {
      if (!valid()) { cleanup(); return; }
      target = imagePageAtPoint(this.view, clientX, clientY);
      if (!preview) return;
      if (!target) {
        guides?.remove(); guides = null;
        preview.style.opacity = "0.4";
        preview.style.left = `${clientX - grabX * scale}px`;
        preview.style.top = `${clientY - grabY * scale}px`;
        return;
      }
      const targetWidth = fixedImageWidth({ ...this.node.attrs, width: `${width}px` }, target.page.geometry);
      const targetHeight = height * targetWidth / width;
      const allowed = preservedBoundaries(target) !== null;
      const next = centerImageOnSheet(
        (clientX - target.rect.left) / target.scale - target.left - grabX,
        (clientY - target.rect.top) / target.scale - target.page.top - grabY,
        targetWidth, targetHeight, target.width, target.height, target.scale, allowed,
      );
      ({ x, y } = next);
      paintGuides(target, next.snapX, next.snapY);
      preview.style.opacity = allowed ? "1" : "0.4";
      preview.style.outline = allowed ? "" : "2px solid #dc2626";
      preview.style.width = `${targetWidth * target.scale}px`;
      preview.style.height = `${targetHeight * target.scale}px`;
      preview.style.left = `${target.rect.left + (target.left + x) * target.scale}px`;
      preview.style.top = `${target.rect.top + (target.page.top + y) * target.scale}px`;
    };
    const autoScroll = () => {
      if (finished || !moved) return;
      if (shell) {
        const rect = shell.getBoundingClientRect(), edge = 70;
        const speed = clientY < rect.top + edge ? -Math.min(22, (rect.top + edge - clientY) * 0.35)
          : clientY > rect.bottom - edge ? Math.min(22, (clientY - rect.bottom + edge) * 0.35) : 0;
        if (speed) { shell.scrollTop += speed; paint(); }
      }
      scrollFrame = requestAnimationFrame(autoScroll);
    };
    const move = (pointer: PointerEvent) => {
      if (pointer.pointerId !== event.pointerId) return;
      clientX = pointer.clientX; clientY = pointer.clientY;
      if (!valid()) { cleanup(); return; }
      if (!moved && Math.hypot(clientX - event.clientX, clientY - event.clientY) >= 5) {
        moved = true;
        preview = this.frame.cloneNode(true) as HTMLElement;
        preview.querySelectorAll(".pm-image-handle").forEach(handle => handle.remove());
        preview.className = "pm-image-drag-preview";
        preview.setAttribute("aria-hidden", "true");
        preview.style.cssText = `position:fixed;width:${width * scale}px;height:${height * scale}px;z-index:1000;pointer-events:none;margin:0;line-height:0`;
        document.body.appendChild(preview);
        this.dom.classList.add("pm-image-dragging");
        document.documentElement.classList.add("pm-image-drag-active");
        scrollFrame = requestAnimationFrame(autoScroll);
      }
      if (moved) { pointer.preventDefault(); paint(); }
    };
    const scroll = () => { if (moved) paint(); };
    const cancel = () => cleanup();
    const key = (keyboard: KeyboardEvent) => {
      if (keyboard.key === "Escape") { keyboard.preventDefault(); keyboard.stopImmediatePropagation(); }
      cleanup();
    };
    const release = (pointer: PointerEvent) => {
      if (pointer.pointerId !== event.pointerId) return;
      if (moved && valid()) {
        clientX = pointer.clientX; clientY = pointer.clientY;
        paint();
        // Ignore the click synthesized after a completed pointer drag.
        window.addEventListener("click", blockClick, true);
        setTimeout(() => window.removeEventListener("click", blockClick, true), 0);
        const currentPos = this.getPos();
        const destination = target;
        if (currentPos !== undefined && destination && sourcePage) {
          const samePage = destination.index === sourcePage.index;
          const anchor = samePage ? currentPos : imageAnchorOnPage(this.view, destination.page, clientY, clientX);
          // Preserve representable natural boundaries before removing flow height.
          // A boundary inside a paragraph or table cannot be represented safely.
          const boundaries = preservedBoundaries(destination);
          if (anchor !== null && boundaries !== null) {
            const attrs = { ...this.node.attrs, position: "page", x, y, align: "", width: `${width}px`,
              aspectRatio: this.node.attrs.aspectRatio || width / Math.max(1, height) };
            cleanup();
            const tr = closeHistory(this.view.state.tr);
            if (keepAnchorPage) boundaries.push(blockPos);
            for (const boundary of new Set(boundaries)) {
              const anchorBlock = tr.doc.nodeAt(boundary)!;
              tr.setNodeMarkup(boundary, undefined, { ...anchorBlock.attrs,
                paragraphFormat: { ...anchorBlock.attrs.paragraphFormat, pageBreakBefore: true } });
            }
            let selectedPos = currentPos;
            if (samePage) tr.setNodeMarkup(currentPos, undefined, attrs);
            else {
              const image = this.node.type.create(attrs, this.node.content, this.node.marks);
              tr.delete(currentPos, currentPos + this.node.nodeSize);
              selectedPos = tr.mapping.map(anchor, anchor <= currentPos ? -1 : 1);
              tr.insert(selectedPos, image);
            }
            tr.setSelection(NodeSelection.create(tr.doc, selectedPos));
            this.view.dispatch(tr);
            this.view.focus();
            return;
          }
        }
      }
      cleanup();
    };
    this.cancelDrag = cleanup;
    window.addEventListener("pointermove", move, { capture: true, passive: false });
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", cancel, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("blur", cancel);
  }

  private applyAttrs(node: PMNode) {
    const width = node.attrs.width || "100%";
    const rotate = Number(node.attrs.rotate || 0);
    const flipX = !!node.attrs.flipX;
    const flipY = !!node.attrs.flipY;
    const align = String(node.attrs.align ?? "left");
    const sx = flipX ? -1 : 1;
    const sy = flipY ? -1 : 1;
    this.img.setAttribute("src", node.attrs.src);
    this.img.setAttribute("alt", node.attrs.alt || "");
    this.img.setAttribute("title", node.attrs.title || "");
    this.img.setAttribute("data-width", width);
    this.img.setAttribute("data-rotate", String(rotate));
    this.img.setAttribute("data-flip-x", flipX ? "true" : "false");
    this.img.setAttribute("data-flip-y", flipY ? "true" : "false");
    this.img.setAttribute("data-align", align);
    this.img.style.width = width;
    this.img.style.height = "auto";
    this.img.style.aspectRatio = String(node.attrs.aspectRatio || "");
    this.img.style.maxWidth = "100%";
    this.img.style.display = "block";
    this.img.style.transform = `rotate(${rotate}deg) scale(${sx}, ${sy})`;
    this.img.style.transformOrigin = "center center";
    applyImageLayout(this.dom, this.img, node.attrs);
  }

  private startResize(event: PointerEvent, corner: "tl" | "tr" | "bl" | "br") {
    event.preventDefault();
    event.stopPropagation();

    const pos = this.getPos();
    if (pos === undefined) return;
    this.view.dispatch(this.view.state.tr.setSelection(NodeSelection.create(this.view.state.doc, pos)));
    this.view.focus();

    const startX = event.clientX;
    const scale = this.view.dom.getBoundingClientRect().width / parseFloat(getComputedStyle(this.view.dom).width);
    const visual = imageVisualElement(this.dom);
    const startWidth = visual.getBoundingClientRect().width / scale;
    const startHeight = visual.getBoundingClientRect().height / scale;
    const resizeFromLeft = corner === "tl" || corner === "bl";
    const resizeFromTop = corner === "tl" || corner === "tr";
    const parentWidth = (this.dom.parentElement?.getBoundingClientRect().width ?? window.innerWidth) / scale;
    const fixed = this.node.attrs.position === "page";
    const pageContext = fixed ? imagePageContext(this.view, pos) : null;
    const fixedAlignment = ["left", "center", "right"].includes(this.node.attrs.align) ? this.node.attrs.align : "";
    const ratio = startWidth / Math.max(1, startHeight);
    const initialLeft = Number.parseFloat(visual.style.left) || 0;
    const initialTop = Number.parseFloat(visual.style.top) || 0;
    let previewPosition: { x: number; y: number } | null = null;
    const horizontalSpace = pageContext
      ? fixedAlignment === "left" ? pageContext.width - pageContext.margins.left
        : fixedAlignment === "right" ? pageContext.width - pageContext.margins.right
        : fixedAlignment === "center" ? 2 * Math.min((pageContext.margins.left + pageContext.width - pageContext.margins.right) / 2, (pageContext.width - pageContext.margins.left + pageContext.margins.right) / 2)
        : resizeFromLeft ? pageContext.x + startWidth : pageContext.width - pageContext.x
      : parentWidth - 8;
    const verticalSpace = pageContext ? (resizeFromTop ? pageContext.y + startHeight : pageContext.height - pageContext.y) * ratio : Infinity;
    const maxWidth = Math.max(1, Math.floor(Math.min(horizontalSpace, verticalSpace)));
    const minWidth = Math.min(40, maxWidth);

    this.onMove = (moveEvent: MouseEvent) => {
      const dx = (moveEvent.clientX - startX) / scale;
      const rawWidth = resizeFromLeft ? startWidth - dx : startWidth + dx;
      const nextWidth = Math.round(Math.max(minWidth, Math.min(maxWidth, rawWidth)));
      visual.style.width = `${nextWidth}px`;
      if (pageContext) {
        const x = fixedAlignment === "left" ? pageContext.margins.left
          : fixedAlignment === "right" ? pageContext.width - pageContext.margins.right - nextWidth
          : fixedAlignment === "center" ? (pageContext.margins.left + pageContext.width - pageContext.margins.right - nextWidth) / 2
          : resizeFromLeft ? pageContext.x + startWidth - nextWidth : pageContext.x;
        const y = resizeFromTop ? pageContext.y + startHeight - nextWidth / ratio : pageContext.y;
        previewPosition = { x: Math.max(0, x), y: Math.max(0, y) };
        visual.style.left = `${initialLeft + previewPosition.x - pageContext.x}px`;
        visual.style.top = `${initialTop + previewPosition.y - pageContext.y}px`;
      }
      syncImageSelectionFrame(this.dom);
      this.img.setAttribute("data-width", `${nextWidth}px`);
    };

    this.onUp = () => {
      if (!this.onMove || !this.onUp) return;
      window.removeEventListener("pointermove", this.onMove);
      window.removeEventListener("pointerup", this.onUp);
      window.removeEventListener("pointercancel", this.onUp);
      const nextWidth = this.img.getAttribute("data-width") || `${Math.round(this.img.getBoundingClientRect().width)}px`;
      const latestPos = this.getPos();
      if (latestPos !== undefined) {
        const tr = this.view.state.tr.setNodeMarkup(latestPos, undefined, {
          ...this.node.attrs,
          width: nextWidth,
          ...(previewPosition || {}),
        });
        tr.setSelection(NodeSelection.create(tr.doc, latestPos));
        this.view.dispatch(tr);
        this.view.focus();
      }
      this.onMove = undefined;
      this.onUp = undefined;
    };

    window.addEventListener("pointermove", this.onMove);
    window.addEventListener("pointerup", this.onUp);
    window.addEventListener("pointercancel", this.onUp);
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false;
    if (this.dragDocument && this.view.state.doc !== this.dragDocument) this.cancelDrag?.();
    this.node = node;
    this.applyAttrs(node);
    return true;
  }

  selectNode() {
    this.dom.classList.add("is-selected");
  }

  deselectNode() {
    this.dom.classList.remove("is-selected");
  }

  stopEvent(event: Event) {
    const target = event.target as HTMLElement;
    return !!target.closest(".pm-image-handle");
  }

  ignoreMutation() {
    return true;
  }

  destroy() {
    this.cancelDrag?.();
    if (this.onMove) window.removeEventListener("pointermove", this.onMove);
    if (this.onUp) {
      window.removeEventListener("pointerup", this.onUp);
      window.removeEventListener("pointercancel", this.onUp);
    }
  }
}

export { mySchema };

// ── File management ─────────────────────────────────────────────────────────
// `html` is always present for guests (localStorage keeps full documents) but
// optional for members: the DB list ships metadata only and each document's
// html is fetched on demand, then cached here.
type FileItem = EditorDocumentItem;
const ZOOM_PRESETS = [50, 75, 90, 100, 110, 125, 150];

const RULER_KEY = "wordpad-ruler";
const DEFAULT_EDITOR_BG = "#f5f6f8";

function newId(): string {
  try { return crypto.randomUUID(); } catch { return `f-${Date.now()}-${Math.floor(Math.random() * 1e6)}`; }
}

function serializeDoc(doc: PMNode): string {
  const s = DOMSerializer.fromSchema(mySchema);
  const frag = s.serializeFragment(doc.content);
  const tmp = document.createElement("div");
  tmp.appendChild(frag);
  return wrapDocumentHtml(tmp.innerHTML, doc.attrs.layout, doc.attrs.documentModel);
}

type SlashCommandId =
  | "text"
  | "h1"
  | "h2"
  | "h3"
  | "bullet"
  | "numbered"
  | "quote"
  | "code"
  | "divider"
  | "page_break"
  | "table"
  | "emoji";

type SlashMenuState = {
  from: number;
  query: string;
  left: number;
  top: number;
  selected: number;
};

type ImagePopoverState = {
  left: number;
  top: number;
  align: string | null;
  flipX: boolean;
  flipY: boolean;
};

type DocInfo = {
  selectedType: string;
  words: number;
  characters: number;
};

const SLASH_MENU_OFFSET = 6;
const SLASH_MENU_ESTIMATED_HEIGHT = 210;
const SLASH_MENU_VIEWPORT_PADDING = 8;

const SLASH_COMMANDS: Array<{ id: SlashCommandId; title: string; hint: string; keywords: string[] }> = [
  { id: "text", title: "Text", hint: "Normal paragraph", keywords: ["paragraph", "normal", "text"] },
  { id: "h1", title: "Heading 1", hint: "Large section heading", keywords: ["h1", "heading", "title"] },
  { id: "h2", title: "Heading 2", hint: "Medium section heading", keywords: ["h2", "heading", "subtitle"] },
  { id: "h3", title: "Heading 3", hint: "Small section heading", keywords: ["h3", "heading"] },
  { id: "bullet", title: "Bullet List", hint: "Create a bulleted list", keywords: ["list", "bullet", "ul"] },
  { id: "numbered", title: "Numbered List", hint: "Create a numbered list", keywords: ["list", "numbered", "ol"] },
  { id: "quote", title: "Quote", hint: "Insert block quote", keywords: ["quote", "blockquote"] },
  { id: "code", title: "Code Block", hint: "Insert code block", keywords: ["code", "snippet"] },
  { id: "divider", title: "Divider", hint: "Insert horizontal divider", keywords: ["divider", "line", "hr", "separator"] },
  { id: "page_break", title: "Page Break", hint: "Insert printable page break", keywords: ["page", "break", "new page"] },
  { id: "table", title: "Table", hint: "Insert 3 × 3 table", keywords: ["table", "grid"] },
  { id: "emoji", title: "Emoji", hint: "Insert 😀 emoji", keywords: ["emoji", "smile", "icon"] },
];

function prettySelectionType(state: EditorState, t: Dictionary): string {
  const sel = state.selection;
  if (sel instanceof NodeSelection) {
    const nodeName = sel.node.type.name;
    if (nodeName === "image") return t.blockType.image;
    if (nodeName === "table") return t.blockType.table;
    return nodeName;
  }
  const parent = sel.$from.parent;
  if (parent.type.name === "paragraph") return t.blockType.paragraph;
  if (parent.type.name === "heading") return t.blockType.heading(parent.attrs.level || "");
  if (parent.type.name === "blockquote") return t.blockType.blockquote;
  if (parent.type.name === "code_block") return t.blockType.codeBlock;
  if (parent.type.name === "list_item") return t.blockType.listItem;
  return parent.type.name;
}

function computeDocInfo(state: EditorState, t: Dictionary): DocInfo {
  const text = state.doc.textBetween(0, state.doc.content.size, " ", " ").trim();
  const words = text ? text.split(/\s+/).length : 0;
  const characters = text.length;
  return {
    selectedType: prettySelectionType(state, t),
    words,
    characters,
  };
}

type CaseKind = "upper" | "lower" | "title" | "sentence";

function transformCase(text: string, kind: CaseKind): string {
  switch (kind) {
    case "upper": return text.toLocaleUpperCase();
    case "lower": return text.toLocaleLowerCase();
    case "title":
      return text.toLocaleLowerCase().replace(/\p{L}[\p{L}\p{N}'’]*/gu, (w) => w[0].toLocaleUpperCase() + w.slice(1));
    case "sentence":
      return text.toLocaleLowerCase().replace(/(^\s*\p{L})|([.!?]\s+\p{L})/gu, (m) => m.toLocaleUpperCase());
  }
}

function timeAgo(t: number, locale: string): string {
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const s = Math.floor((Date.now() - t) / 1000);
  if (s < 60) return relative.format(0, "second");
  const m = Math.floor(s / 60);
  if (m < 60) return relative.format(-m, "minute");
  const h = Math.floor(m / 60);
  if (h < 24) return relative.format(-h, "hour");
  return new Date(t).toLocaleString(locale);
}

const SHORTCUT_GROUPS: Array<{ title: string; items: Array<[string, string]> }> = [
  {
    title: "Editing",
    items: [
      ["Ctrl+Z / Ctrl+Y", "Undo / Redo"],
      ["Ctrl+A", "Select all (table-aware)"],
      ["Ctrl+Shift+V", "Paste without formatting"],
      ["Ctrl+F / Ctrl+H", "Find & replace"],
      ["Tab / Shift+Tab", "Indent / outdent"],
      ["/", "Slash command menu"],
    ],
  },
  {
    title: "Formatting",
    items: [
      ["Ctrl+B / I / U", "Bold / Italic / Underline"],
      ["Ctrl+. / Ctrl+,", "Superscript / Subscript"],
      ["Ctrl+Shift+L / E / R / J", "Align left / center / right / justify"],
      ["Ctrl+K", "Insert or edit link"],
    ],
  },
  {
    title: "File",
    items: [
      ["Ctrl+O", "Open file"],
      ["Ctrl+S", "Save now"],
      ["Ctrl+P", "Print / Save as PDF"],
    ],
  },
];

const DEFAULT_REF_CONTENT = `
  <h1>Welcome to Online Wordpad</h1>
  <p>This starter document demonstrates the core formatting and layout capabilities.</p>

  <h2>Page Properties</h2>
  <ul>
    <li>Paper size: A4 (794 × 1123 px)</li>
    <li>Adjustable page margins (0.5 / 1 / 1.5 / 2 cm)</li>
    <li>Default body font: Calibri, 12pt</li>
    <li>Line height: 1.5</li>
  </ul>

  <h2>Headings and Paragraphs</h2>
  <h3>Section Heading (H3)</h3>
  <p>
    Use headings to structure long documents. Keep paragraphs short and focused
    so they are easier to scan and review.
  </p>

  <h2>Bullet List (Nested)</h2>
  <ul>
    <li>Main bullet item</li>
    <li>Another bullet item
      <ul>
        <li>Nested bullet (square marker)</li>
        <li>Second nested bullet</li>
      </ul>
    </li>
  </ul>

  <h2>Numbered List</h2>
  <ol>
    <li>Open the editor</li>
    <li>Apply formatting</li>
    <li>Review and export</li>
  </ol>

  <h2>Table Example</h2>
  <table>
    <tbody>
      <tr>
        <th>Feature</th>
        <th>Status</th>
        <th>Notes</th>
      </tr>
      <tr>
        <td>Slash Commands</td>
        <td>Ready</td>
        <td>Type "/" to open command menu</td>
      </tr>
      <tr>
        <td>Toolbar Groups</td>
        <td>Ready</td>
        <td>Logical grouping with overflow in "..."</td>
      </tr>
      <tr>
        <td>Lists</td>
        <td>Ready</td>
        <td>Bullets, nested bullets, and numbered lists</td>
      </tr>
    </tbody>
  </table>

  <h2>Code Block</h2>
  <pre><code>function greet(name) {
  return "Hello, " + name + "!";
}</code></pre>

  <h2>Blockquote</h2>
  <blockquote>
    Good structure makes documents easier to read, edit, and share.
  </blockquote>
`;

export default function Editor({
  host,
  initialHome = false,
  documentId,
}: {
  /** Backend, session, guest storage and product dialogs; must keep its identity across renders. */
  host: EditorHost;
  /** True when mounted on /welcome — the start screen opens with the page. */
  initialHome?: boolean;
  /** Embed mode only (`host.embed`): the one document this editor shows. The host remounts the editor (`key`) to switch. */
  documentId?: string;
}) {
  const t = useT();
  const { locale, setLocale } = useLocale();
  // Embed mode (host.embed): one document inside another product's page. The host owns
  // navigation, theme, language and the document list. Fixed for the editor's lifetime.
  const embed = host.embed;
  const canImport = embed?.features?.import !== false;
  // features.compactToolbar: one row under tabs (Toolbar's `ribbon`); the tab is not kept.
  // wordpad.info itself (no host) has it as Mornin Docs does; a host turns it on.
  const compactToolbar = embed ? embed.features?.compactToolbar === true : true;
  const [ribbonTab, setRibbonTab] = useState<RibbonTab>("home");
  const RibbonPanelView = ribbonPanelLoaded ?? LazyRibbonPanel;
  // fetched with the editor, so the first tab other than Home opens at once
  useEffect(() => { if (compactToolbar) void loadRibbonPanel(); }, [compactToolbar]);
  const canExport = embed?.features?.export !== false;
  const vectorPdf = !!embed?.features?.vectorPdf, rasterPdf = embed?.features?.rasterPdf !== false;
  const canExportPdf = embed?.features?.exportPdf !== false && (rasterPdf || vectorPdf);
  const keepRemoteImages = embed?.features?.remoteImages !== false;
  const hostVersions = embed?.versions;
  const canVersions = !!hostVersions || embed?.features?.versionHistory !== false;
  const canTemplates = embed?.features?.templates !== false;
  const showTitleBar = embed?.features?.titleBar !== false;
  const showSaveStatus = embed?.features?.saveStatus !== false;
  const hostThemeStore = embed?.theme ?? NO_HOST_THEME;
  const hostTheme = useSyncExternalStore(hostThemeStore.subscribe, hostThemeStore.getSnapshot, hostThemeStore.getSnapshot);
  // Module-level switches, set while this editor is mounted (one editor per page, as editorHandlers).
  useEffect(() => {
    if (!embed) return;
    setGoogleFontsEnabled(embed.features?.googleFonts !== false);
    if (embed.toast) setToastSink((message, kind, action) => embed.toast?.(message, kind, action));
    return () => { setGoogleFontsEnabled(true); setToastSink(null); };
  }, [embed]);
  // Text boxes are ProseMirror node views, created outside React: they follow
  // the language through the source itself.
  const localeSource = useLocaleSource();
  // Read inside ProseMirror callbacks, which are created once and would
  // otherwise close over the dictionary from the first render.
  const tRef = useRef(t);
  tRef.current = t;
  const editorRef = useRef<HTMLDivElement>(null);
  const viewRef   = useRef<EditorView | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const renameTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefsSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slashMenuRef = useRef<HTMLDivElement>(null);
  const slashListRef = useRef<HTMLDivElement>(null);
  const slashSearchInputRef = useRef<HTMLInputElement>(null);
  const cropperRef = useRef<CropperRef>(null);
  const slashMenuStateRef = useRef<SlashMenuState | null>(null);
  const slashItemsRef = useRef(SLASH_COMMANDS);
  const [tick, setTick] = useState(0);
  const [pageMarginCm, setPageMarginCm] = useState(2.54);
  const [documentLayout, setDocumentLayout] = useState<DocumentLayout | null>(null);
  const [pageOrientation, setPageOrientation] = useState<"portrait" | "landscape">("portrait");
  const [zoomPercent, setZoomPercent] = useState(100);
  const [paperBgColor, setPaperBgColor] = useState(DEFAULT_EDITOR_BG);
  const [docTitle, setDocTitle] = useState("Untitled document");
  const [showToolbar, setShowToolbar] = useState(true);
  // wordpad.info with the ribbon: Home and the menu button head its tab row (Mornin Docs'
  // layout); with the toolbar off (or a host's own menu) the menu row stays.
  const [ribbonMenuSlot, setRibbonMenuSlot] = useState<HTMLElement | null>(null);
  const menuInRibbon = !embed && compactToolbar && showToolbar;
  // features.rulerHidden: no ruler until View → Ruler, as Word; a saved preference still wins
  const [showRuler, setShowRuler] = useState(() => embed?.features?.rulerHidden !== true);
  const [showSectionMarkers, setShowSectionMarkers] = useState(true);
  const [ownDark, setIsDark] = useState(false);
  const isDark = embed ? hostTheme === "dark" : ownDark;
  const [files, setFiles] = useState<FileItem[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const filesRef = useRef<FileItem[]>([]);
  const unrecognizedGuestFilesRef = useRef<unknown[]>([]);
  const activeIdRef = useRef<string>("");
  // Id of the document whose content is currently inside the editor view.
  // Equals activeIdRef except during the short window where a member switch is
  // still fetching html — saves/commits always target the doc the content
  // actually belongs to, so a slow fetch can never cross-write documents.
  const loadedIdRef = useRef<string>("");
  const htmlFetchRef = useRef<{ id: string; controller: AbortController } | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(initialHome);
  // Documents whose server-side deletion is in flight (welcome-screen rows).
  const [deletingIds, setDeletingIds] = useState<string[]>([]);
  // True while a bulk zip is being built, so the start screen can say so.
  const [bulkBusy, setBulkBusy] = useState(false);
  // True until the first document (DB or localStorage) lands in the editor,
  // so visitors see a loading page instead of a flash of empty paper.
  const [initialLoading, setInitialLoading] = useState(true);
  const [startupIssue, setStartupIssue] = useState(false);
  const [startupAttempt, setStartupAttempt] = useState(0);
  const { confirm: confirmDialog, prompt: promptDialog, dialogs: askDialogs } = useAskDialogs();
  const [verifyDismissed, setVerifyDismissed] = useState(false);
  const session = useSyncExternalStore(
    host.session.subscribe, host.session.getSnapshot, host.session.getSnapshot,
  );
  // Embed mode ignores the session: documents always go through host.documents, and there is
  // no account UI.
  const authUser = embed ? undefined : session.user;
  const sessionPending = embed ? false : session.pending;
  const isAuthed = !!embed || !!authUser;
  const isAuthedRef = useRef(!!embed);
  const prefsLoadedRef = useRef(false);
  const prefsErrorShownRef = useRef(false);
  // Keep the account prop stable while editing.
  const user = useMemo(() => authUser
    ? {
        name: authUser.name || authUser.email,
        email: authUser.email,
        emailVerified: !!authUser.emailVerified,
        initials: (authUser.name || authUser.email)
          .trim().split(/\s+/).map((s) => s[0]).slice(0, 2).join("").toUpperCase(),
      }
    : null,
  [authUser]);
  useEffect(() => { isAuthedRef.current = isAuthed; }, [isAuthed]);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const findInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const saveFailed = showSaveStatus && saveStatus === "error";
  const pendingSaveRef = useRef<{ id: string; state: EditorState } | null>(null);
  const [linkDialog, setLinkDialog] = useState<{ mode: "link" | "image"; value: string } | null>(null);
  const [spellcheckOn, setSpellcheckOn] = useState(true);
  const [spellLang, setSpellLang] = useState("auto");
  const imageInputRef = useRef<HTMLInputElement>(null);
  const openInputRef = useRef<HTMLInputElement>(null);
  const printRef = useRef<HTMLDivElement>(null);
  const docInfoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versions, setVersions] = useState<Array<{ id: string; t: number }> | null>(null);
  // Selected version in the history modal; html === null while it loads.
  const [versionPreview, setVersionPreview] = useState<{ id: string; html: string | null } | null>(null);
  // Small popover shown when the caret is placed inside a link (open / edit / remove).
  const [linkCard, setLinkCard] = useState<{ href: string; from: number; to: number; left: number; top: number } | null>(null);
  // Document id requested via ?doc=… when this page was opened (deep link).
  // Captured once at first render, before any effect can rewrite the URL.
  // Embed mode: the document the host passed, never the host page's URL.
  const [initialDeepLinkId] = useState<string | null>(() =>
    embed ? documentId ?? null
      : typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("doc")
  );
  // The id is applied only once, so reloading the list (e.g. after signing in)
  // doesn't re-apply an id that belonged to the previous storage.
  const deepLinkUsedRef = useRef(false);
  const lastSnapAtRef = useRef<Record<string, number>>({});
  const [runningEditor, setRunningEditor] = useState<{ id: string; section: number } | null>(null);
  const closeRunningEditor = useCallback(() => setRunningEditor(null), []);
  const showRunningEditor = useCallback(() => {
    const view = viewRef.current;
    if (!view) return;
    const position = view.state.selection.from;
    let section = 0;
    view.state.doc.forEach((node, pos) => { if (pos + node.nodeSize <= position && String(node.attrs.docxProperties || "").includes("sectPr")) section++; });
    setRunningEditor({ id: loadedIdRef.current, section });
  }, []);
  const [tabsOpen, setTabsOpen] = useState(false);
  const showTabs = useCallback(() => setTabsOpen(true), []);
  const [sectionLayoutOpen, setSectionLayoutOpen] = useState(false);
  const [referenceDialog, setReferenceDialog] = useState<ReferenceDialogMode | null>(null);
  const [bibliographyDialog, setBibliographyDialog] = useState<{fieldId?: string} | null>(null);
  useEffect(() => { setBibliographyDialog(null); }, [activeId]);
  const [noteDialog, setNoteDialog] = useState<NoteDialogRequest | null>(null);
  const showNote = useCallback((mode: NoteDialogMode, kind: NoteKind = "endnote") => {
    const view = viewRef.current;
    if (!view || view.isDestroyed) return;
    if (mode === "insert") {
      if (!view.editable || !noteKindEditingEnabled(kind)) return;
      const before = new Set(Object.keys(view.state.doc.attrs.documentModel?.notes || {}));
      try {
        if (!insertNote(kind)(view.state, view.dispatch, view)) { toast.error(noteLabels(locale).failed); return; }
        const noteId = Object.keys(view.state.doc.attrs.documentModel?.notes || {}).find(id => !before.has(id));
        if (noteId) setNoteDialog({ mode: "edit", noteId, kind });
      } catch { toast.error(noteLabels(locale).failed); }
      return;
    }
    const selection = view.state.selection;
    let noteId = selection instanceof NodeSelection && selection.node.type.name === "note_reference" ? String(selection.node.attrs.noteId) : undefined;
    for (let depth = selection.$from.depth; !noteId && depth > 0; depth--) noteId = selection.$from.node(depth).attrs.noteOwnerId || undefined;
    if (noteId && view.state.doc.attrs.documentModel?.notes[noteId]?.kind !== kind) noteId = undefined;
    setNoteDialog({ mode, noteId, kind });
  }, [locale]);
  useEffect(() => {
    const onError = (event: Event) => { if (event.target === document || event.target === viewRef.current?.dom) toast.error(noteLabels(locale).unsupported); };
    window.addEventListener("edtr-note-error", onError);
    return () => window.removeEventListener("edtr-note-error", onError);
  }, [locale]);
  const [documentLoadError, setDocumentLoadError] = useState(false);
  const [referenceLayoutError, setReferenceLayoutError] = useState(false);
  useEffect(() => {
    const onStatus = (event: Event) => {
      if (event.target === viewRef.current?.dom) setReferenceLayoutError(Boolean((event as CustomEvent<{ error: string | null }>).detail.error));
    };
    window.addEventListener(REFERENCE_LAYOUT_STATUS_EVENT, onStatus);
    return () => window.removeEventListener(REFERENCE_LAYOUT_STATUS_EVENT, onStatus);
  }, []);
  const [bibliographyLayoutError, setBibliographyLayoutError] = useState<string | null>(null);
  useEffect(() => {
    const onStatus = (event: Event) => { if (event.target === viewRef.current?.dom) setBibliographyLayoutError((event as CustomEvent<{error:string|null}>).detail.error); };
    window.addEventListener("edtr-bibliography-layout-status", onStatus);
    return () => window.removeEventListener("edtr-bibliography-layout-status", onStatus);
  }, []);
  const [noteLayoutError, setNoteLayoutError] = useState(false);
  useEffect(() => {
    const onStatus = (event: Event) => {
      if (event.target === viewRef.current?.dom) setNoteLayoutError(Boolean((event as CustomEvent<{ error: string | null }>).detail.error));
    };
    const clearAbsent = (event: Event) => {
      if (event.target === viewRef.current?.dom && !Object.values(viewRef.current?.state.doc.attrs.documentModel?.notes || {}).some(record => (record as { kind?: string }).kind === "footnote")) setNoteLayoutError(false);
    };
    window.addEventListener("edtr-note-layout-status", onStatus);
    window.addEventListener("edtr-note-update", clearAbsent);
    return () => { window.removeEventListener("edtr-note-layout-status", onStatus); window.removeEventListener("edtr-note-update", clearAbsent); };
  }, []);
  const [columnLayoutError, setColumnLayoutError] = useState(false);
  useEffect(() => {
    const onStatus = (event: Event) => {
      if (event.target !== viewRef.current?.dom) return;
      const error = (event as CustomEvent<{ error: string | null }>).detail.error;
      setColumnLayoutError(Boolean(error));
    };
    window.addEventListener(COLUMN_LAYOUT_STATUS_EVENT, onStatus);
    return () => window.removeEventListener(COLUMN_LAYOUT_STATUS_EVENT, onStatus);
  }, []);
  const showSectionLayout = useCallback(() => setSectionLayoutOpen(true), []);
  const [marginsOpen,setMarginsOpen] = useState(false);
  const showMargins = useCallback(()=>setMarginsOpen(true),[]);
  const [paragraphOpen,setParagraphOpen] = useState(false);
  const [stylesOpen,setStylesOpen] = useState(false);
  const showParagraph = useCallback(()=>setParagraphOpen(true),[]);
  const showStyles = useCallback(()=>setStylesOpen(true),[]);
  const [tablePropertiesOpen, setTablePropertiesOpen] = useState(false);
  const showTableProperties = useCallback(() => {
    const view = viewRef.current;
    if (view && isInTable(view.state)) setTablePropertiesOpen(true);
    else toast(tRef.current.tableMenu.hint);
  }, []);
  const closeTableProperties = useCallback(() => setTablePropertiesOpen(false), []);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  // Scrolling down thins the toolbar out — shorter buttons, smaller icons — to
  // hand the page a little vertical space back; scrolling up restores it. The
  // menu bar above it is left alone.
  const [chromeCollapsed, setChromeCollapsed] = useState(false);
  const chromeCollapsedRef = useRef(false);
  const editorShellRef = useRef<HTMLDivElement>(null);
  const [printHeaderFooter, setPrintHeaderFooter] = useState(false);
  const [pageNumbers, setPageNumbers] = useState<PageNumberPosition>("off");
  const [pageNumberFormat, setPageNumberFormat] = useState<PageNumberFormat>("plain");
  const lastAutoNameRef = useRef<string | null>(null);
  const [readingAloud, setReadingAloud] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);

  // A4 at 96dpi: 794×1123px (21×29.7cm). Landscape swaps the two.
  const isLandscape = pageOrientation === "landscape";
  const pageWidthPx = documentLayout ? documentLayout.width / 15 : isLandscape ? 1123 : 794;
  const pageHeightPx = documentLayout ? documentLayout.height / 15 : isLandscape ? 794 : 1123;
  const pageMargins = documentLayout?.sectionMargins?.[0] ?? documentLayout?.margins ?? { top: pageMarginCm / 2.54 * 1440, right: pageMarginCm / 2.54 * 1440, bottom: pageMarginCm / 2.54 * 1440, left: pageMarginCm / 2.54 * 1440 };
  const pageStyle = {
    "--page-margin": `${pageMarginCm}cm`,
    "--page-margin-top": `${pageMargins.top / 15}px`,
    "--page-margin-right": `${pageMargins.right / 15}px`,
    "--page-margin-bottom": `${pageMargins.bottom / 15}px`,
    "--page-margin-left": `${pageMargins.left / 15}px`,
    "--page-w": `${pageWidthPx}px`,
    "--page-h": `${pageHeightPx}px`,
    zoom: zoomPercent / 100,
  } as CSSProperties;

  // features.zoomSlider: Word's zoom in the status bar. A zoom change keeps the point at the
  // middle of the editor's view where it was (the share of the scroll height above it).
  // wordpad.info itself (no host) has it as Mornin Docs does; a host turns it on.
  const zoomSlider = embed ? embed.features?.zoomSlider === true : true;
  const zoomAnchor = useRef<number | null>(null);
  const applyZoom = useCallback((zoom: number) => {
    const shell = editorShellRef.current;
    if (zoomSlider && shell && shell.scrollHeight > 0) zoomAnchor.current = (shell.scrollTop + shell.clientHeight / 2) / shell.scrollHeight;
    setZoomPercent(zoom);
  }, [zoomSlider]);
  useLayoutEffect(() => {
    const shell = editorShellRef.current, anchor = zoomAnchor.current;
    zoomAnchor.current = null;
    if (anchor === null || !shell) return;
    shell.scrollTop = anchor * shell.scrollHeight - shell.clientHeight / 2;
  }, [zoomPercent]);
  // Fit: the page's width to the editor's, with 16 px of the shell's ground on each side
  const fitPageWidth = useCallback(() => {
    const shell = editorShellRef.current;
    if (shell) applyZoom(fitZoom(shell.clientWidth - 32, pageWidthPx));
    viewRef.current?.focus();
  }, [applyZoom, pageWidthPx]);
  const zoomList = (
              <Select value={String(zoomPercent)} onValueChange={(v) => applyZoom(Number(v))}>
                <SelectTrigger size="sm" aria-label={t.status.zoom} className="h-7! w-[76px] px-2 py-0 text-[11px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="end">
                  {/* A zoom restored from preferences may not be one of the presets. */}
                  {!ZOOM_PRESETS.includes(zoomPercent) && (
                    <SelectItem value={String(zoomPercent)} className="text-xs">{zoomPercent}%</SelectItem>
                  )}
                  {ZOOM_PRESETS.map((z) => (
                    <SelectItem key={z} value={String(z)} className="text-xs">{z}%</SelectItem>
                  ))}
                </SelectContent>
              </Select>
  );

  const [activeMargins,setActiveMargins]=useState<PageMargins>({top:1440,bottom:1440,left:1440,right:1440});
  useEffect(()=>{const v=viewRef.current;if(!v)return;const next=requestedMargins(v.state.doc,activeSection(v.state));setActiveMargins(previous=>Object.keys(next).every(key=>next[key as keyof PageMargins]===previous[key as keyof PageMargins])?previous:next);},[tick,documentLayout]);
  const presetMargin=marginPreset(activeMargins);

  // Keep the pagination plugin's geometry in sync; an empty transaction pokes
  // its update hook so pages re-flow right away.
  useEffect(() => {
    pageLayoutConfig.pageHeightPx = pageHeightPx;
    pageLayoutConfig.marginPx = pageMargins.top / 15;
    pageLayoutConfig.bottomMarginPx = pageMargins.bottom / 15;
    pageLayoutConfig.pageNumbers = pageNumbers;
    pageLayoutConfig.numberingStyle = documentLayout?.numberingStyle
      ? documentLayout.overrides?.pageNumbers
        ? { ...documentLayout.numberingStyle, alignment: "right", template: pageNumberFormat === "of" ? "{{PAGE}} / {{NUMPAGES}}" : "{{PAGE}}" }
        : documentLayout.numberingStyle
      : undefined;
    pageLayoutConfig.pageNumberFormat = pageNumberFormat;
    const v = viewRef.current;
    if (v && !v.isDestroyed) { v.dispatch(v.state.tr); remeasurePagination(v); }
  }, [pageHeightPx, pageMargins.top, pageMargins.bottom, pageNumbers, pageNumberFormat, documentLayout]);

  // Same idea for the `[[name]]`/`[[email]]`/`[[today]]` input rule: it reads
  // the box rather than a value captured when the plugins were built.
  useEffect(() => {
    variableContext.name = authUser?.name ?? null;
    variableContext.email = authUser?.email ?? null;
    variableContext.locale = LOCALE_TAGS[locale];
  }, [authUser?.name, authUser?.email, locale]);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: docTitle || t.sidebar.untitled,
    pageStyle: printPageStyle,
    onBeforePrint: async () => {
      const view = viewRef.current, host = printRef.current;
      if (!view || !host) throw new Error("Editor is not ready");
      const { preparePrintLayout } = await import("@/lib/print-layout");
      await preparePrintLayout(view, host, printHeaderFooter ? { title: docTitle || t.sidebar.untitled, date: new Date().toLocaleDateString() } : undefined);
    },
    onAfterPrint: () => printRef.current?.replaceChildren(),
    onPrintError: () => { printRef.current?.replaceChildren(); toast.error(tRef.current.toast.printFailed); },
  });
  // A new function each render (its options are closures): callbacks reach it through this ref.
  const handlePrintRef = useRef(handlePrint);
  useEffect(() => { handlePrintRef.current = handlePrint; });
  const [slashMenu, setSlashMenu] = useState<SlashMenuState | null>(null);
  const [imageLayoutOpen, setImageLayoutOpen] = useState(false);
  const [textBoxDialogOpen, setTextBoxDialogOpen] = useState(false);
  const [imageLayersState, setImageLayersState] = useState<EditorState | null>(null);
  const imageLayersOpenRef = useRef(false);
  const [imagePopover, setImagePopover] = useState<ImagePopoverState | null>(null);
  const [cropDialogOpen, setCropDialogOpen] = useState(false);
  const [cropSource, setCropSource] = useState<string | null>(null);
  const [docInfo, setDocInfo] = useState<DocInfo>({ selectedType: "Paragraph", words: 0, characters: 0 });

  const slashItems = useMemo(() => {
    const q = (slashMenu?.query || "").trim().toLowerCase();
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter((item) => {
      if (uiText(t, item.title).toLowerCase().includes(q)) return true;
      if (uiText(t, item.hint).toLowerCase().includes(q)) return true;
      return item.keywords.some((k) => k.includes(q));
    });
  }, [slashMenu?.query, t]);

  const getSlashMenuCoords = useCallback((view: EditorView, pos: number) => {
    const coords = view.coordsAtPos(pos);
    const openUp =
      coords.bottom > (window.innerHeight - SLASH_MENU_ESTIMATED_HEIGHT);

    let top = openUp
      ? coords.top - SLASH_MENU_ESTIMATED_HEIGHT - SLASH_MENU_OFFSET
      : coords.bottom + SLASH_MENU_OFFSET;

    top = Math.max(
      SLASH_MENU_VIEWPORT_PADDING,
      Math.min(top, window.innerHeight - SLASH_MENU_ESTIMATED_HEIGHT - SLASH_MENU_VIEWPORT_PADDING)
    );

    const left = Math.max(
      SLASH_MENU_VIEWPORT_PADDING,
      Math.min(coords.left, window.innerWidth - 300 - SLASH_MENU_VIEWPORT_PADDING)
    );

    return { left, top };
  }, []);

  useEffect(() => {
    slashMenuStateRef.current = slashMenu;
  }, [slashMenu]);

  useEffect(() => {
    slashItemsRef.current = slashItems;
  }, [slashItems]);

  const refreshSlashMenu = useCallback((view: EditorView) => {
    setSlashMenu((prev) => {
      if (!prev) return null;
      const sel = view.state.selection;
      if (!sel.empty || sel.from < prev.from + 1) return null;

      const slashText = view.state.doc.textBetween(prev.from, sel.from, "", "");
      if (!slashText.startsWith("/")) return null;

      const query = slashText.slice(1);
      if (/\s/.test(query)) return null;

      const coords = getSlashMenuCoords(view, sel.from);
      return {
        ...prev,
        query,
        left: coords.left,
        top: coords.top,
        selected: query === prev.query ? prev.selected : 0,
      };
    });
  }, [getSlashMenuCoords]);

  const openSlashMenu = useCallback((view: EditorView, fromPos: number) => {
    const selPos = fromPos + 1;
    const coords = getSlashMenuCoords(view, selPos);
    setSlashMenu({
      from: fromPos,
      query: "",
      left: coords.left,
      top: coords.top,
      selected: 0,
    });
  }, [getSlashMenuCoords]);

  const closeSlashMenu = useCallback(() => setSlashMenu(null), []);

  const refreshImagePopover = useCallback((view: EditorView) => {
    const sel = view.state.selection;
    if (!(sel instanceof NodeSelection) || sel.node.type !== mySchema.nodes.image) {
      setImagePopover(null);
      return;
    }
    const attrs = sel.node.attrs;
    const active = {
      align: imageAlignment(attrs) || null,
      flipX: !!attrs.flipX,
      flipY: !!attrs.flipY,
    };
    const domAtPos = view.nodeDOM(sel.from) as HTMLElement | null;
    if (domAtPos) {
      if (attrs.position === "page") placePageImages(view);
      const rect = imageVisualElement(domAtPos).getBoundingClientRect();
      setImagePopover({
        ...active,
        left: Math.round(rect.left + rect.width / 2),
        top: Math.round(rect.top + 8),
      });
      return;
    }
    const from = view.coordsAtPos(sel.from);
    const to = view.coordsAtPos(sel.to);
    setImagePopover({
      ...active,
      left: Math.round((from.left + to.right) / 2),
      top: Math.round(from.top + 8),
    });
  }, []);

  const runSlashCommand = useCallback((id: SlashCommandId) => {
    const v = viewRef.current;
    const activeSlashMenu = slashMenuStateRef.current;
    if (!v || !activeSlashMenu) return;

    const selTo = v.state.selection.from;
    if (selTo < activeSlashMenu.from) {
      setSlashMenu(null);
      return;
    }

    v.dispatch(v.state.tr.delete(activeSlashMenu.from, selTo));

    if (id === "text") setBlockType(mySchema.nodes.paragraph)(v.state, v.dispatch);
    else if (id === "h1") setBlockType(mySchema.nodes.heading, { level: 1 })(v.state, v.dispatch);
    else if (id === "h2") setBlockType(mySchema.nodes.heading, { level: 2 })(v.state, v.dispatch);
    else if (id === "h3") setBlockType(mySchema.nodes.heading, { level: 3 })(v.state, v.dispatch);
    else if (id === "bullet") wrapInList(mySchema.nodes.bullet_list)(v.state, v.dispatch);
    else if (id === "numbered") wrapInList(mySchema.nodes.ordered_list)(v.state, v.dispatch);
    else if (id === "quote") wrapIn(mySchema.nodes.blockquote)(v.state, v.dispatch);
    else if (id === "code") setBlockType(mySchema.nodes.code_block)(v.state, v.dispatch);
    else if (id === "divider") {
      const hr = mySchema.nodes.horizontal_rule.create();
      const paragraph = mySchema.nodes.paragraph.create();
      const insertPos = v.state.selection.from;
      const tr = v.state.tr.insert(insertPos, [hr, paragraph]);
      v.dispatch(tr.scrollIntoView());
    }
    else if (id === "page_break") insertPageBreak()(v.state, v.dispatch,v);
    else if (id === "table") insertTable(3, 3)(v.state, v.dispatch);
    else if (id === "emoji") v.dispatch(v.state.tr.insertText("😀"));

    setSlashMenu(null);
    v.focus();
  }, []);

  // Selection type updates instantly (cheap); word/char counts are debounced so
  // large documents aren't re-scanned on every keystroke.
  const refreshDocInfo = useCallback((state: EditorState, contentChanged = true) => {
    const selectedType = prettySelectionType(state, tRef.current);
    setDocInfo(prev => prev.selectedType === selectedType ? prev : { ...prev, selectedType });
    if (!contentChanged) return;
    if (docInfoTimer.current) clearTimeout(docInfoTimer.current);
    docInfoTimer.current = setTimeout(() => {
      const v = viewRef.current;
      if (v) setDocInfo(computeDocInfo(v.state, tRef.current));
    }, 300);
  }, []);

  // ── Deep links: every document has its own URL (/pad?doc=<id>) ────────────
  // Always /pad, even when the editor is mounted on /welcome — document links
  // must stay canonical.
  const docUrl = useCallback((id: string) => `/pad?doc=${encodeURIComponent(id)}`, []);

  // Reflect the open document in the address bar so it can be bookmarked and shared.
  // `push` adds a history entry (user navigation); otherwise the current one is replaced.
  const syncUrlToDoc = useCallback((id: string, push = false) => {
    if (!id || embed) return;
    const url = docUrl(id);
    if (window.location.pathname + window.location.search === url) return;
    if (push) window.history.pushState({ docId: id }, "", url);
    else window.history.replaceState({ docId: id }, "", url);
  }, [docUrl, embed]);

  // Drop ?doc=… — used when no document is open (e.g. the last one was deleted).
  const clearDocUrl = useCallback(() => {
    if (embed || !window.location.search) return;
    window.history.replaceState({}, "", window.location.pathname);
  }, [embed]);

  // ── Start screen ↔ URL sync: the welcome screen lives at /welcome ────────
  // `push` = user navigation (Home button → back returns to the editor);
  // auto-opens (sign-in, empty library) replace instead, adding no entry.
  const openHome = useCallback((push = true) => {
    // Embed mode: the host's own document list is home.
    if (embed) { embed.onHome(); return; }
    setWelcomeOpen(true);
    if (window.location.pathname !== "/welcome") {
      if (push) window.history.pushState({ home: true }, "", "/welcome");
      else window.history.replaceState({ home: true }, "", "/welcome");
    }
  }, [embed]);

  const closeHome = useCallback(() => {
    setWelcomeOpen(false);
    // Leaving /welcome lands on the active document's canonical URL.
    if (!embed && window.location.pathname === "/welcome") {
      const id = activeIdRef.current;
      window.history.replaceState({}, "", id ? docUrl(id) : "/pad");
    }
  }, [docUrl, embed]);

  const copyDocLink = useCallback(async (id: string) => {
    const url = `${window.location.origin}${docUrl(id)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t.toast.linkCopied);
    } catch {
      toast.error(t.toast.linkCopyFailed);
    }
  }, [docUrl]);

  // Update in-memory file list; persist to localStorage only for guests (DB handled by callers).
  const applyFiles = useCallback((list: FileItem[], active?: string) => {
    filesRef.current = list;
    setFiles(list);
    if (active !== undefined) { activeIdRef.current = active; setActiveId(active); }
    if (!isAuthedRef.current) {
      try {
        host.guestStore.writeLibrary([...list, ...unrecognizedGuestFilesRef.current]);
        if (active) host.guestStore.writeActiveId(active);
      } catch {}
    }
  }, [host]);

  // Version snapshots: at most one every 5 minutes per document, taken on save.
  const maybeSnapshot = useCallback((id: string, html: string) => {
    const now = Date.now();
    const last = lastSnapAtRef.current[id] || 0;
    if (now - last < 5 * 60_000) return;
    lastSnapAtRef.current[id] = now;
    if (isAuthedRef.current) host.versions.save(id, html).catch(() => {});
    else host.guestStore.saveVersion(id, html);
  }, [host]);

  // Persist one document's current editor state (id captured at schedule time,
  // so a pending save can never write into a different document after a switch).
  const pendingCloudWrite = useRef<Promise<boolean> | null>(null);
  const persistDoc = useCallback((id: string, state: EditorState) => {
    if (!id) return;
    const html = serializeDoc(state.doc);
    maybeSnapshot(id, html);
    const list = filesRef.current.map((f) => (f.id === id ? { ...f, html } : f));
    filesRef.current = list;
    setFiles(list);
    if (isAuthedRef.current) {
      setSaveStatus("saving");
      pendingCloudWrite.current = host.documents.update(id, html).then(
        () => { setSaveStatus("saved"); return true; },
        () => {
          if (loadedIdRef.current === id && viewRef.current?.state.doc === state.doc && !pendingSaveRef.current) {
            pendingSaveRef.current = { id, state };
          }
          setSaveStatus("error");
          return false;
        },
      );
    } else {
      try {
        host.guestStore.writeLibrary([...list, ...unrecognizedGuestFilesRef.current]);
        setSaveStatus("saved");
      } catch {
        setSaveStatus("error");
      }
    }
  }, [host, maybeSnapshot]);

  const flushSave = useCallback(() => {
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    const pending = pendingSaveRef.current;
    if (!pending) return;
    pendingSaveRef.current = null;
    persistDoc(pending.id, pending.state);
  }, [persistDoc]);

  // Embed mode's Save (Cmd/Ctrl+S, File → Save now): an immediate documents.update of what
  // the editor holds, pending or not.
  const persistNow = useCallback(() => {
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    pendingSaveRef.current = null;
    const v = viewRef.current;
    const id = loadedIdRef.current;
    if (v && !v.isDestroyed && id) persistDoc(id, v.state);
  }, [persistDoc]);

  // A host's version history (embed.versions): what the editor holds goes to the host first,
  // so its history and a restore start from the last keystroke, not the one 800 ms before.
  const openHostVersions = useCallback(() => {
    persistNow();
    hostVersions?.open();
  }, [persistNow, hostVersions]);

  const save = useCallback((state: EditorState) => {
    pendingSaveRef.current = { id: loadedIdRef.current, state };
    setSaveStatus("saving");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      flushSave();
    }, 800);
  }, [flushSave]);

  // Flush pending edits when the tab is hidden or closed so nothing is lost.
  useEffect(() => {
    const flush = () => flushSave();
    const onVisibility = () => { if (document.visibilityState === "hidden") flushSave(); };
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [flushSave]);

  // The block-type label in the status bar is derived text, so it has to be
  // recomputed when the language changes.
  useEffect(() => {
    const v = viewRef.current;
    if (v) {
      setDocInfo(computeDocInfo(v.state, t));
      v.dom.querySelectorAll<HTMLElement>(".pm-table-drag-handle").forEach((handle) => { handle.title = uiText(t, "Drag to move table"); });
    }
  }, [t]);

  // Scrolling happens inside .editor-shell rather than the window, so the
  // direction is read from that element. Small deltas are ignored to avoid
  // flicker, and near the top the chrome is always shown.
  useEffect(() => {
    const el = editorShellRef.current;
    if (!el) return;
    let lastY = el.scrollTop;
    let raf = 0;
    // Shrinking the bars gives the shell more height, so the browser clamps
    // scrollTop and fires a scroll event pointing the other way — which would
    // restore them again, and so on. Ignore events for the length of the
    // transition after a toggle so the two can't chase each other.
    let settleUntil = 0;
    let intentDirection = 0;
    let intentUntil = 0;
    let touchY: number | null = null;
    const read = () => {
      raf = 0;
      const y = el.scrollTop;
      const now = performance.now();
      if (y <= 48) {
        lastY = y;
        if (chromeCollapsedRef.current) {
          chromeCollapsedRef.current = false;
          settleUntil = now + 350;
          setChromeCollapsed(false);
        }
        return;
      }
      if (now < settleUntil) { lastY = y; return; }
      const delta = y - lastY;
      if (Math.abs(delta) < 8) return;
      lastY = y;
      // Nothing to win back on a document that barely scrolls.
      if (el.scrollHeight - el.clientHeight < 160) return;
      const next = now < intentUntil ? intentDirection > 0 : delta > 0;
      // Keep the title/account controls available while the user is editing them.
      if (next && el.parentElement?.querySelector(".editor-title-bar")?.contains(document.activeElement)) return;
      if (next === chromeCollapsedRef.current) return;
      chromeCollapsedRef.current = next;
      settleUntil = now + 350;
      setChromeCollapsed(next);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(read); };
    // Intentional scrolling can reverse direction during the resize animation.
    // Only the scroll events caused by the resize itself should be ignored.
    const onScrollIntent = (direction: number) => {
      if (!direction) return;
      intentDirection = Math.sign(direction);
      intentUntil = performance.now() + 250;
      // Repeated downward wheel events must not unlock resize-induced upward
      // scroll events. Only a genuine reversal may interrupt the animation.
      if ((intentDirection > 0) !== chromeCollapsedRef.current) settleUntil = 0;
    };
    const onWheel = (e: WheelEvent) => onScrollIntent(e.deltaY);
    const onTouchStart = (e: TouchEvent) => { touchY = e.touches[0]?.clientY ?? null; };
    const onTouchMove = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY;
      if (y === undefined) return;
      if (touchY !== null) onScrollIntent(touchY - y);
      touchY = y;
    };
    const onScrollKey = (e: KeyboardEvent) => {
      if (["ArrowUp", "PageUp", "Home"].includes(e.key)) onScrollIntent(-1);
      if (["ArrowDown", "PageDown", "End"].includes(e.key)) onScrollIntent(1);
      if (e.key === " " && !(e.target instanceof HTMLElement && e.target.isContentEditable)) onScrollIntent(e.shiftKey ? -1 : 1);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: true });
    el.addEventListener("keydown", onScrollKey);
    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("keydown", onScrollKey);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    // Mod-s in the document. Embed mode: an immediate save, as the window's Cmd/Ctrl+S.
    editorHandlers.flushSave = embed ? persistNow : flushSave;
    return () => { editorHandlers.flushSave = undefined; };
  }, [flushSave, embed, persistNow]);

  const setDocFromHtml = useCallback((html: string) => {
    const v = viewRef.current;
    if (!v) return;
    // Google fonts load on demand — fetch the ones this document uses.
    ensureFontsInHtml(html);
    let doc: PMNode;
    try { doc = parseHtmlToDoc(html); }
    catch {
      // Preserve the original HTML and never save the previously open document
      // into an unsupported document's slot.
      loadedIdRef.current = "";
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
      pendingSaveRef.current = null;
      setDocumentLoadError(true);
      v.setProps({ editable: () => false });
      toast.error(sectionLabels(locale).unsupportedModel);
      return false;
    }
    setDocumentLoadError(false);
    if (!v.editable) v.setProps({ editable: () => true });
    // Replace the content through a transaction rather than swapping in a fresh
    // EditorState. A new state means a new plugin set, which tears down and
    // rebuilds every plugin view — pagination then loses the measurement it had
    // queued and never re-runs, leaving the page padded out to the *previous*
    // document's height. Going through a transaction keeps the plugin views
    // alive, so they see the change and re-measure.
    // `addToHistory: false` keeps loading a document out of the undo stack.
    const tr = v.state.tr
      .replaceWith(0, v.state.doc.content.size, doc.content)
      .setDocAttribute("layout", doc.attrs.layout)
      .setDocAttribute("documentModel", doc.attrs.documentModel)
      .setMeta("documentLoad", true)
      .setMeta("addToHistory", false);
    // Land the cursor inside the first text block, not on the doc node itself.
    tr.setSelection(TextSelection.near(tr.doc.resolve(0)));
    v.dispatch(tr);
    v.focus();
    // Re-measure for the newly loaded page geometry.
    remeasurePagination(v);
    // Persist successful v0 migrations so opening again retains the allocated
    // identities even if the user does not type into the document.
    const openedId = loadedIdRef.current;
    const openedDoc = v.state.doc;
    if (openedId) requestAnimationFrame(() => window.setTimeout(() => {
      if (viewRef.current !== v || v.isDestroyed || loadedIdRef.current !== openedId
        || v.state.doc !== openedDoc || pendingSaveRef.current) return;
      if (serializeDoc(openedDoc) !== html) save(v.state);
    }, 0));
    return true;
  }, [locale, save]);

  // Put a document's content into the editor. Guests (and already-visited
  // member docs) have html in the list and swap synchronously; a member doc
  // opened for the first time fetches its html, shows the paper skeleton
  // meanwhile, and caches the result so re-opening is instant.
  const loadIntoEditor = useCallback((target: FileItem) => {
    htmlFetchRef.current?.controller.abort();
    htmlFetchRef.current = null;
    setDocTitle(target.name);
    if (target.html !== undefined) {
      loadedIdRef.current = target.id;
      setDocFromHtml(target.html);
      setInitialLoading(false);
      return;
    }
    const id = target.id;
    const request = { id, controller: new AbortController() };
    htmlFetchRef.current = request;
    setInitialLoading(true);
    host.documents.fetchDocument(id, request.controller.signal)
      .then(({ html }) => {
        if (htmlFetchRef.current !== request || activeIdRef.current !== id) return;
        const list = filesRef.current.map((f) => (f.id === id ? { ...f, html } : f));
        filesRef.current = list;
        setFiles(list);
        // Anything typed into the (hidden) previous document while the fetch
        // was in flight still belongs to it — flush before swapping.
        flushSave();
        loadedIdRef.current = id;
        setDocFromHtml(html);
      })
      .catch(() => {
        if (htmlFetchRef.current === request) toast.error(tRef.current.toast.openFailed);
      })
      .finally(() => {
        if (htmlFetchRef.current === request) {
          htmlFetchRef.current = null;
          setInitialLoading(false);
        }
      });
  }, [flushSave, host, setDocFromHtml]);

  // `history` = false when the switch itself came from a browser back/forward event.
  const switchFile = useCallback((id: string, history = true) => {
    // Re-opening the document that's already active still stamps the URL, so
    // picking it from the start screen leaves a shareable address behind.
    if (id === activeIdRef.current) {
      if (history) syncUrlToDoc(id);
      // A failed html fetch can leave the active document unloaded — selecting
      // it again retries.
      if (loadedIdRef.current !== id && htmlFetchRef.current?.id !== id) {
        const target = filesRef.current.find((f) => f.id === id);
        if (target) loadIntoEditor(target);
      }
      return;
    }
    flushSave();
    const list = filesRef.current;
    const target = list.find((f) => f.id === id);
    if (!target) return;
    lastAutoNameRef.current = null;
    applyFiles(list, id);
    loadIntoEditor(target);
    if (history) syncUrlToDoc(id, true);
  }, [applyFiles, flushSave, loadIntoEditor, syncUrlToDoc]);

  // Browser back/forward moves between documents opened in this tab, and in
  // and out of the start screen (/welcome).
  useEffect(() => {
    if (embed) return;
    const onPop = () => {
      setWelcomeOpen(window.location.pathname === "/welcome");
      const id = new URLSearchParams(window.location.search).get("doc");
      if (id && filesRef.current.some((f) => f.id === id)) switchFile(id, false);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [switchFile, embed]);

  // Shared path for new blank documents, templates, and opened files.
  // Members get a new document in their list; guests have exactly ONE document,
  // so this replaces it (confirm + a safety snapshot into version history first).
  const addNewDocument = useCallback(async (name: string, html: string) => {
    // Embed mode shows exactly one document and never creates or switches to another; what
    // templates and import should do there (when the host leaves them on) is not settled yet.
    if (embed) return;
    try { parseHtmlToDoc(html); }
    catch { toast.error(sectionLabels(locale).unsupportedModel); return; }
    if (isAuthedRef.current) {
      flushSave();
      const list = filesRef.current;
      lastAutoNameRef.current = null;
      // The start screen closes the moment a template is picked, so without the
      // skeleton the previous document sits there in full view for as long as
      // the round trip takes. Clearing the fetch ref supersedes any in-flight
      // html load so its `finally` can't clear the skeleton out from under us.
      htmlFetchRef.current?.controller.abort();
      htmlFetchRef.current = null;
      setInitialLoading(true);
      try {
        const doc = await host.documents.create(name, html);
        applyFiles([doc, ...list], doc.id);
        loadedIdRef.current = doc.id;
        setDocFromHtml(doc.html);
        setDocTitle(doc.name);
        syncUrlToDoc(doc.id);
      } catch {
        toast.error(t.toast.createFailed);
      } finally {
        setInitialLoading(false);
      }
    } else {
      const v = viewRef.current;
      const active = filesRef.current.find((f) => f.id === activeIdRef.current);
      const sourceHtml = active && loadedIdRef.current !== active.id
        ? active.html || "" : v ? serializeDoc(v.state.doc) : active?.html || "";
      const hasContent = active?.html !== DEFAULT_REF_CONTENT
        && (loadedIdRef.current !== active?.id ? !!sourceHtml.trim() : !!v?.state.doc.textContent.trim());
      if (hasContent && !(await confirmDialog({
        title: t.dialog.replaceDocTitle,
        description: t.dialog.replaceDocBody,
        confirmLabel: t.dialog.replaceDocConfirm,
        destructive: true,
      }))) return;
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
      pendingSaveRef.current = null;
      lastAutoNameRef.current = null;
      const id = activeIdRef.current || newId();
      if (hasContent) {
        host.guestStore.saveVersion(id, sourceHtml);
        lastSnapAtRef.current[id] = Date.now();
      }
      applyFiles([{ id, name, html }], id);
      loadedIdRef.current = id;
      setDocFromHtml(html);
      setDocTitle(name);
      syncUrlToDoc(id);
      try { host.guestStore.writeActiveId(id); } catch {}
    }
  }, [embed, applyFiles, confirmDialog, host, flushSave, setDocFromHtml, syncUrlToDoc, locale, t.dialog.replaceDocBody, t.dialog.replaceDocConfirm, t.dialog.replaceDocTitle, t.toast.createFailed]);

  const createFile = useCallback(() => {
    return addNewDocument(t.sidebar.untitled, "<p></p>");
  }, [addNewDocument, t.sidebar.untitled]);

  const createFromTemplate = useCallback((t: { name: string; html: string }) => {
    try { const doc = cloneBibliographyDocumentGraph(parseHtmlToDoc(t.html)); return addNewDocument(t.name, serializeDoc(doc)); } catch (error) { toast.error(error instanceof Error ? error.message : "Template could not be opened"); }
  }, [addNewDocument]);

  // Deleting is permanent and confirmed up front: the document goes from the
  // list, from local storage, from its version history, and (for members) from
  // the database before this resolves. Deleting the last document leaves the
  // library empty — only the start screen creates documents.
  const deleteFile = useCallback(async (id: string) => {
    const target = filesRef.current.find((f) => f.id === id);
    if (!target) return;
    const label = target.name || t.sidebar.untitled;
    if (!(await confirmDialog({
      title: t.dialog.deleteDocTitle,
      description: t.dialog.deleteDocBody(label),
      confirmLabel: t.dialog.deleteDocConfirm,
      destructive: true,
    }))) return;

    if (pendingSaveRef.current?.id === id) {
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
      pendingSaveRef.current = null;
    }
    const wasActive = activeIdRef.current === id;
    const list = filesRef.current.filter((f) => f.id !== id);

    if (isAuthedRef.current) {
      // The row stays in the list with a "deleting" badge until the server
      // confirms; only then is it removed (or restored with an error toast).
      setDeletingIds((ids) => [...ids, id]);
      try {
        await host.documents.remove(id);
      } catch {
        toast.error(t.toast.deleteFailed);
        return;
      } finally {
        setDeletingIds((ids) => ids.filter((x) => x !== id));
      }
    } else {
      host.guestStore.removeVersions(id);
    }

    const nextActive = wasActive ? (list[0]?.id ?? "") : activeIdRef.current;
    applyFiles(list, nextActive);
    if (wasActive) {
      const next = list.find((f) => f.id === nextActive);
      if (next) {
        loadIntoEditor(next); // fetches html first if this doc was never opened
        syncUrlToDoc(next.id);
      } else {
        // Nothing left to show — clear the editor and hand over to the start screen.
        loadedIdRef.current = "";
        setDocFromHtml("<p></p>");
        setDocTitle("");
        clearDocUrl();
        openHome(false);
      }
    }
    toast.success(t.toast.deleted(label));
  }, [applyFiles, clearDocUrl, confirmDialog, host, loadIntoEditor, openHome, setDocFromHtml, syncUrlToDoc, t]);

  /**
   * Resolve a document's html the same way `exportFile` does: the open document
   * comes from the editor (so unsaved keystrokes are included), a visited one
   * from the cached list, and anything else is fetched.
   */
  const htmlForFile = useCallback(async (file: FileItem): Promise<string | null> => {
    const v = viewRef.current;
    if (file.id === loadedIdRef.current && v) return serializeDoc(v.state.doc);
    if (file.html !== undefined) return file.html;
    return await host.documents.getHtml(file.id).catch(() => null);
  }, [host]);

  /** Bulk download: one .docx per selected document, delivered as a zip. */
  const downloadFiles = useCallback(async (ids: string[]) => {
    const targets = filesRef.current.filter((f) => ids.includes(f.id));
    if (!targets.length) return;
    setBulkBusy(true);
    try {
      const [{ default: JSZip }, { docToDocxBlob, downloadBlob }] = await Promise.all([
        import("jszip"),
        import("@/lib/doc-export"),
      ]);
      const zip = new JSZip();
      // Two documents may share a name; a zip with duplicate entries silently
      // loses all but one, so collisions get a numeric suffix.
      const used = new Set<string>();
      let failed = 0;
      for (const file of targets) {
        const html = await htmlForFile(file);
        if (html === null) { failed++; continue; }
        const base = exportBaseName(file.name);
        let entry = `${base}.docx`;
        for (let n = 2; used.has(entry); n++) entry = `${base} (${n}).docx`;
        used.add(entry);
        zip.file(entry, await docToDocxBlob(parseHtmlToDoc(html), file.name || "Document", { orientation: pageOrientation, marginCm: pageMarginCm, pageNumbers, pageNumberFormat }));
      }
      if (used.size === 0) {
        toast.error(tRef.current.toast.openFailed);
        return;
      }
      downloadBlob(await zip.generateAsync({ type: "blob" }), ZIP_NAME);
      // Partial success is still a download — say what didn't make it in.
      if (failed) toast.warning(tRef.current.welcome.downloadPartial(failed));
    } catch {
      toast.error(tRef.current.toast.downloadFailed);
    } finally {
      setBulkBusy(false);
    }
  }, [htmlForFile, pageOrientation, pageMarginCm, pageNumbers, pageNumberFormat]);

  /** Bulk delete: one confirmation for the whole selection, not one per row. */
  const deleteFiles = useCallback(async (ids: string[]) => {
    const targets = filesRef.current.filter((f) => ids.includes(f.id));
    if (!targets.length) return;
    if (!(await confirmDialog({
      title: t.dialog.deleteDocsTitle(targets.length),
      description: t.dialog.deleteDocsBody(targets.length),
      confirmLabel: t.dialog.deleteDocConfirm,
      destructive: true,
    }))) return;

    const doomed = new Set(targets.map((f) => f.id));
    if (pendingSaveRef.current && doomed.has(pendingSaveRef.current.id)) {
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
      pendingSaveRef.current = null;
    }
    const wasActive = doomed.has(activeIdRef.current);

    let removed: string[];
    if (isAuthedRef.current) {
      setDeletingIds((current) => [...current, ...doomed]);
      try {
        // Settled, not all: one failure shouldn't strand the rest in the
        // "deleting" state, and whatever did go through is really gone.
        const results = await Promise.allSettled(targets.map((f) => host.documents.remove(f.id)));
        removed = targets.filter((_, i) => results[i].status === "fulfilled").map((f) => f.id);
        if (removed.length < targets.length) toast.error(t.toast.deleteFailed);
      } finally {
        setDeletingIds((current) => current.filter((x) => !doomed.has(x)));
      }
    } else {
      targets.forEach((f) => host.guestStore.removeVersions(f.id));
      removed = targets.map((f) => f.id);
    }
    if (!removed.length) return;

    const gone = new Set(removed);
    const list = filesRef.current.filter((f) => !gone.has(f.id));
    const stillActive = wasActive && gone.has(activeIdRef.current);
    const nextActive = stillActive ? (list[0]?.id ?? "") : activeIdRef.current;
    applyFiles(list, nextActive);
    if (stillActive) {
      const next = list.find((f) => f.id === nextActive);
      if (next) {
        loadIntoEditor(next);
        syncUrlToDoc(next.id);
      } else {
        loadedIdRef.current = "";
        setDocFromHtml("<p></p>");
        setDocTitle("");
        clearDocUrl();
        openHome(false);
      }
    }
    toast.success(t.toast.deletedCount(removed.length));
  }, [applyFiles, clearDocUrl, confirmDialog, host, loadIntoEditor, openHome, setDocFromHtml, syncUrlToDoc, t]);

  // Live title input: reflect typing immediately, debounce the persisted rename.
  const renameActive = useCallback((name: string) => {
    setDocTitle(name);
    const id = activeIdRef.current;
    applyFiles(filesRef.current.map((f) => (f.id === id ? { ...f, name } : f)));
    if (renameTimer.current) clearTimeout(renameTimer.current);
    renameTimer.current = setTimeout(() => {
      const clean = name.trim();
      if (clean && isAuthedRef.current) host.documents.rename(id, clean).catch(() => {
        toast.error(uiText(tRef.current, "Could not save the new name — check your connection."));
      });
    }, 600);
  }, [applyFiles, host]);

  // Embed mode: the host's name for the open document (its own title field). Adopted as is,
  // never sent back through documents.rename; a pending editor rename is dropped so it cannot
  // overwrite the host's.
  const hostName = embed?.name;
  useEffect(() => {
    if (!hostName) return;
    const adopt = () => {
      const name = hostName.getSnapshot();
      if (!name) return;
      const id = activeIdRef.current;
      const file = filesRef.current.find((f) => f.id === id);
      // Before bootstrap there is nothing to rename: the host's bootstrap carries its name.
      if (!file || file.name === name) return;
      if (renameTimer.current) { clearTimeout(renameTimer.current); renameTimer.current = null; }
      setDocTitle(name);
      applyFiles(filesRef.current.map((f) => (f.id === id ? { ...f, name } : f)));
    };
    adopt();
    return hostName.subscribe(adopt);
  }, [hostName, applyFiles]);

  // Auto-title "Untitled" documents from their first line. Stops as soon as the
  // user renames the document manually (title no longer matches the auto value).
  const maybeAutoName = useCallback((state: EditorState) => {
    const current = filesRef.current.find((f) => f.id === activeIdRef.current)?.name ?? "";
    const isAuto =
      /^untitled( document| \d+)?$/i.test(current.trim()) ||
      (lastAutoNameRef.current !== null && current === lastAutoNameRef.current);
    if (!isAuto) return;
    let text = "";
    state.doc.descendants((node) => {
      if (text) return false;
      if (node.isTextblock) { text = node.textContent.trim(); return false; }
      return true;
    });
    if (!text) return;
    const name = text.length > 40 ? text.slice(0, 40).trimEnd() + "…" : text;
    if (!name || name === current) return;
    lastAutoNameRef.current = name;
    renameActive(name);
  }, [renameActive]);

  // ── Version history ──────────────────────────────────────────────────────
  const openVersions = useCallback(async () => {
    setVersionsOpen(true);
    setVersions(null);
    setVersionPreview(null);
    const id = activeIdRef.current;
    if (isAuthedRef.current) {
      try {
        const rows = await host.versions.list(id);
        setVersions(rows.map((r) => ({ id: r.id, t: new Date(r.createdAt).getTime() })));
      } catch {
        setVersions([]);
      }
    } else {
      setVersions(host.guestStore.listVersions(id).map((v, i) => ({ id: String(i), t: v.t })));
    }
  }, [host]);

  const loadVersionHtml = useCallback(async (versionId: string): Promise<string | null> => {
    if (isAuthedRef.current) {
      try { return await host.versions.getHtml(versionId); } catch { return null; }
    }
    return host.guestStore.listVersions(activeIdRef.current)[Number(versionId)]?.html ?? null;
  }, [host]);

  // Load a version's content into the preview pane of the history modal.
  const previewVersion = useCallback(async (versionId: string) => {
    setVersionPreview({ id: versionId, html: null });
    const html = await loadVersionHtml(versionId);
    if (html === null) {
      setVersionPreview(null);
      toast.error(t.toast.versionLoadFailed);
      return;
    }
    setVersionPreview({ id: versionId, html });
  }, [loadVersionHtml]);

  const restoreVersion = useCallback(async (versionId: string) => {
    const v = viewRef.current;
    if (!v) return;
    const id = activeIdRef.current;
    const html: string | null = await loadVersionHtml(versionId);
    if (!html) { toast.error(tRef.current.toast.versionLoadFailed); return; }
    try { parseHtmlToDoc(html); }
    catch { toast.error(sectionLabels(locale).unsupportedModel); return; }
    // Safety snapshot of the current state before overwriting it.
    const currentHtml = serializeDoc(v.state.doc);
    if (isAuthedRef.current) host.versions.save(id, currentHtml).catch(() => {});
    else host.guestStore.saveVersion(id, currentHtml);
    lastSnapAtRef.current[id] = Date.now();
    // The restored content belongs to the active doc — supersede any pending
    // html fetch and point saves at it.
    htmlFetchRef.current?.controller.abort();
    htmlFetchRef.current = null;
    loadedIdRef.current = id;
    setDocFromHtml(html);
    if (viewRef.current) persistDoc(id, viewRef.current.state);
    setVersionsOpen(false);
    toast.success(t.toast.versionRestored);
  }, [host, loadVersionHtml, persistDoc, setDocFromHtml, locale, t.toast.versionRestored]);

  const exportFile = useCallback(async (file: FileItem, fmt: "html" | "txt" | "docx" | "rtf" | "md" | "pdf") => {
    const v = viewRef.current;
    // Compare against the doc the editor actually holds (not just the active
    // id) so a doc whose html is still being fetched exports from the DB.
    const isActiveDoc = file.id === loadedIdRef.current && !!v;
    let html: string;
    let activeSnapshot: PMNode | null = null;
    if (isActiveDoc) {
      await flushDocumentOutputLayout(v!);
      if (v!.isDestroyed || viewRef.current !== v || loadedIdRef.current !== file.id) throw new Error("Document changed while preparing output");
      activeSnapshot = v!.state.doc;
      html = serializeDoc(activeSnapshot);
    } else if (file.html !== undefined) {
      html = file.html;
    } else {
      // Member doc that was never opened this session — fetch (and cache) it.
      const fetched = await host.documents.getHtml(file.id).catch(() => null);
      if (fetched === null) {
        toast.error(tRef.current.toast.openFailed);
        return;
      }
      html = fetched;
      const list = filesRef.current.map((f) => (f.id === file.id ? { ...f, html: fetched } : f));
      filesRef.current = list;
      setFiles(list);
    }
    const safe = exportBaseName(file.name);
    const { docToDocxBlob, docToRtf, docToMarkdown, downloadBlob } = await import("@/lib/doc-export");
    if (fmt === "html") {
      const blob = new Blob([`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtmlText(file.name || "")}</title><style>[data-toc-owner-id][data-toc-source-indent] a{color:inherit;text-decoration:none}</style></head><body style="font-family:${DEFAULT_DOCUMENT_FONT_CSS};max-width:800px;margin:40px auto;padding:20px">${html}</body></html>`], { type: "text/html" });
      downloadBlob(blob, `${safe}.html`);
    } else if (fmt === "txt") {
      const { docToText } = await import("@/lib/note-text-export");
      const doc = activeSnapshot || parseHtmlToDoc(html);
      downloadBlob(new Blob([docToText(doc)], { type: "text/plain" }), `${safe}.txt`);
    } else {
      // Lazy exporter loading may span a document switch. Export the settled
      // immutable snapshot associated with this filename, never the new view.
      const doc = activeSnapshot || parseHtmlToDoc(html);
      if (fmt === "docx") {
        downloadBlob(await docToDocxBlob(doc, file.name || "Document", { orientation: pageOrientation, marginCm: pageMarginCm, pageNumbers, pageNumberFormat }), `${safe}.docx`);
      } else if (fmt === "pdf") {
        // Real client-side PDF export — loaded on demand like the other exporters.
        const { docToScreenPdfBlob } = await import("@/lib/pdf-snapshot");
        const assets = host.assets;
        const made = await docToScreenPdfBlob(doc, {
          title: file.name || "Document",
          orientation: pageOrientation,
          marginCm: pageMarginCm,
          headerFooter: printHeaderFooter,
          pageNumbers,
          pageNumberFormat,
          pdfFontUrl: assets && ((name: string) => assets.pdfFontUrl(name)),
          absoluteUrls: !!host.embed,
          // Standalone, the vector renderer is opt-in from devtools (localStorage) until it is the default.
          renderer: vectorPdf || (!host.embed && localStorage.getItem("edtr:pdf-renderer") === "vector") ? "vector" : "raster",
          // Without page images, a document the vector renderer cannot draw is printed instead (below).
          fallback: rasterPdf ? "raster" : "print",
          // With the devtools opt-in, say in the console why a document was made as page images.
          onRenderer: (renderer, misses) => { if (misses.length && !host.embed) console.info(`[pdf] ${renderer}: ${misses.join("; ")}`); },
        },activeSnapshot && v && !v.isDestroyed && v.state.doc === activeSnapshot ? v : undefined).catch((error: unknown) => {
          if (!(error && typeof error === "object" && "code" in error && error.code === "pdf-print-only")) throw error;
          // Print lays out the open document: offer it only while that is the one asked for.
          const open = file.id === activeIdRef.current;
          toast(tRef.current.toast.pdfNeedsPrint, { duration: 10000, action: open ? { label: tRef.current.file.print, onClick: () => handlePrintRef.current() } : undefined });
          return null;
        });
        if (!made) return;
        downloadBlob(made, `${safe}.pdf`);
      } else if (fmt === "md") {
        downloadBlob(new Blob([docToMarkdown(doc)], { type: "text/markdown" }), `${safe}.md`);
      } else {
        downloadBlob(new Blob([docToRtf(doc)], { type: "application/rtf" }), `${safe}.rtf`);
      }
    }
    toast.success(t.toast.downloaded(`${safe}.${fmt}`));
  }, [host, pageOrientation, pageMarginCm, printHeaderFooter, pageNumbers, pageNumberFormat, vectorPdf, rasterPdf]);

  // Export the document currently open in the editor (used by the File menu).
  const pdfExportBusy = useRef(false);
  const exportActive = useCallback((fmt: "html" | "txt" | "docx" | "rtf" | "md" | "pdf") => {
    const id = activeIdRef.current;
    const file = filesRef.current.find((f) => f.id === id) || { id, name: docTitle, html: "" };
    if(fmt==="pdf"&&pdfExportBusy.current)return;
    if(fmt==="pdf")pdfExportBusy.current=true;
    exportFile({ ...file, name: docTitle || file.name }, fmt).catch(()=>toast.error(tRef.current.toast.exportFailed)).finally(()=>{if(fmt==="pdf")pdfExportBusy.current=false;});
  }, [exportFile, docTitle]);

  /** Single-row download — a lone .docx, no archive around it. */
  const downloadFile = useCallback((id: string) => {
    const file = filesRef.current.find((f) => f.id === id);
    if (file) exportFile(file, "docx");
  }, [exportFile]);

  // ── File open (.txt / .md / .html / .docx) ────────────────────────────────
  const openFileDialog = useCallback(() => openInputRef.current?.click(), []);

  const handleOpenFile = useCallback(async (file: File) => {
    try {
      const { fileToHtml } = await import("@/lib/doc-import");
      const { html, name } = await fileToHtml(file);
      await addNewDocument(name, html);
      // The start screen stays up while the picker is open; the imported
      // document is what closes it.
      closeHome();
    } catch (error) {
      const unsupported = error && typeof error === "object" && "code" in error && error.code === "unsupported-reference";
      const unsupportedNote = error && typeof error === "object" && "code" in error && error.code === "unsupported-note";
      const unsupportedBibliography = error && typeof error === "object" && "code" in error && error.code === "unsupported-bibliography";
      toast.error(unsupportedBibliography ? bibliographyLabel(locale, "Source data cannot be restored from this Word file. The open document was kept.") : unsupportedNote ? noteLabels(locale).importUnsupported : unsupported ? referenceLabels(locale).importUnsupported : t.toast.openFailed);
    }
  }, [addNewDocument, closeHome, locale, t.toast.openFailed]);

  // ── Image insert (file picker, paste, drag-drop share this path) ─────────
  const insertImageFiles = useCallback(async (imageFiles: readonly File[]) => {
    const v = viewRef.current;
    const id = loadedIdRef.current;
    if (!v || !v.editable || !id || activeIdRef.current !== id) return;
    const preparedFiles = await Promise.allSettled(imageFiles.map(async imageFile => {
      const prepared = await prepareImageFile(imageFile);
      return prepared.src ? mySchema.nodes.image.create({
        src: prepared.src,
        alt: imageFile.name || "image",
        title: "",
        width: insertWidth(prepared.widthPx),
      }) : null;
    }));
    if (viewRef.current !== v || v.isDestroyed || !v.editable || loadedIdRef.current !== id || activeIdRef.current !== id) return;
    const images = preparedFiles.flatMap(result => result.status === "fulfilled" && result.value ? [result.value] : []);
    if (!images.length) return;
    const tr = insertImagesAtSelection(v.state, images);
    if (tr.docChanged) v.dispatch(tr);
    v.focus();
  }, []);

  const prepareAccountAction = useCallback(async () => {
    flushSave();
    const saved = await pendingCloudWrite.current;
    if (saved === false) throw new Error(tRef.current.status.notSavedConnection);
  }, [flushSave]);

  const logout = useCallback(async () => {
    await prepareAccountAction();
    const { error } = await host.session.signOut();
    if (error) throw new Error(error.message);
    window.location.replace("/pad");
  }, [host, prepareAccountAction]);

  const openProfile = useCallback(async () => {
    await prepareAccountAction();
    window.location.assign("/accounts");
  }, [prepareAccountAction]);

  const openAuth = useCallback(() => setAuthOpen(true), []);
  const closeAuth = useCallback(() => setAuthOpen(false), []);

  // ── Stable handlers for the memoized MenuBar ───────────────────────────────
  // Every prop MenuBar receives must keep its identity across keystrokes, or
  // React.memo can't skip its ~700-line render. Former inline arrows live here.
  const handleInsertTextBox = useCallback(() => {
    const view = viewRef.current;
    if (view && insertTextBox(view) !== null) setTextBoxDialogOpen(true);
  }, []);
  const showHome = useCallback(() => openHome(), [openHome]);
  // A guest has no document library: Home is the landing page, as the menu's Home (MenuBar).
  const goLanding = useCallback(() => { window.location.href = "/"; }, []);
  const showShortcuts = useCallback(() => setShortcutsOpen(true), []);
  const showAbout = useCallback(() => setAboutOpen(true), []);
  const updateDocumentLayout = useCallback((change: (layout: DocumentLayout) => DocumentLayout) => {
    const v = viewRef.current;
    if (!v) return;
    const fallbackMargin = Math.round(pageMarginCm / 2.54 * 1440);
    const current: DocumentLayout = v.state.doc.attrs.layout ?? {
      width: pageOrientation === "landscape" ? 16838 : 11906,
      height: pageOrientation === "landscape" ? 11906 : 16838,
      margins: { top: fallbackMargin, right: fallbackMargin, bottom: fallbackMargin, left: fallbackMargin },
      pageNumbers, pageNumberFormat,
    };
    v.dispatch(v.state.tr.setDocAttribute("layout", change(current)));
  }, [pageMarginCm, pageOrientation, pageNumbers, pageNumberFormat]);
  const changeMarginPreset = useCallback((id:string)=>{const v=viewRef.current,preset=MARGIN_PRESETS.find(p=>p.id===id);if(!v||!preset)return;try{v.dispatch(setPageMargins(v.state,{...preset.margins},"section"));}catch{toast.error(tRef.current.margins.tooLarge);}},[]);
  const changePageNumbers = useCallback((p: PageNumberPosition) => {
    updateDocumentLayout(l => updateRunningNumbering({ ...l, pageNumbers: p, overrides: { ...l.overrides, pageNumbers: true } }));
  }, [updateDocumentLayout]);
  const changePageNumberFormat = useCallback((f: PageNumberFormat) => {
    updateDocumentLayout(l => updateRunningNumbering({ ...l, pageNumberFormat: f, overrides: { ...l.overrides, pageNumbers: true } }));
  }, [updateDocumentLayout]);
  const toggleImageLayers = useCallback(() => {
    imageLayersOpenRef.current = !imageLayersOpenRef.current;
    setImageLayersState(imageLayersOpenRef.current ? viewRef.current?.state || null : null);
  }, []);
  const closeImageLayers = useCallback(() => {
    imageLayersOpenRef.current = false;
    setImageLayersState(null);
    viewRef.current?.focus();
  }, []);
  const toggleToolbar = useCallback(() => setShowToolbar((s) => !s), []);
  const toggleRuler = useCallback(() => {
    const visible = !showRuler;
    setShowRuler(visible);
    if (!isAuthedRef.current) {
      try { localStorage.setItem(RULER_KEY, String(visible)); } catch {}
    }
  }, [showRuler]);
  const toggleSpellcheck = useCallback(() => setSpellcheckOn((s) => !s), []);
  const toggleFocusMode = useCallback(() => setFocusMode((f) => !f), []);
  const saveNow = useCallback(() => { if (embed) persistNow(); else flushSave(); toast.success(t.toast.saved); }, [embed, flushSave, persistNow]);
  const copyActiveDocLink = useCallback(() => copyDocLink(activeIdRef.current), [copyDocLink]);
  const deleteActiveDoc = useCallback(() => deleteFile(activeIdRef.current), [deleteFile]);

  // The start screen is for signed-in users, who have a document library worth
  // landing on. Guests have a single document, so it would only be a detour —
  // they go straight to the editor. Opening is driven by the document loader
  // below (so the list is already populated); this ref keeps it to once per
  // signed-in session rather than on every session-state settle.
  const welcomedForRef = useRef<string | null>(null);

  const resendVerification = useCallback(async () => {
    if (!authUser?.email) return;
    try {
      await host.session.sendVerificationEmail(authUser.email);
      toast.success(t.toast.verificationSent);
    } catch {
      toast.error(t.toast.verificationFailed);
    }
  }, [authUser?.email, host]);


  useEffect(() => {
    if (!editorRef.current) return;
    // Start with an empty document; the session-driven effect below loads the
    // real content (DB for signed-in users, localStorage for guests).
    const state = EditorState.create({ schema: mySchema, plugins: buildPlugins() });
    let emptyBackspaces = 0;
    let backspaceDocumentId = activeIdRef.current;
    const resetEmptyBackspaces = () => { emptyBackspaces = 0; };
    window.addEventListener("pointerdown", resetEmptyBackspaces);
    const view = new EditorView(editorRef.current, {
      state,
      nodeViews: {
        tab: createTabNodeView,
        table: (node, v, getPos) => new TableNodeView(node, v, getPos as () => number | undefined, uiText(tRef.current, "Drag to move table")),
        image: (node, v, getPos) => new ImageNodeView(node, v, getPos as () => number | undefined),
        text_box: (node, v, getPos) => createTextBoxNodeView(node, v, getPos, { onEdit: () => setTextBoxDialogOpen(true), locale: localeSource }),
      },
      handleDOMEvents: {
        keydown(_view, event) {
          const citation = event.target instanceof Element ? event.target.closest("[data-edtr-citation]") : null;
          if (!citation || (event.key !== "Enter" && event.key !== " ")) return false;
          event.preventDefault(); setBibliographyDialog({ fieldId: citation.getAttribute("data-field-id") || undefined }); return true;
        },
        click(_view, event) {
          const citation = event.target instanceof Element ? event.target.closest("[data-edtr-citation]") : null;
          if (citation) { event.preventDefault(); setBibliographyDialog({fieldId: citation.getAttribute("data-field-id") || undefined}); return true; }
          const marker = event.target instanceof Element ? event.target.closest("[data-edtr-note-reference],[data-note-owner-id]") : null;
          const noteId = marker?.getAttribute("data-note-id") || marker?.getAttribute("data-note-owner-id");
          if (!noteId) return false;
          event.preventDefault(); setNoteDialog({ mode: "edit", noteId }); return true;
        },
      },
      handleClickOn(view, _pos, node, nodePos, event, direct) {
        if (direct && node.type.name === "note_reference") {
          event.preventDefault();
          view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePos)));
          setNoteDialog({ mode: "edit", noteId: String(node.attrs.noteId) });
          return true;
        }
        if (!direct || node.type !== mySchema.nodes.image) return false;
        event.preventDefault();
        view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePos)));
        view.focus();
        return true;
      },
      handleClick(v, pos, event) {
        const generated = event.target instanceof Element ? event.target.closest("[data-note-owner-id]") : null;
        if (generated) { event.preventDefault(); setNoteDialog({ mode: "edit", noteId: generated.getAttribute("data-note-owner-id") || undefined }); return true; }
        const range = linkRangeAt(v.state.doc, pos);
        if (!range || !range.href) { setLinkCard(null); return false; }
        const coords = v.coordsAtPos(range.from);
        setLinkCard({
          ...range,
          left: Math.max(8, Math.min(coords.left, window.innerWidth - 340)),
          top: coords.bottom + 6,
        });
        return false;
      },
      handleDrop(v, event, _slice, moved) {
        const e = event as DragEvent;
        if (!e.dataTransfer) return false;

        // Dropped image files → insert at drop position
        const droppedImages = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith("image/"));
        if (droppedImages.length) {
          e.preventDefault();
          const dropCoords = v.posAtCoords({ left: e.clientX, top: e.clientY });
          if (dropCoords) {
            const $pos = v.state.doc.resolve(dropCoords.pos);
            v.dispatch(v.state.tr.setSelection(TextSelection.near($pos)));
          }
          void insertImageFiles(droppedImages);
          return true;
        }

        const posStr = e.dataTransfer.getData("application/pm-table-pos");
        if (!posStr) return false;

        const fromPos = parseInt(posStr, 10);
        const dropCoords = v.posAtCoords({ left: e.clientX, top: e.clientY });
        if (!dropCoords) return false;

        const { state: st, dispatch } = v;
        const $from = st.doc.resolve(fromPos);
        const tableNode = $from.nodeAfter;
        if (!tableNode || tableNode.type !== mySchema.nodes.table) return false;

        const toPos = dropCoords.pos;
        // Tablo kendi üzerine bırakılıyorsa iptal
        if (toPos >= fromPos && toPos <= fromPos + tableNode.nodeSize) return false;

        const tr = st.tr;
        // Tabloyu sil, sonra hedef pozisyona ekle
        tr.delete(fromPos, fromPos + tableNode.nodeSize);
        // Silme sonrası pos'u güncelle
        const mappedTo = tr.mapping.map(toPos);
        tr.insert(mappedTo, tableNode);
        dispatch(tr.scrollIntoView());
        return true;
      },
      handleTextInput(v, from, _to, text) {
        resetEmptyBackspaces();
        if (text !== "/") return false;
        // "/" inside a code block is just code — no command menu there.
        if (v.state.doc.resolve(from).parent.type === mySchema.nodes.code_block) return false;
        setTimeout(() => {
          if (!viewRef.current) return;
          openSlashMenu(viewRef.current, from);
        }, 0);
        return false;
      },
      transformPasted(slice) {
        return keepRemoteImages ? slice : dropRemoteImagesFromSlice(slice);
      },
      handlePaste(v, event) {
        const e = event as ClipboardEvent;
        const dt = e.clipboardData;
        if (!dt) return false;

        const fileFromItems =
          Array.from(dt.items)
            .find((item) => item.kind === "file" && item.type.startsWith("image/"))
            ?.getAsFile() || null;
        const fileFromFiles =
          Array.from(dt.files).find((file) => file.type.startsWith("image/")) || null;
        const imageFile = fileFromItems || fileFromFiles;
        if (!imageFile) return false;

        e.preventDefault();
        void insertImageFiles([imageFile]);
        return true;
      },
      handleKeyDown(v, event) {
        const selectedImage = v.state.selection;
        if (selectedImage instanceof NodeSelection && selectedImage.node.type === mySchema.nodes.image
          && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey && !event.isComposing) {
          const anchor = v.nodeDOM(selectedImage.from);
          const rtl = anchor instanceof HTMLElement && getComputedStyle(anchor).direction === "rtl";
          if (event.key === "ArrowDown" || event.key === (rtl ? "ArrowLeft" : "ArrowRight")) {
            const caret = imageCaretAfter(v.state.doc, selectedImage.to, selectedImage.node);
            if (caret) { v.dispatch(v.state.tr.setSelection(caret).scrollIntoView()); return true; }
          }
        }
        if ((event.key === "Enter" || event.key === " ") && !event.isComposing) {
          const selected = v.state.selection instanceof NodeSelection && v.state.selection.node.type.name === "note_reference" ? v.state.selection.node.attrs.noteId : null;
          const focused = event.target instanceof Element ? event.target.closest("[data-edtr-note-reference]")?.getAttribute("data-note-id") : null;
          if (selected || focused) { event.preventDefault(); setNoteDialog({ mode: "edit", noteId: String(selected || focused) }); return true; }
        }
        if (backspaceDocumentId !== activeIdRef.current) {
          resetEmptyBackspaces();
          backspaceDocumentId = activeIdRef.current;
        }
        const selection = v.state.selection;
        const emptyParagraph = selection instanceof TextSelection && selection.empty
          && selection.$from.parent.type === mySchema.nodes.paragraph
          && selection.$from.parent.content.size === 0;
        if (event.key === "Backspace" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.isComposing && emptyParagraph) {
          emptyBackspaces += 1;
          if (emptyBackspaces >= 3) {
            resetEmptyBackspaces();
            const paragraph = selection.$from.parent;
            const tr = v.state.tr.setNodeMarkup(selection.$from.before(), undefined, {
              ...paragraph.attrs,
              textAlign: "left",
              indent: 0,
              paragraphFormat: { ...paragraph.attrs.paragraphFormat, alignment: "left", left: 0, right: 0, firstLine: 0 },
            });
            v.dispatch(tr);
            event.preventDefault();
            return true;
          }
        } else {
          resetEmptyBackspaces();
        }
        const activeSlashMenu = slashMenuStateRef.current;
        if (!activeSlashMenu) return false;
        const activeItems = slashItemsRef.current;
        if (event.key === "Escape") {
          event.preventDefault();
          closeSlashMenu();
          return true;
        }
        if (event.key === "ArrowDown") {
          event.preventDefault();
          if (!activeItems.length) return true;
          setSlashMenu((prev) => prev ? ({ ...prev, selected: (prev.selected + 1) % activeItems.length }) : prev);
          return true;
        }
        if (event.key === "ArrowUp") {
          event.preventDefault();
          if (!activeItems.length) return true;
          setSlashMenu((prev) => prev ? ({
            ...prev,
            selected: (prev.selected - 1 + activeItems.length) % activeItems.length,
          }) : prev);
          return true;
        }
        if (event.key === "Enter") {
          if (!activeItems.length) return false;
          event.preventDefault();
          const picked = activeItems[Math.max(0, Math.min(activeSlashMenu.selected, activeItems.length - 1))];
          if (picked) runSlashCommand(picked.id);
          return true;
        }
        return false;
      },
      dispatchTransaction(tr) {
        const previousDoc = view.state.doc;
        const next = view.state.apply(tr);
        const previousLayout = previousDoc.attrs.layout;
        view.updateState(next);
        if (next.doc.attrs.layout !== previousLayout) {
          const layout = next.doc.attrs.layout as DocumentLayout | null;
          setDocumentLayout(layout);
          if (layout) {
            setPageMarginCm(Math.round(layout.margins.left / 1440 * 254) / 100);
            setPageOrientation(layout.width > layout.height ? "landscape" : "portrait");
            setPageNumbers(layout.pageNumbers ?? "off");
            setPageNumberFormat(layout.pageNumberFormat ?? "plain");
          }
        }
        setTick(n => n + 1);
        if (imageLayersOpenRef.current) setImageLayersState(next);
        refreshSlashMenu(view);
        refreshImagePopover(view);
        refreshDocInfo(next, previousDoc.content !== next.doc.content);
        if (tr.docChanged && !tr.getMeta("documentLoad")) {
          save(next);
          maybeAutoName(next);
          setLinkCard(null); // positions may have shifted
        }
      },
    });
    const noteHost = view.dom.parentElement;
    const handlePageNote = (event: Event) => {
      if (view.isDestroyed || !(event.target instanceof Element)) return;
      if (event instanceof KeyboardEvent && !["Enter", " "].includes(event.key)) return;
      const layer = event.target.closest(".pm-footnote-layer");
      if (!layer || layer.parentElement !== noteHost) return;
      const backlink = event.target.closest("[data-note-backlink]");
      const line = event.target.closest(".pm-footnote-line[data-note-id]");
      const noteId = backlink?.getAttribute("data-note-backlink") || line?.getAttribute("data-note-id");
      if (!noteId || view.state.doc.attrs.documentModel?.notes[noteId]?.kind !== "footnote") return;
      if (!backlink && event.target.closest("a[href]")) return;
      event.preventDefault();
      if (backlink) { navigateNoteOwner(noteId)(view.state, view.dispatch, view); view.focus(); }
      else setNoteDialog({ mode: "edit", noteId, kind: "footnote" });
    };
    noteHost?.addEventListener("click", handlePageNote);
    noteHost?.addEventListener("keydown", handlePageNote);
    viewRef.current = view;
    refreshImagePopover(view);
    refreshDocInfo(view.state);
    view.focus();
    return () => {
      // Embed mode: the host may unmount the editor (another document, its own navigation)
      // within the save debounce. Send the unsaved edit now, while the view still exists.
      if (host.embed) {
        if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
        const pending = pendingSaveRef.current;
        pendingSaveRef.current = null;
        if (pending?.id) host.documents.update(pending.id, serializeDoc(pending.state.doc)).catch(() => {});
      }
      window.removeEventListener("pointerdown", resetEmptyBackspaces);
      noteHost?.removeEventListener("click", handlePageNote);
      noteHost?.removeEventListener("keydown", handlePageNote);
      if (docInfoTimer.current) clearTimeout(docInfoTimer.current);
      view.destroy();
      // Clear the ref too: other effects dispatch through it, and dispatching
      // into a destroyed view throws inside updateState.
      if (viewRef.current === view) viewRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshDocInfo, refreshImagePopover, refreshSlashMenu, save, insertImageFiles, maybeAutoName]);

  useEffect(() => {
    const view = viewRef.current;
    if (view) view.dispatch(view.state.tr.setMeta(sectionMarkersKey, { visible: showSectionMarkers, locale }));
  }, [showSectionMarkers, locale]);

  const applyPreferences = useCallback((p: Record<string, unknown>) => {
    if (!embed && (p.theme === "dark" || p.theme === "light")) {
      const dark = p.theme === "dark";
      setIsDark(dark);
      document.documentElement.classList.toggle("dark", dark);
    }
    if (typeof p.zoom === "number") setZoomPercent(p.zoom);
    if (typeof p.margin === "number") setPageMarginCm(p.margin);
    if (p.orientation === "portrait" || p.orientation === "landscape") setPageOrientation(p.orientation);
    if (typeof p.bg === "string") {
      // Move the previous default to the new canvas color, preserving custom colors.
      setPaperBgColor(p.bg.toLowerCase() === "#ccd6e5" ? DEFAULT_EDITOR_BG : p.bg);
    }
    if (typeof p.spellLang === "string") setSpellLang(p.spellLang);
    if (typeof p.printHeader === "boolean") setPrintHeaderFooter(p.printHeader);
    if (p.pageNumbers === "off" || p.pageNumbers === "bottom" || p.pageNumbers === "top") {
      setPageNumbers(p.pageNumbers);
    }
    if (p.pageNumberFormat === "plain" || p.pageNumberFormat === "of") {
      setPageNumberFormat(p.pageNumberFormat);
    }
    if (typeof p.spellcheck === "boolean") setSpellcheckOn(p.spellcheck);
    if (typeof p.toolbar === "boolean") setShowToolbar(p.toolbar);
    if (typeof p.ruler === "boolean") setShowRuler(p.ruler);
    if (!embed && isLocale(p.locale)) setLocale(p.locale);
  }, [embed, setLocale]);

  // Load documents + preferences once the session resolves (DB when signed in, localStorage for guests).
  useEffect(() => {
    const v = viewRef.current;
    if (!v) return;
    let cancelled = false;
    const controller = new AbortController();
    const showStartupIssue = () => {
      if (cancelled || v.isDestroyed) return;
      if (!loadedIdRef.current) v.setProps({ editable: () => false });
      setInitialLoading(false);
      setStartupIssue(true);
    };
    const timeout = window.setTimeout(showStartupIssue, 12000);
    const finishStartup = () => {
      window.clearTimeout(timeout);
      deepLinkUsedRef.current = true;
      setStartupIssue(false);
      setInitialLoading(false);
    };
    const cleanup = () => { cancelled = true; controller.abort(); window.clearTimeout(timeout); };
    if (sessionPending) return cleanup;
    prefsLoadedRef.current = false;
    const deepLinkId = embed ? initialDeepLinkId : deepLinkUsedRef.current ? null : initialDeepLinkId;
    // Show the start screen *before* the documents load, so signing in doesn't
    // flash the editor first. A ?doc=… deep link goes straight to the editor.
    const welcomeUid = authUser?.id ?? "";
    if (authUser && !embed && !initialDeepLinkId && welcomedForRef.current !== welcomeUid) {
      welcomedForRef.current = welcomeUid;
      openHome(false);
    }
    (async () => {
      if (authUser || embed) {
        // Request the active body and list together, outside the queue used by
        // writes and without putting preferences ahead of the document.
        const boot = await host.documents.bootstrap(deepLinkId, controller.signal);
        let docs = boot.documents;
        if (cancelled) return;
        // Embed mode: the host's document or nothing; this device's guest library is not the host's.
        if (embed && !docs.some((d) => d.id === deepLinkId)) throw new Error("Document unavailable");
        if (!docs.length) {
          // A damaged or restricted local store must not block a cloud account.
          let guestCopy: EditorGuestLibrary | null = null;
          try { guestCopy = host.guestStore.loadLibrary(); } catch {}
          const localFiles = guestCopy?.list ?? [];
          const stripped = (html: string) => html.replace(/<[^>]*>/g, "").trim();
          const hasRealContent =
            localFiles.length > 1 ||
            (localFiles.length === 1 &&
              localFiles[0].html !== DEFAULT_REF_CONTENT &&
              stripped(localFiles[0].html ?? "") !== "");
          if (hasRealContent) {
            const created = await Promise.all(
              localFiles.map((f) => host.documents.create(f.name, f.html ?? "<p></p>").catch(() => null))
            );
            docs = created.filter(Boolean) as FileItem[];
            if (!cancelled && guestCopy && !guestCopy.unrecognized.length && docs.length === localFiles.length) {
              try {
                host.guestStore.clearLibrary();
              } catch {}
            }
          }
        }
        if (cancelled) return;
        // A ?doc=… deep link wins over the default document, when it still exists.
        const deepLinked = deepLinkId ? docs.find((d) => d.id === deepLinkId) : undefined;
        if (deepLinkId && !deepLinked) {
          toast.warning(t.toast.deepLinkMissing);
        }
        // An empty library is a valid state (everything was deleted): the start
        // screen is the only place that creates documents.
        const active = docs.find(doc => doc.id === boot.activeId) ?? docs[0];
        if (active && active.html === undefined) throw new Error("Could not load active document");
        filesRef.current = docs; activeIdRef.current = active?.id ?? "";
        setFiles(docs); setActiveId(active?.id ?? "");
        loadedIdRef.current = active?.id ?? "";
        if (active) { setDocFromHtml(active.html!); setDocTitle(active.name); }
        else { setDocFromHtml("<p></p>"); setDocTitle(""); openHome(false); }
        // Only stamp the URL when the visitor actually arrived via a deep link.
        // Writing it on a plain /pad visit would make the next reload look like
        // a deep link and skip the start screen.
        if (deepLinked) syncUrlToDoc(deepLinked.id);
        finishStartup();
        const prefs = await host.preferences.load().catch(() => null);
        if (cancelled) return;
        if (prefs) applyPreferences(prefs);
        prefsLoadedRef.current = true;
      } else {
        // Signed out: arm the start screen again for the next sign-in.
        welcomedForRef.current = null;
        const { list, active, unrecognized, stored } = host.guestStore.loadLibrary();
        unrecognizedGuestFilesRef.current = unrecognized;
        const deepLinked = deepLinkId ? list.find((f) => f.id === deepLinkId) : undefined;
        if (deepLinkId && !deepLinked) {
          toast.warning(tRef.current.toast.deepLinkMissing);
        }
        const activeFile = deepLinked ?? list.find((f) => f.id === active) ?? list[0];
        const activeId = activeFile?.id ?? "";
        filesRef.current = list; activeIdRef.current = activeId;
        setFiles(list); setActiveId(activeId);
        loadedIdRef.current = activeId;
        // Guest documents always carry html (localStorage stores them whole).
        if (activeFile) { setDocFromHtml(activeFile.html ?? "<p></p>"); setDocTitle(activeFile.name); }
        // Guest deleted their last document: start screen, no auto-created doc.
        else { setDocFromHtml("<p></p>"); setDocTitle(""); openHome(false); }
        if (deepLinked) syncUrlToDoc(activeId);
        try {
          const ruler = localStorage.getItem(RULER_KEY);
          if (ruler === "true" || ruler === "false") setShowRuler(ruler === "true");
          if (!stored) host.guestStore.writeLibrary(list);
          host.guestStore.writeActiveId(activeId);
        } catch {}
        finishStartup();
        prefsLoadedRef.current = true;
      }
    })().catch(showStartupIssue).finally(() => window.clearTimeout(timeout));
    return cleanup;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser?.id, sessionPending, startupAttempt]);

  // Persist preferences to the user's metadata (signed-in only), debounced.
  const prefTheme = embed ? null : isDark ? "dark" : "light";
  const prefLocale = embed ? null : locale;
  useEffect(() => {
    if (!isAuthed || !prefsLoadedRef.current) return;
    if (prefsSaveTimer.current) clearTimeout(prefsSaveTimer.current);
    prefsSaveTimer.current = setTimeout(() => {
      const editing = {
        zoom: zoomPercent,
        margin: pageMarginCm,
        orientation: pageOrientation,
        bg: paperBgColor,
        spellLang,
        printHeader: printHeaderFooter,
        pageNumbers,
        pageNumberFormat,
        spellcheck: spellcheckOn,
        toolbar: showToolbar,
        ruler: showRuler,
      };
      // Embed mode: theme and language are the host's, never saved as editor preferences.
      host.preferences.save(prefTheme === null || prefLocale === null ? editing
        : { theme: prefTheme, ...editing, locale: prefLocale }).catch(() => {
        // Warn once per session — repeating it on every settings tweak would nag.
        if (prefsErrorShownRef.current) return;
        prefsErrorShownRef.current = true;
        toast.error(t.toast.prefsSaveFailed);
      });
    }, 700);
  }, [
    host, isAuthed, prefTheme, zoomPercent, pageMarginCm, pageOrientation, paperBgColor,
    spellLang, printHeaderFooter, pageNumbers, pageNumberFormat, spellcheckOn, showToolbar, showRuler, prefLocale,
  ]);

  const handleInsertTable = useCallback((rows: number, cols: number) => {
    const v = viewRef.current;
    if (!v) return;
    insertTable(rows, cols)(v.state, v.dispatch);
    v.focus();
  }, []);

  const handleInsertPageBreak = useCallback(() => {
    const v = viewRef.current;
    if (!v) return;
    insertPageBreak()(v.state, v.dispatch,v);
    v.focus();
  }, []);

  const handleLinkAdd = useCallback(() => {
    const v = viewRef.current;
    if (!v) return;
    if (v.state.selection.empty) {
      toast.warning(t.toast.selectTextToLink);
      return;
    }
    // Prefill with an existing link's href when editing.
    let existing = "";
    const linkMark = mySchema.marks.link;
    v.state.doc.nodesBetween(v.state.selection.from, v.state.selection.to, (node) => {
      if (!existing) {
        const mk = linkMark.isInSet(node.marks);
        if (mk) existing = String(mk.attrs.href || "");
      }
      return true;
    });
    setLinkDialog({ mode: "link", value: existing });
  }, []);

  useEffect(() => {
    editorHandlers.openLinkDialog = handleLinkAdd;
    return () => { editorHandlers.openLinkDialog = undefined; };
  }, [handleLinkAdd]);

  const removeLink = useCallback(() => {
    const v = viewRef.current;
    if (!v) return;
    const { from, to } = v.state.selection;
    v.dispatch(v.state.tr.removeMark(from, to, mySchema.marks.link));
    setLinkDialog(null);
    v.focus();
  }, []);

  // ── Link card actions (popover shown when clicking a link in the doc) ─────
  const editLinkFromCard = useCallback(() => {
    const v = viewRef.current;
    const card = linkCard;
    if (!v || !card) return;
    v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, card.from, card.to)));
    setLinkCard(null);
    handleLinkAdd();
  }, [linkCard, handleLinkAdd]);

  const removeLinkFromCard = useCallback(() => {
    const v = viewRef.current;
    const card = linkCard;
    if (!v || !card) return;
    v.dispatch(v.state.tr.removeMark(card.from, card.to, mySchema.marks.link));
    setLinkCard(null);
    v.focus();
  }, [linkCard]);

  // Dismiss the link card on Escape or when clicking outside it and the editor.
  useEffect(() => {
    if (!linkCard) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("[data-link-card]") || t?.closest(".ProseMirror")) return;
      setLinkCard(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setLinkCard(null); };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [linkCard]);

  const applyLinkDialog = useCallback(() => {
    const v = viewRef.current;
    const dialog = linkDialog;
    if (!v || !dialog) return;
    const raw = dialog.value.trim();
    if (!raw) { setLinkDialog(null); return; }
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
    const href = sanitizeHref(withScheme);
    if (!href) { setLinkDialog(null); return; }

    if (dialog.mode === "image") {
      const node = mySchema.nodes.image.create({ src: href, alt: "", title: "", width: "480px" });
      if (v.editable) v.dispatch(insertImagesAtSelection(v.state, [node]));
    } else {
      const mt = mySchema.marks.link;
      const tr = v.state.tr;
      v.state.selection.ranges.forEach(({ $from, $to }) => {
        tr.removeMark($from.pos, $to.pos, mt);
        tr.addMark($from.pos, $to.pos, mt.create({ href, title: "" }));
      });
      v.dispatch(tr);
    }
    setLinkDialog(null);
    v.focus();
  }, [linkDialog]);

  const handleImageAdd = useCallback(() => {
    imageInputRef.current?.click();
  }, []);

  const handleImageUrlAdd = useCallback(() => {
    setLinkDialog({ mode: "image", value: "" });
  }, []);

  const handleInsertTab = useCallback(() => {
    const view = viewRef.current;
    if (view && view.editable) { insertTabCharacter(view.state, view.dispatch); view.focus(); }
  }, []);

  const handleInsertColumnBreak = useCallback(() => {
    const view = viewRef.current;
    if (!view || !view.editable) return;
    if (!insertColumnBreak(view.state, view.dispatch)) toast.warning(sectionLabels(locale).columnBreakUnavailable);
    view.focus();
  }, [locale]);

  const handleInsertDivider = useCallback(() => {
    const v = viewRef.current;
    if (!v) return;
    const hr = mySchema.nodes.horizontal_rule.create();
    const paragraph = mySchema.nodes.paragraph.create();
    const pos = v.state.selection.from;
    v.dispatch(v.state.tr.insert(pos, [hr, paragraph]).scrollIntoView());
    v.focus();
  }, []);

  const handleInsertText = useCallback((text: string) => {
    const v = viewRef.current;
    if (!v) return;
    v.dispatch(v.state.tr.insertText(text).scrollIntoView());
    v.focus();
  }, []);

  const handleInsertDate = useCallback(() => {
    const stamp = new Date().toLocaleDateString(undefined, {
      year: "numeric", month: "long", day: "numeric",
    });
    handleInsertText(stamp);
  }, [handleInsertText]);

  const handleInsertVariable = useCallback((name: string, format?: string) => {
    const value = resolveVariable(name, format, variableContext, variableContext.locale);
    if (value) handleInsertText(value);
  }, [handleInsertText]);

  const openFind = useCallback(() => {
    setFindOpen(true);
    requestAnimationFrame(() => {
      findInputRef.current?.focus();
      findInputRef.current?.select();
    });
  }, []);

  // Same panel as Find, but focus starts in the replace field.
  const openReplace = useCallback(() => {
    setFindOpen(true);
    requestAnimationFrame(() => {
      replaceInputRef.current?.focus();
      replaceInputRef.current?.select();
    });
  }, []);

  // Rename from the File menu: focus the title input when it's on screen,
  // otherwise fall back to a dialog (narrow screens hide the header input).
  const renameActiveDoc = useCallback(async () => {
    const input = document.querySelector<HTMLInputElement>('input[data-document-title]');
    if (input && input.offsetParent !== null) {
      input.focus();
      input.select();
      return;
    }
    const next = await promptDialog({
      title: t.dialog.renameTitle,
      label: t.dialog.renameLabel,
      defaultValue: docTitle,
      confirmLabel: t.dialog.renameConfirm,
    });
    if (next) renameActive(next);
  }, [docTitle, promptDialog, renameActive]);

  const closeFind = useCallback(() => {
    setFindOpen(false);
    const v = viewRef.current;
    if (v) { clearSearch(v); v.focus(); }
  }, []);

  const setLineSpacing = useCallback((lineHeight: number | null) => {
    const v = viewRef.current;
    if (!v) return;
    const { from, to } = v.state.selection;
    const tr = v.state.tr;
    v.state.doc.nodesBetween(from, to, (node, pos) => {
      if (node.type === mySchema.nodes.paragraph || node.type === mySchema.nodes.heading) {
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, lineHeight, paragraphFormat: { ...node.attrs.paragraphFormat,lineMode:"multiple",lineValue:lineHeight || 1.5 } });
      }
    });
    v.dispatch(tr); v.focus();
  }, []);

  const clearFormatting = useCallback(() => {
    const v = viewRef.current;
    if (!v) return;
    const { from, to, empty } = v.state.selection;
    if (empty) return;
    const tr = v.state.tr;
    Object.values(mySchema.marks).forEach((markType) => tr.removeMark(from, to, markType));
    v.state.doc.nodesBetween(from, to, (node, pos) => {
      if (node.type === mySchema.nodes.heading || node.type === mySchema.nodes.code_block) {
        tr.setNodeMarkup(pos, mySchema.nodes.paragraph, {
          textAlign: node.attrs.textAlign ?? null, indent: node.attrs.indent ?? 0, lineHeight: null,
        });
      }
    });
    v.dispatch(tr); v.focus();
  }, []);

  // ── Change case ──────────────────────────────────────────────────────────
  const changeCase = useCallback((kind: CaseKind) => {
    const v = viewRef.current;
    if (!v) return;
    const { from, to, empty } = v.state.selection;
    if (empty) { toast.warning(t.toast.selectTextFirst); return; }
    const tr = v.state.tr;
    v.state.doc.nodesBetween(from, to, (node, pos) => {
      if (!node.isText || !node.text) return true;
      const s = Math.max(from, pos);
      const e = Math.min(to, pos + node.text.length);
      if (s >= e) return true;
      const slice = node.text.slice(s - pos, e - pos);
      const next = transformCase(slice, kind);
      if (next !== slice) {
        tr.replaceWith(tr.mapping.map(s), tr.mapping.map(e), mySchema.text(next, node.marks));
      }
      return true;
    });
    if (tr.docChanged) v.dispatch(tr);
    v.focus();
  }, []);

  // ── References and live table of contents ─────────────────────────────────
  const insertTOC = useCallback(() => setReferenceDialog("toc"), []);
  const updateReferences = useCallback(async () => {
    const view = viewRef.current;
    if (!view) return;
    try {
      await flushDocumentOutputLayout(view);
      toast.success(referenceLabels(locale).updated);
    } catch { toast.error(referenceLabels(locale).layoutError); }
  }, [locale]);

  // ── Read aloud (speechSynthesis) ─────────────────────────────────────────
  const toggleReadAloud = useCallback(() => {
    if (readingAloud) {
      window.speechSynthesis?.cancel();
      setReadingAloud(false);
      return;
    }
    const v = viewRef.current;
    if (!v) return;
    if (!("speechSynthesis" in window)) {
      toast.error(t.toast.readAloudUnsupported);
      return;
    }
    const sel = v.state.selection;
    const text = (sel.empty
      ? v.state.doc.textBetween(0, v.state.doc.content.size, ". ", " ")
      : v.state.doc.textBetween(sel.from, sel.to, ". ", " ")
    ).trim();
    if (!text) return;
    window.speechSynthesis.cancel();
    // Chunk into short utterances — some engines cut off long single utterances.
    const sentences = text.match(/[^.!?\n]+[.!?\n]*/g) || [text];
    const groups: string[] = [];
    let cur = "";
    for (const s of sentences) {
      if ((cur + s).length > 250 && cur) { groups.push(cur); cur = s; }
      else cur += s;
    }
    if (cur.trim()) groups.push(cur);
    groups.forEach((g, i) => {
      const u = new SpeechSynthesisUtterance(g);
      if (spellLang !== "auto") u.lang = spellLang;
      if (i === groups.length - 1) u.onend = () => setReadingAloud(false);
      u.onerror = () => setReadingAloud(false);
      window.speechSynthesis.speak(u);
    });
    setReadingAloud(true);
  }, [readingAloud, spellLang]);

  useEffect(() => () => { window.speechSynthesis?.cancel(); }, []);

  const toggleDark = useCallback(() => {
    if (embed) return; // the host owns the theme
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      try { localStorage.setItem("wordpad-theme", next ? "dark" : "light"); } catch {}
      return next;
    });
  }, [embed]);

  // Sync dark-mode state with the class applied pre-paint by the layout script
  useEffect(() => {
    if (embed) return;
    setIsDark(document.documentElement.classList.contains("dark"));
  }, [embed]);

  // Browser tab title reflects the active document (embed mode: only through the host's formatter)
  const embedTitle = embed?.title;
  useEffect(() => {
    if (embed) {
      if (embedTitle) document.title = embedTitle(docTitle || t.sidebar.untitled);
      return;
    }
    document.title = `${docTitle || t.sidebar.untitled} — EDTRDocs`;
  }, [docTitle, t.sidebar.untitled, embed, embedTitle]);

  // Keep the search plugin in sync with the find panel inputs
  useEffect(() => {
    const v = viewRef.current;
    if (!v) return;
    if (findOpen) setSearch(v, findQuery, caseSensitive, wholeWord);
  }, [findQuery, caseSensitive, wholeWord, findOpen]);

  // Ctrl+F / Ctrl+H open the find panel
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "f" || e.key === "h")) {
        e.preventDefault();
        if (e.key === "h") openReplace();
        else openFind();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openFind, openReplace]);

  const updateSelectedImageAttrs = useCallback((patch: Record<string, unknown>) => {
    const v = viewRef.current;
    if (!v) return;
    const sel = v.state.selection;
    if (!(sel instanceof NodeSelection) || sel.node.type !== mySchema.nodes.image) return;
    const tr = v.state.tr.setNodeMarkup(sel.from, undefined, {
      ...sel.node.attrs,
      ...patch,
    });
    tr.setSelection(NodeSelection.create(tr.doc, sel.from));
    v.dispatch(tr);
    v.focus();
  }, []);

  const rotateImage = useCallback(() => {
    const v = viewRef.current;
    if (!v) return;
    const sel = v.state.selection;
    if (!(sel instanceof NodeSelection) || sel.node.type !== mySchema.nodes.image) return;
    const current = Number(sel.node.attrs.rotate || 0);
    updateSelectedImageAttrs({ rotate: (current + 90) % 360 });
  }, [updateSelectedImageAttrs]);

  const flipImageHorizontal = useCallback(() => {
    const v = viewRef.current;
    if (!v) return;
    const sel = v.state.selection;
    if (!(sel instanceof NodeSelection) || sel.node.type !== mySchema.nodes.image) return;
    updateSelectedImageAttrs({ flipX: !sel.node.attrs.flipX });
  }, [updateSelectedImageAttrs]);

  const flipImageVertical = useCallback(() => {
    const v = viewRef.current;
    if (!v) return;
    const sel = v.state.selection;
    if (!(sel instanceof NodeSelection) || sel.node.type !== mySchema.nodes.image) return;
    updateSelectedImageAttrs({ flipY: !sel.node.attrs.flipY });
  }, [updateSelectedImageAttrs]);

  const setImageAlign = useCallback((align: "left" | "center" | "right") => {
    applyTextAlign(viewRef.current, mySchema, align);
  }, []);

  const openCropDialog = useCallback(() => {
    const v = viewRef.current;
    if (!v) return;
    const sel = v.state.selection;
    if (!(sel instanceof NodeSelection) || sel.node.type !== mySchema.nodes.image) return;
    const src = String(sel.node.attrs.src || "");
    if (!src) return;
    setCropSource(src);
    setCropDialogOpen(true);
  }, []);

  const applyCrop = useCallback(() => {
    const cropper = cropperRef.current;
    if (!cropper) return;
    const canvas = cropper.getCanvas();
    if (!canvas) {
      toast.error(t.toast.cropFailed);
      return;
    }
    try {
      const nextSrc = canvas.toDataURL("image/png");
      updateSelectedImageAttrs({ src: nextSrc });
      setCropDialogOpen(false);
      setCropSource(null);
    } catch {
      toast.error(t.toast.cropCrossOrigin);
    }
  }, [updateSelectedImageAttrs]);

  useEffect(() => {
    if (!slashMenu) return;
    requestAnimationFrame(() => slashSearchInputRef.current?.focus());
  }, [slashMenu]);

  useEffect(() => {
    if (!slashMenu) return;
    const list = slashListRef.current;
    if (!list) return;
    const activeItem = list.querySelector(`[data-slash-index="${slashMenu.selected}"]`) as HTMLElement | null;
    activeItem?.scrollIntoView({ block: "nearest" });
  }, [slashMenu?.selected, slashItems.length, slashMenu]);

  useEffect(() => {
    if (!slashMenu) return;
    const onPointerDown = (event: MouseEvent) => {
      if (slashMenuRef.current?.contains(event.target as Node)) return;
      closeSlashMenu();
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [slashMenu, closeSlashMenu]);

  useEffect(() => {
    const updatePosition = () => {
      const v = viewRef.current;
      if (!v) return;
      refreshImagePopover(v);
    };
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [refreshImagePopover]);

  useEffect(() => {
    if (!cropDialogOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setCropDialogOpen(false);
      setCropSource(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cropDialogOpen]);

  // Global shortcuts: Ctrl+P print, Ctrl+S flush save, Ctrl+O open file
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey)) return;
      if (e.key === "p") { e.preventDefault(); handlePrint(); }
      else if (e.key === "s") { e.preventDefault(); if (embed) persistNow(); else flushSave(); }
      // Import off: Cmd/Ctrl+O is left to the host (and the browser).
      else if (e.key === "o" && canImport) { e.preventDefault(); openFileDialog(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handlePrint, flushSave, openFileDialog, embed, persistNow, canImport]);

  // Spellcheck toggle + language apply directly to the contenteditable element
  useEffect(() => {
    const el = editorRef.current?.querySelector(".ProseMirror");
    if (!el) return;
    el.setAttribute("spellcheck", spellcheckOn ? "true" : "false");
    if (spellLang === "auto") el.removeAttribute("lang");
    else el.setAttribute("lang", spellLang);
  }, [spellcheckOn, spellLang]);

  // Guest-side persistence for spell language & print header preference
  useEffect(() => {
    try {
      const lang = localStorage.getItem("wordpad-spelllang");
      if (lang) setSpellLang(lang);
      if (localStorage.getItem("wordpad-printheader") === "1") setPrintHeaderFooter(true);
      if (localStorage.getItem("wordpad-orientation") === "landscape") setPageOrientation("landscape");
    } catch {}
  }, []);

  const changeSpellLang = useCallback((lang: string) => {
    setSpellLang(lang);
    try { localStorage.setItem("wordpad-spelllang", lang); } catch {}
  }, []);

  const changePageOrientation = useCallback((o: "portrait" | "landscape") => {
    updateDocumentLayout(l => ({ ...l,
      width: o === "landscape" ? Math.max(l.width, l.height) : Math.min(l.width, l.height),
      height: o === "landscape" ? Math.min(l.width, l.height) : Math.max(l.width, l.height),
      overrides: { ...l.overrides, orientation: true },
    }));
    try { localStorage.setItem("wordpad-orientation", o); } catch {}
  }, [updateDocumentLayout]);

  const togglePrintHeaderFooter = useCallback(() => {
    setPrintHeaderFooter((prev) => {
      try { localStorage.setItem("wordpad-printheader", prev ? "0" : "1"); } catch {}
      return !prev;
    });
  }, []);

  // Focus mode: Esc leaves it
  useEffect(() => {
    if (!focusMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFocusMode(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focusMode]);

  // Esc closes the version-history / shortcuts dialogs
  useEffect(() => {
    if (!versionsOpen && !shortcutsOpen && !aboutOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setVersionsOpen(false); setShortcutsOpen(false); setAboutOpen(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [versionsOpen, shortcutsOpen, aboutOpen]);

  // Small screens: fit the A4 page to the viewport once on load
  useEffect(() => {
    if (window.innerWidth < 834) {
      // with the zoom slider: Fit's rule, on the editor's own width
      const shell = editorShellRef.current;
      if (zoomSlider && shell) setZoomPercent(fitZoom(shell.clientWidth - 16, 794));
      else setZoomPercent(Math.max(50, Math.floor(((window.innerWidth - 16) / 794) * 100)));
    }
  }, [zoomSlider]);

  // Frame-anchored overlays: the viewport on wordpad.info, the editor's root in embed mode.
  const overlay = embed ? "absolute" : "fixed";
  void tick; // re-render on every transaction so the match counter stays fresh
  const searchInfo = findOpen && viewRef.current ? getSearchState(viewRef.current) : undefined;
  const matchTotal = searchInfo?.matches.length ?? 0;
  const matchCurrent = matchTotal > 0 ? (searchInfo!.current + 1) : 0;

  return (
    // Embed mode: fill the host's container and be the stacking context and containing block of the
    // editor's frame-anchored overlays (find panel, focus pill, own dialogs), which are absolute
    // there instead of fixed. Overlays placed at viewport coordinates (link card, slash menu, image
    // toolbar anchor) stay fixed: a fixed containing block (contain/transform) would shift them by
    // the host's chrome.
    <div className={embed ? "relative isolate flex h-full" : "flex h-screen"}>
      {/* Hidden inputs for image insert and file open */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void insertImageFiles([f]);
        }}
      />
      <input
        ref={openInputRef}
        type="file"
        accept={OPEN_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) handleOpenFile(f);
        }}
      />
      {/* Main column */}
      <div className={"flex " + (embed ? "h-full" : "h-screen") + " flex-1 min-w-0 flex-col overflow-hidden"}>
      {!focusMode && (
      <MenuBar
        headerCollapsed={chromeCollapsed}
        viewRef={viewRef}
        schema={mySchema}
        marginPreset={presetMargin}
        onMarginPreset={changeMarginPreset}
        onTabStops={showTabs}
        onInsertTab={handleInsertTab}
        onInsertColumnBreak={handleInsertColumnBreak}
        onSectionLayout={showSectionLayout}
        onCustomMargins={showMargins}
        pageOrientation={pageOrientation}
        onPageOrientationChange={changePageOrientation}
        onPrint={handlePrint}
        docTitle={docTitle}
        onTitleChange={renameActive}
        onNewDoc={createFile}
        onShowHome={showHome}
        onSave={saveNow}
        onCopyLink={copyActiveDocLink}
        onRenameDoc={renameActiveDoc}
        onDeleteDoc={deleteActiveDoc}
        onReplace={openReplace}
        onNewFromTemplate={createFromTemplate}
        onOpenFile={openFileDialog}
        onExport={exportActive}
        onShowVersions={hostVersions ? openHostVersions : openVersions}
        onShowShortcuts={showShortcuts}
        onShowAbout={showAbout}
        onFind={openFind}
        onHeaderFooter={showRunningEditor}
        onParagraph={showParagraph}
        onStyles={showStyles}
        onTableProperties={showTableProperties}
        onInsertTable={handleInsertTable}
        onPageBreakAdd={handleInsertPageBreak}
        onLinkAdd={handleLinkAdd}
        onImageAdd={handleImageAdd}
        onImageUrlAdd={keepRemoteImages ? handleImageUrlAdd : undefined}
        onInsertTextBox={handleInsertTextBox}
        onInsertDivider={handleInsertDivider}
        onInsertSymbol={handleInsertText}
        onInsertDate={handleInsertDate}
        onInsertVariable={handleInsertVariable}
        onLineSpacing={setLineSpacing}
        onClearFormatting={clearFormatting}
        zoomPercent={zoomPercent}
        onZoomChange={applyZoom}
        showToolbar={showToolbar}
        onToggleToolbar={toggleToolbar}
        showImageLayers={imageLayersState !== null}
        onToggleImageLayers={toggleImageLayers}
        showSectionMarkers={showSectionMarkers}
        onToggleSectionMarkers={() => setShowSectionMarkers(value => !value)}
        showRuler={showRuler}
        onToggleRuler={toggleRuler}
        spellcheckOn={spellcheckOn}
        onToggleSpellcheck={toggleSpellcheck}
        spellLang={spellLang}
        onSpellLangChange={changeSpellLang}
        onChangeCase={changeCase}
        onInsertTOC={insertTOC}
        onReference={setReferenceDialog}
        onBibliography={() => setBibliographyDialog({})}
        onNote={showNote}
        onUpdateReferences={updateReferences}
        readingAloud={readingAloud}
        onToggleReadAloud={toggleReadAloud}
        focusMode={focusMode}
        onToggleFocusMode={toggleFocusMode}
        pageNumbers={pageNumbers}
        onPageNumbersChange={changePageNumbers}
        pageNumberFormat={pageNumberFormat}
        onPageNumberFormatChange={changePageNumberFormat}
        printHeaderFooter={printHeaderFooter}
        onTogglePrintHeaderFooter={togglePrintHeaderFooter}
        isDark={isDark}
        onToggleDark={toggleDark}
        user={user}
        onLogin={openAuth}
        onLogout={logout}
        onOpenProfile={openProfile}
        embedded={!!embed}
        titleBar={showTitleBar}
        hostMenu={embed?.menu}
        menuInRibbon={menuInRibbon}
        menuSlot={ribbonMenuSlot}
        canImport={canImport}
        canExport={canExport}
        canExportPdf={canExportPdf}
        canVersions={canVersions}
        canTemplates={canTemplates}
      />
      )}
      {user && !user.emailVerified && !verifyDismissed && (
        <div className="flex items-center gap-2 border-b border-amber-300/60 bg-amber-50 px-3 py-1.5 text-[12px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <Warning size={15} weight="fill" className="shrink-0" />
          <span className="min-w-0 flex-1">{t.verify.banner(user.email)}</span>
          <button type="button" onClick={resendVerification} className="shrink-0 font-medium underline-offset-2 hover:underline">
            {t.verify.resend}
          </button>
          <button type="button" onClick={() => setVerifyDismissed(true)} aria-label={t.verify.dismiss} className="shrink-0 rounded p-0.5 hover:bg-amber-500/20">
            <X size={13} />
          </button>
        </div>
      )}
      {showToolbar && !focusMode && (
        <Toolbar
          viewRef={viewRef}
          schema={mySchema}
          onInsertTable={handleInsertTable}
          onPageBreakAdd={handleInsertPageBreak}
          onLinkAdd={handleLinkAdd}
          onImageAdd={handleImageAdd}
          tick={tick}
          compact={chromeCollapsed}
          singleRow={compactToolbar}
          ribbon={compactToolbar ? (() => {
            // The menus' handlers and switches (see <MenuBar> above), for the File menu and the tabs other than Home
            const panelFor = (tab: Exclude<RibbonTab, "home"> | "file") => <RibbonPanelView tab={tab}
              viewRef={viewRef} onShowHome={user || embed ? showHome : goLanding} onOpenFile={openFileDialog} onSave={saveNow}
              onShowVersions={hostVersions ? openHostVersions : openVersions} onRenameDoc={renameActiveDoc}
              onExport={exportActive} onPrint={handlePrint} printHeaderFooter={printHeaderFooter}
              onTogglePrintHeaderFooter={togglePrintHeaderFooter} onDeleteDoc={deleteActiveDoc}
              onImageUrlAdd={keepRemoteImages ? handleImageUrlAdd : undefined} onInsertTextBox={handleInsertTextBox}
              onHeaderFooter={showRunningEditor} onInsertTOC={insertTOC} onInsertSymbol={handleInsertText} onInsertDate={handleInsertDate}
              pageOrientation={pageOrientation} onPageOrientationChange={changePageOrientation}
              marginPreset={presetMargin} onMarginPreset={changeMarginPreset} onCustomMargins={showMargins} onSectionLayout={showSectionLayout}
              pageNumbers={pageNumbers} onPageNumbersChange={changePageNumbers} pageNumberFormat={pageNumberFormat} onPageNumberFormatChange={changePageNumberFormat}
              onLineSpacing={setLineSpacing} onParagraph={showParagraph}
              zoomPercent={zoomPercent} onZoomChange={applyZoom} showRuler={showRuler} onToggleRuler={toggleRuler}
              showSectionMarkers={showSectionMarkers} onToggleSectionMarkers={() => setShowSectionMarkers(value => !value)}
              showImageLayers={imageLayersState !== null} onToggleImageLayers={toggleImageLayers}
              spellcheckOn={spellcheckOn} onToggleSpellcheck={toggleSpellcheck} spellLang={spellLang} onSpellLangChange={changeSpellLang}
              focusMode={focusMode} onToggleFocusMode={toggleFocusMode} readingAloud={readingAloud} onToggleReadAloud={toggleReadAloud}
              canImport={canImport} canExport={canExport} canExportPdf={canExportPdf} canVersions={canVersions}
            />;
            return {
              tab: ribbonTab,
              onTab: setRibbonTab,
              leadRef: menuInRibbon ? setRibbonMenuSlot : undefined,
              // until the panels' chunk is in (fetched on mount), a still button holds File's place
              fileMenu: <Suspense fallback={<button type="button" disabled className={RIBBON_TAB_CLASS}>{t.menu.file}</button>}>{panelFor("file")}</Suspense>,
              panel: ribbonTab === "home" ? null : <Suspense fallback={null}>{panelFor(ribbonTab)}</Suspense>,
            };
          })() : undefined}
          nativeEmoji={embed?.features?.emojiImages === false}
        />
      )}
      {bibliographyLayoutError && <div role="alert" data-bibliography-layout-alert className="border-b bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">{({tr:"Kaynakça güncellenemedi",fr:"Impossible de mettre à jour la bibliographie",zh:"无法更新参考文献",ar:"تعذر تحديث المراجع"} as Record<string,string>)[locale] || "Bibliography could not update"}: {bibliographyLayoutError}</div>}
      {noteLayoutError && <div role="alert" data-note-layout-alert className="flex items-center gap-2 border-b border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"><Warning size={16} className="shrink-0" /><span>{noteLabels(locale).layoutError}</span></div>}
      {referenceLayoutError && <div role="alert" data-reference-layout-alert className="flex items-center gap-2 border-b border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"><Warning size={16} className="shrink-0" /><span>{referenceLabels(locale).layoutError}</span></div>}
      {columnLayoutError && <div role="alert" data-column-layout-alert className="flex items-center gap-2 border-b border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
        <Warning size={16} weight="fill" className="shrink-0" />
        <span className="min-w-0 flex-1">{sectionLabels(locale).columnLayoutError}</span>
        <button type="button" onClick={showSectionLayout} className="shrink-0 underline underline-offset-2">{sectionLabels(locale).title}</button>
      </div>}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <div className="edtr-editor-workspace relative flex min-h-0 min-w-0 flex-1 flex-col"
        data-rulers-visible={showRuler && !focusMode ? "true" : undefined} data-document-loading={initialLoading ? "true" : undefined}>
      {showRuler && !focusMode && (initialLoading ? <div className="edtr-ruler" aria-hidden="true" /> : (
        <Suspense fallback={<div className="edtr-ruler" aria-hidden="true" />}>
          <TabRuler view={viewRef.current} tick={tick} zoom={zoomPercent} shellRef={editorShellRef} onOpenDialog={showTabs} onHide={toggleRuler}
            margins={embed?.features?.rulerMargins === true} />
        </Suspense>
      ))}
      {/* The default paper colour is the theme's (--docs-shell-bg); only a colour the user
          picked is set inline, and dark mode overrides it (editor.css). */}
      <div
        ref={editorShellRef}
        className="editor-shell relative min-h-0 min-w-0"
        style={paperBgColor.toLowerCase() === DEFAULT_EDITOR_BG ? undefined : { backgroundColor: paperBgColor, ["--shell-bg" as any]: paperBgColor }}
        aria-busy={initialLoading}
      >
        {initialLoading && (
          <div className="edtr-editor-loading" aria-hidden="true">
            <div className="edtr-editor-loading-paper" style={pageStyle}>
              <div className="edtr-editor-loading-lines motion-safe:animate-pulse">
                <span /><span /><span /><span />
              </div>
            </div>
          </div>
        )}
        {startupIssue && (
          <div className="absolute inset-0 z-10 flex items-start justify-center bg-background/95 p-4 pt-12" role="alert" data-editor-startup-issue>
            <div className="max-w-sm rounded-lg border bg-card p-4 text-sm shadow-sm">
              <p>{({
                en: "The editor could not open your saved documents. Your saved data has not been reset.",
                tr: "Editör kayıtlı belgelerini açamadı. Kayıtlı verilerin sıfırlanmadı.",
                fr: "L’éditeur n’a pas pu ouvrir vos documents enregistrés. Vos données n’ont pas été réinitialisées.",
                zh: "编辑器无法打开已保存的文档。已保存的数据未被重置。",
                ar: "تعذّر فتح المستندات المحفوظة. لم تُعَد تهيئة بياناتك المحفوظة.",
              })[locale]}</p>
              <button type="button" className="mt-3 rounded bg-primary px-3 py-1.5 text-primary-foreground" onClick={() => {
                if (sessionPending) { window.location.reload(); return; }
                setStartupIssue(false);
                setInitialLoading(true);
                setStartupAttempt(attempt => attempt + 1);
              }}>
                {({ en: "Reload editor", tr: "Editörü yeniden yükle", fr: "Recharger l’éditeur", zh: "重新加载编辑器", ar: "إعادة تحميل المحرر" })[locale]}
              </button>
            </div>
          </div>
        )}
        <TableContextMenu viewRef={viewRef} onProperties={showTableProperties}>
          <div>
            <div className="pm-page" ref={editorRef} style={pageStyle} />
          </div>
        </TableContextMenu>
      </div>
      </div>
      {imageLayersState && <Suspense fallback={null}><ImageLayersPanel viewRef={viewRef} state={imageLayersState} onClose={closeImageLayers} /></Suspense>}
      </div>
      <div ref={printRef} className="edtr-print-root" style={{ display: "none" }} aria-hidden="true" />
      {focusMode && (
        <button
          type="button"
          onClick={() => setFocusMode(false)}
          title={`${t.status.exitFocusMode} (Esc)`}
          className={overlay + " right-4 top-4 z-[1100] flex items-center gap-1.5 rounded-lg border border-border bg-card/90 px-3 py-1.5 text-xs text-muted-foreground shadow-md backdrop-blur hover:text-foreground"}
        >
          <ArrowsInSimple size={14} /> {t.status.exitFocusMode}
        </button>
      )}
      {imagePopover && !imageLayoutOpen && (
        <Popover open>
          <PopoverAnchor asChild>
            <span
              aria-hidden="true"
              style={{
                position: "fixed",
                left: imagePopover.left,
                top: imagePopover.top,
                width: 1,
                height: 1,
                pointerEvents: "none",
              }}
            />
          </PopoverAnchor>
          <PopoverContent data-image-toolbar="" side="bottom" align="center" sideOffset={8} onOpenAutoFocus={e => e.preventDefault()} className="w-auto max-w-[calc(100vw-16px)] p-1">
            <div className="flex flex-wrap items-center gap-1">
              <button type="button" className="outline-none focus:outline-none focus-visible:outline-none focus:ring-0 focus-visible:ring-0 h-8 rounded px-2 text-xs hover:bg-accent/70" onMouseDown={e=>e.preventDefault()} onClick={()=>setImageLayoutOpen(true)}>{t.image.layout}</button>
              <button type="button" className="outline-none focus:outline-none focus-visible:outline-none focus:ring-0 focus-visible:ring-0 h-8 w-8 rounded hover:bg-accent/70" title={t.image.rotate} aria-label={t.image.rotate} onMouseDown={(e) => e.preventDefault()} onClick={rotateImage}>
                <ArrowClockwise className="mx-auto h-4 w-4" />
              </button>
              <button type="button" className="outline-none focus:outline-none focus-visible:outline-none focus:ring-0 focus-visible:ring-0 h-8 w-8 rounded hover:bg-accent/70" title={t.image.crop} aria-label={t.image.crop} onMouseDown={(e) => e.preventDefault()} onClick={openCropDialog}>
                <Crop className="mx-auto h-4 w-4" />
              </button>
              <button type="button" className="outline-none focus:outline-none focus-visible:outline-none focus:ring-0 focus-visible:ring-0 h-8 w-8 rounded hover:bg-accent/70 aria-pressed:bg-accent aria-pressed:text-accent-foreground" title={t.image.flipHorizontal} aria-label={t.image.flipHorizontal} aria-pressed={imagePopover.flipX} onMouseDown={(e) => e.preventDefault()} onClick={flipImageHorizontal}>
                <FlipHorizontal className="mx-auto h-4 w-4" />
              </button>
              <button type="button" className="outline-none focus:outline-none focus-visible:outline-none focus:ring-0 focus-visible:ring-0 h-8 w-8 rounded hover:bg-accent/70 aria-pressed:bg-accent aria-pressed:text-accent-foreground" title={t.image.flipVertical} aria-label={t.image.flipVertical} aria-pressed={imagePopover.flipY} onMouseDown={(e) => e.preventDefault()} onClick={flipImageVertical}>
                <FlipVertical className="mx-auto h-4 w-4" />
              </button>
              <div className="mx-1 h-5 w-px bg-border" />
              <button type="button" className="outline-none focus:outline-none focus-visible:outline-none focus:ring-0 focus-visible:ring-0 h-8 w-8 rounded hover:bg-accent/70 aria-pressed:bg-accent aria-pressed:text-accent-foreground" title={t.image.alignLeft} aria-label={t.image.alignLeft} aria-pressed={imagePopover.align === "left"} onMouseDown={(e) => e.preventDefault()} onClick={() => setImageAlign("left")}>
                <TextAlignLeft className="mx-auto h-4 w-4" />
              </button>
              <button type="button" className="outline-none focus:outline-none focus-visible:outline-none focus:ring-0 focus-visible:ring-0 h-8 w-8 rounded hover:bg-accent/70 aria-pressed:bg-accent aria-pressed:text-accent-foreground" title={t.image.alignCenter} aria-label={t.image.alignCenter} aria-pressed={imagePopover.align === "center"} onMouseDown={(e) => e.preventDefault()} onClick={() => setImageAlign("center")}>
                <TextAlignCenter className="mx-auto h-4 w-4" />
              </button>
              <button type="button" className="outline-none focus:outline-none focus-visible:outline-none focus:ring-0 focus-visible:ring-0 h-8 w-8 rounded hover:bg-accent/70 aria-pressed:bg-accent aria-pressed:text-accent-foreground" title={t.image.alignRight} aria-label={t.image.alignRight} aria-pressed={imagePopover.align === "right"} onMouseDown={(e) => e.preventDefault()} onClick={() => setImageAlign("right")}>
                <TextAlignRight className="mx-auto h-4 w-4" />
              </button>
            </div>
          </PopoverContent>
        </Popover>
      )}
      {cropDialogOpen && cropSource && (
        <div className={overlay + " inset-0 z-[1300] flex items-center justify-center bg-black/40 p-4"}>
          <div role="dialog" aria-modal="true" aria-label={t.dialog.cropImage} className="w-full max-w-4xl rounded-lg border border-border bg-card text-card-foreground p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">{t.dialog.cropImage}</h3>
              <button
                type="button"
                className="rounded border border-input px-2 py-1 text-xs hover:bg-accent/70"
                onClick={() => {
                  setCropDialogOpen(false);
                  setCropSource(null);
                }}
              >
                {t.dialog.close}
              </button>
            </div>
            <div className="h-[520px] w-full overflow-hidden rounded border border-border bg-muted">
              <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted-foreground">{t.dialog.loadingCropper}</div>}>
                <Cropper
                  ref={cropperRef}
                  src={cropSource}
                  className="h-full w-full"
                />
              </Suspense>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                className="rounded border border-input px-3 py-1.5 text-sm hover:bg-accent/70"
                onClick={() => {
                  setCropDialogOpen(false);
                  setCropSource(null);
                }}
              >
                {t.dialog.cancel}
              </button>
              <button
                type="button"
                className="rounded bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90"
                onClick={applyCrop}
              >
                {t.dialog.applyCrop}
              </button>
            </div>
          </div>
        </div>
      )}
      {linkDialog && (
        <div
          className={overlay + " inset-0 z-[1300] flex items-center justify-center bg-black/40 p-4"}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setLinkDialog(null); }}
        >
          <div role="dialog" aria-modal="true" aria-label={linkDialog.mode === "link" ? t.dialog.insertLink : t.dialog.insertImageUrl} className="w-full max-w-sm rounded-lg border border-border bg-popover text-popover-foreground p-4 shadow-2xl">
            <h3 className="mb-2 text-sm font-semibold">
              {linkDialog.mode === "link" ? t.dialog.insertLink : t.dialog.insertImageUrl}
            </h3>
            <input
              autoFocus
              dir="ltr"
              value={linkDialog.value}
              onChange={(e) => setLinkDialog((prev) => prev ? { ...prev, value: e.target.value } : prev)}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); applyLinkDialog(); }
                else if (e.key === "Escape") { e.preventDefault(); setLinkDialog(null); }
              }}
              placeholder={linkDialog.mode === "link" ? t.dialog.linkPlaceholder : t.dialog.imagePlaceholder}
              className="w-full rounded border border-input bg-background px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
            />
            <div className="mt-3 flex items-center justify-end gap-2">
              {linkDialog.mode === "link" && (
                <button
                  type="button"
                  onClick={removeLink}
                  className="me-auto rounded px-2 py-1.5 text-xs text-destructive hover:bg-destructive/10"
                >
                  {t.dialog.removeLink}
                </button>
              )}
              <button
                type="button"
                onClick={() => setLinkDialog(null)}
                className="rounded border border-input px-3 py-1.5 text-sm hover:bg-accent/70"
              >
                {t.dialog.cancel}
              </button>
              <button
                type="button"
                onClick={applyLinkDialog}
                className="rounded bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90"
              >
                {t.dialog.apply}
              </button>
            </div>
          </div>
        </div>
      )}
      {linkCard && (
        <div
          data-link-card
          className="fixed z-[1250] flex items-center gap-1 rounded-md border border-border bg-popover px-2 py-1.5 text-popover-foreground shadow-lg"
          style={{ left: linkCard.left, top: linkCard.top }}
        >
          <a
            href={linkCard.href}
            target="_blank"
            rel="noopener noreferrer"
            className="max-w-[200px] truncate text-xs text-blue-600 underline underline-offset-2 dark:text-blue-400"
            title={linkCard.href}
          >
            {linkCard.href.replace(/^https?:\/\//, "")}
          </a>
          <span className="mx-0.5 h-4 w-px bg-border" />
          <a
            href={linkCard.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={uiText(t, "Open link in new tab")}
            className="rounded p-1 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          >
            <ArrowSquareOut size={14} />
          </a>
          <button
            type="button"
            onClick={editLinkFromCard}
            aria-label={uiText(t, "Edit link")}
            className="rounded p-1 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          >
            <PencilSimple size={14} />
          </button>
          <button
            type="button"
            onClick={removeLinkFromCard}
            aria-label={t.dialog.removeLink}
            className="rounded p-1 hover:bg-destructive/15 hover:text-destructive focus-visible:outline-2 focus-visible:outline-ring"
          >
            <LinkBreak size={14} />
          </button>
        </div>
      )}
      {findOpen && (
        <div className={overlay + " right-4 top-20 z-[1250] w-[330px] rounded-md border border-border bg-popover text-popover-foreground shadow-lg p-2.5 space-y-2"}>
          <div className="flex items-center gap-1.5">
            <input
              ref={findInputRef}
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  const v = viewRef.current;
                  if (v) (e.shiftKey ? findPrev : findNext)(v);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  closeFind();
                }
              }}
              placeholder={t.find.findPlaceholder}
              className="flex-1 rounded border border-input bg-background px-2 py-1 text-sm outline-none focus:ring-1 focus:ring-ring"
            />
            <span className="text-[11px] tabular-nums text-muted-foreground w-12 text-center shrink-0">
              {matchTotal ? `${matchCurrent}/${matchTotal}` : findQuery ? "0/0" : ""}
            </span>
            <button type="button" title="Previous (Shift+Enter)"
              className="h-7 w-7 rounded hover:bg-accent/70 text-sm shrink-0"
              onClick={() => { const v = viewRef.current; if (v) findPrev(v); }}>↑</button>
            <button type="button" title="Next (Enter)"
              className="h-7 w-7 rounded hover:bg-accent/70 text-sm shrink-0"
              onClick={() => { const v = viewRef.current; if (v) findNext(v); }}>↓</button>
            <button type="button" title="Close (Esc)"
              className="h-7 w-7 rounded hover:bg-accent/70 text-sm shrink-0"
              onClick={closeFind}>✕</button>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              ref={replaceInputRef}
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              placeholder={t.find.replacePlaceholder}
              className="flex-1 rounded border border-input bg-background px-2 py-1 text-sm outline-none focus:ring-1 focus:ring-ring"
            />
            <button type="button"
              className="h-7 rounded border border-input bg-background px-2 text-xs hover:bg-accent/70 shrink-0"
              onClick={() => { const v = viewRef.current; if (v) replaceCurrent(v, replaceText); }}>{t.find.replace}</button>
            <button type="button"
              className="h-7 rounded border border-input bg-background px-2 text-xs hover:bg-accent/70 shrink-0"
              onClick={() => { const v = viewRef.current; if (v) replaceAll(v, replaceText); }}>{t.find.replaceAll}</button>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground select-none">
              <input type="checkbox" checked={caseSensitive}
                onChange={(e) => setCaseSensitive(e.target.checked)} />
              {t.find.matchCase}
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground select-none">
              <input type="checkbox" checked={wholeWord}
                onChange={(e) => setWholeWord(e.target.checked)} />
              {t.find.wholeWord}
            </label>
          </div>
        </div>
      )}
      {slashMenu && (
        <div
          ref={slashMenuRef}
          className="fixed z-[1200] w-[300px] rounded-md border border-border bg-popover text-popover-foreground shadow-lg p-1"
          style={{ left: slashMenu.left, top: slashMenu.top }}
        >
          <input
            ref={slashSearchInputRef}
            value={slashMenu.query}
            onChange={(e) => setSlashMenu((prev) => prev ? ({ ...prev, query: e.target.value, selected: 0 }) : prev)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSlashMenu((prev) => {
                  if (!prev || !slashItems.length) return prev;
                  return { ...prev, selected: (prev.selected + 1) % slashItems.length };
                });
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSlashMenu((prev) => {
                  if (!prev || !slashItems.length) return prev;
                  return { ...prev, selected: (prev.selected - 1 + slashItems.length) % slashItems.length };
                });
              } else if (e.key === "Enter") {
                e.preventDefault();
                const picked = slashItems[Math.max(0, Math.min(slashMenu.selected, slashItems.length - 1))];
                if (picked) runSlashCommand(picked.id);
              } else if (e.key === "Backspace" && slashMenu.query.length === 0) {
                // Backspacing over the "/" cancels the command menu and removes it from the doc.
                e.preventDefault();
                const v = viewRef.current;
                if (v) {
                  v.dispatch(v.state.tr.delete(slashMenu.from, slashMenu.from + 1));
                  v.focus();
                }
                closeSlashMenu();
              } else if (e.key === "Escape") {
                e.preventDefault();
                closeSlashMenu();
                viewRef.current?.focus();
              }
            }}
            placeholder={t.slash.placeholder}
            role="combobox"
            aria-expanded="true"
            aria-controls="slash-menu-list"
            aria-activedescendant={slashItems.length ? `slash-item-${slashMenu.selected}` : undefined}
            className="mb-1 w-full rounded border border-input bg-background px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
          />
          {slashItems.length === 0 ? (
            <div className="px-2 py-2 text-xs text-muted-foreground">{t.slash.noResults}</div>
          ) : (
            <div ref={slashListRef} id="slash-menu-list" role="listbox" className="max-h-[132px] overflow-y-auto">
              {slashItems.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  id={`slash-item-${idx}`}
                  role="option"
                  aria-selected={idx === slashMenu.selected}
                  data-slash-index={idx}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runSlashCommand(item.id)}
                  className={`w-full text-start rounded px-2 py-1.5 ${
                    idx === slashMenu.selected ? "bg-accent text-accent-foreground" : "hover:bg-accent/60"
                  }`}
                >
                  <div className="text-sm font-medium">{uiText(t, item.title)}</div>
                  <div className="text-xs text-muted-foreground">{uiText(t, item.hint)}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {!focusMode && (
      <div className="border-t border-border bg-card/95 px-2 py-1 text-[11px] leading-none relative">
        {/* Brand watermark, centered — only on small screens where the header brand is hidden;
            Word's zoom fills the bar's middle, so with it there is none */}
        {!embed && !zoomSlider && <div className="font-brand pointer-events-none absolute inset-x-0 top-1/2 z-0 -translate-y-1/2 hidden max-[799px]:flex items-center justify-center select-none leading-none opacity-60">
          <span className="text-sm font-bold tracking-tight text-muted-foreground">EDTR</span>
          <span className="text-xs font-semibold tracking-wider text-muted-foreground">DOCS</span>
        </div>}
        {/* Beside Word's zoom the bar keeps one line; a save failure takes the room of the
            paragraph type, section and character count, so it is never clipped */}
        <div className="relative z-10 flex items-center justify-between gap-2 whitespace-nowrap">
          <div className="flex min-w-0 items-center gap-2 overflow-hidden text-muted-foreground">
            <span className={cn("max-[520px]:hidden", zoomSlider && "max-[959px]:hidden", zoomSlider && saveFailed && "hidden")}><span className="font-medium text-foreground">{docInfo.selectedType}</span></span>
            <button type="button" onClick={showSectionLayout} className={cn("max-[520px]:hidden hover:text-foreground", zoomSlider && "max-[959px]:hidden", zoomSlider && saveFailed && "hidden")} title={sectionLabels(locale).title}>{sectionLabels(locale).sectionName(viewRef.current ? activeSection(viewRef.current.state) + 1 : 1)}</button>
            <span>{t.status.words}: <span className="font-medium text-foreground">{docInfo.words}</span></span>
            <span className={cn("max-[520px]:hidden", zoomSlider && "max-[959px]:hidden", zoomSlider && saveFailed && "hidden")}>{t.status.chars}: <span className="font-medium text-foreground">{docInfo.characters}</span></span>
            {showSaveStatus && saveStatus !== "idle" && (
              <>
                {/* Beside Word's zoom the long form needs a wide window */}
                <span
                  className={cn(
                    zoomSlider ? "max-[1279px]:hidden" : "max-[520px]:hidden",
                    saveStatus === "error" ? "font-medium text-destructive" : "text-muted-foreground"
                  )}
                >
                  {saveStatus === "saving" && t.status.saving}
                  {saveStatus === "saved" && t.status.saved}
                  {saveStatus === "error" && (isAuthed ? t.status.notSavedConnection : t.status.notSavedStorage)}
                </span>
                {/* Compact form for narrow screens — save failures must stay visible on phones. */}
                <span
                  className={cn(
                    zoomSlider ? "hidden max-[1279px]:inline" : "hidden max-[520px]:inline",
                    saveStatus === "error" ? "font-medium text-destructive" : "text-muted-foreground"
                  )}
                >
                  {saveStatus === "saving" && t.status.saving}
                  {saveStatus === "saved" && t.status.saved}
                  {saveStatus === "error" && t.status.notSavedShort}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            {zoomSlider ? (
              <ZoomControl zoom={zoomPercent} onZoom={applyZoom} onFit={fitPageWidth} onDone={() => viewRef.current?.focus()}
                labels={{ zoom: t.status.zoom, zoomOut: t.status.zoomOut, zoomIn: t.status.zoomIn, fit: t.status.fit, fitWidth: t.status.fitWidth }}
                readout={zoomList} />
            ) : (
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">{t.status.zoom}</span>
                {zoomList}
              </div>
            )}
            <div className="flex items-center gap-1.5 max-[799px]:hidden">
              {/* Word's zoom takes the room the labels had on a narrower window; the controls keep their names */}
              <span className={cn("text-muted-foreground", zoomSlider && "max-[1099px]:hidden")}>{t.status.pageMargin}</span>
              <Select value={presetMargin || "custom"} onValueChange={v=>{if(v==="configure")showMargins();else changeMarginPreset(v);}}>
                <SelectTrigger size="sm" aria-label={t.status.pageMargin} className="h-7! min-w-[145px] w-auto max-w-[220px] px-2 py-0 text-[11px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" side="top" align="end" collisionPadding={12} className="min-w-[270px] max-w-[calc(100vw-24px)]">
                  {!presetMargin && <SelectItem value="custom" disabled className="text-xs">{t.status.customMargin}</SelectItem>}
                  {MARGIN_PRESETS.map(p=><SelectItem key={p.id} value={p.id} className="text-xs"><span className="flex w-full items-center justify-between gap-4"><span>{t.margins[p.id]}</span><span className="text-muted-foreground">{(Math.round(p.margins.left*254/1440)/100).toFixed(2)} cm</span></span></SelectItem>)}
                  <SelectItem value="configure" className="text-xs">{t.margins.custom}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {!isDark && (
            <label className="flex items-center gap-1.5 max-[799px]:hidden">
              <span className={cn("text-muted-foreground", zoomSlider && "max-[1099px]:hidden")}>{t.status.background}</span>
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex h-7 items-center gap-1 rounded border border-input bg-background px-2 shadow-xs"
                    title={uiText(t, "Paper background color")}
                  >
                    <span
                      className="inline-block h-3 w-3 rounded border border-black/15"
                      style={{ backgroundColor: paperBgColor }}
                    />
                    <span dir="ltr" className="text-[10px] uppercase text-muted-foreground">{paperBgColor}</span>
                  </button>
                </PopoverTrigger>
                <PopoverContent side="top" align="end" className="w-auto p-2 space-y-2">
                  <Suspense
                    fallback={
                      <>
                        <div className="rounded bg-muted" style={{ width: 180, height: 130 }} />
                        <div className="h-7 w-full rounded border border-input bg-background" />
                      </>
                    }
                  >
                    <HexColorPicker
                      color={paperBgColor}
                      onChange={setPaperBgColor}
                      style={{ width: 180, height: 130 }}
                    />
                    <HexColorInput
                      color={paperBgColor}
                      onChange={setPaperBgColor}
                      prefixed
                      className="h-7 w-full rounded border border-input bg-background px-2 text-[11px] uppercase focus:outline-none"
                    />
                  </Suspense>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      className="h-7 rounded border border-input bg-background px-2 text-[11px] hover:bg-accent/70"
                      onClick={() => setPaperBgColor(DEFAULT_EDITOR_BG)}
                    >
                      {uiText(t, "Reset")}
                    </button>
                  </div>
                </PopoverContent>
              </Popover>
            </label>
            )}
            {!embed && <button
              type="button"
              onClick={toggleDark}
              title={uiText(t, isDark ? "Switch to light mode" : "Switch to dark mode")}
              aria-label={t.status.toggleDarkMode}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-input bg-background text-muted-foreground shadow-xs hover:bg-accent/70 hover:text-foreground transition-colors"
            >
              {isDark ? <Sun size={14} /> : <Moon size={14} />}
            </button>}
          </div>
        </div>
      </div>
      )}
      </div>
      {versionsOpen && (
        <div
          className={overlay + " inset-0 z-[1300] flex items-center justify-center bg-black/40 p-4"}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setVersionsOpen(false); }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.dialog.versionHistory}
            className={cn(
              "w-full rounded-lg border border-border bg-popover text-popover-foreground p-4 shadow-2xl",
              versionPreview ? "max-w-2xl" : "max-w-sm"
            )}
          >
            <div className="mb-1 flex items-center justify-between">
              <h3 className="text-sm font-semibold">{t.dialog.versionHistory}</h3>
              <button type="button" onClick={() => setVersionsOpen(false)} aria-label={t.dialog.close} className="rounded p-1 hover:bg-accent">
                <X size={14} />
              </button>
            </div>
            <p className="mb-3 text-xs text-muted-foreground">
              {isAuthed
                ? t.dialog.versionsMember
                : t.dialog.versionsGuest}
            </p>
            {versions === null ? (
              <p className="py-4 text-center text-sm text-muted-foreground">{t.dialog.loading}</p>
            ) : versions.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                {t.dialog.versionsEmpty}
              </p>
            ) : (
              <div className={cn("flex gap-3", !versionPreview && "flex-col")}>
                <div className={cn("max-h-72 space-y-1 overflow-y-auto", versionPreview && "w-44 shrink-0")}>
                  {versions.map((ver) => (
                    <div
                      key={ver.id}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5",
                        versionPreview?.id === ver.id ? "border-ring bg-accent/60" : "border-border"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => previewVersion(ver.id)}
                        className="min-w-0 flex-1 truncate text-start text-sm hover:underline"
                      >
                        {timeAgo(ver.t, LOCALE_TAGS[locale])}
                      </button>
                      <button
                        type="button"
                        onClick={() => restoreVersion(ver.id)}
                        className="shrink-0 rounded border border-input px-2 py-1 text-xs hover:bg-accent/70"
                      >
                        {t.dialog.restore}
                      </button>
                    </div>
                  ))}
                </div>
                {versionPreview && (
                  <div className="min-w-0 flex-1 overflow-hidden rounded-md border border-border bg-white text-black">
                    {versionPreview.html === null ? (
                      <p className="py-10 text-center text-sm text-muted-foreground">{t.dialog.loadingPreview}</p>
                    ) : (
                      <div
                        className="version-preview max-h-72 overflow-y-auto px-4 py-3"
                        dangerouslySetInnerHTML={{ __html: versionPreview.html }}
                      />
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      {shortcutsOpen && (
        <div
          className={overlay + " inset-0 z-[1300] flex items-center justify-center bg-black/40 p-4"}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setShortcutsOpen(false); }}
        >
          <div role="dialog" aria-modal="true" aria-label={t.dialog.shortcuts} className="w-full max-w-md rounded-lg border border-border bg-popover text-popover-foreground p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">{t.dialog.shortcuts}</h3>
              <button type="button" onClick={() => setShortcutsOpen(false)} aria-label={t.dialog.close} className="rounded p-1 hover:bg-accent">
                <X size={14} />
              </button>
            </div>
            <div className="max-h-[60vh] space-y-4 overflow-y-auto">
              {SHORTCUT_GROUPS.map((group) => (
                <div key={group.title}>
                  <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{uiText(t, group.title)}</p>
                  <div className="space-y-1">
                    {group.items.map(([keys, label]) => (
                      <div key={keys} className="flex items-center justify-between gap-4">
                        <span className="text-sm">{uiText(t, label)}</span>
                        <kbd className="shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                          {keys}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {aboutOpen && <Suspense fallback={null}><AboutDialog onClose={() => setAboutOpen(false)} brandCredit={host.ui.BrandCredit} /></Suspense>}
      {/* Mounted only while open so their lazy chunks stay out of the initial
          load; the null fallback covers the brief first-open fetch. */}
      {runningEditor && viewRef.current && <Suspense fallback={null}><HeaderFooterDialog doc={viewRef.current.state.doc} initialSection={runningEditor.section} onClose={closeRunningEditor} onApply={slots => {
        if (loadedIdRef.current !== runningEditor.id) { toast.error(tRef.current.toast.openFailed); return; }
        updateDocumentLayout(layout => ({ ...layout, running: { ...layout.running, ...slots } }));
      }} /></Suspense>}
      {documentLoadError && <div role="alert" className={overlay + " bottom-4 inset-x-4 z-50 rounded border bg-background p-3 text-sm text-destructive"}>{sectionLabels(locale).unsupportedModel}</div>}
      {tabsOpen && viewRef.current && <Suspense fallback={null}><TabsDialog view={viewRef.current} onClose={() => setTabsOpen(false)} /></Suspense>}
      {bibliographyDialog && viewRef.current && <Suspense fallback={null}><BibliographyDialog view={viewRef.current} fieldId={bibliographyDialog.fieldId} onClose={() => setBibliographyDialog(null)} /></Suspense>}
      {noteDialog && viewRef.current && <Suspense fallback={null}><NotesDialog view={viewRef.current} request={noteDialog} onClose={() => setNoteDialog(null)} /></Suspense>}
      {referenceDialog && viewRef.current && <Suspense fallback={null}><ReferencesDialog view={viewRef.current} mode={referenceDialog} onClose={() => setReferenceDialog(null)} /></Suspense>}
      {sectionLayoutOpen && viewRef.current && <Suspense fallback={null}><SectionLayoutDialog view={viewRef.current} onClose={() => setSectionLayoutOpen(false)} /></Suspense>}
      {marginsOpen && viewRef.current && <Suspense fallback={null}><PageMarginsDialog view={viewRef.current} onClose={()=>setMarginsOpen(false)}/></Suspense>}
      {textBoxDialogOpen && viewRef.current && <Suspense fallback={null}><TextBoxDialog view={viewRef.current} onClose={() => setTextBoxDialogOpen(false)} /></Suspense>}
      {imageLayoutOpen && viewRef.current && <Suspense fallback={null}><ImageLayoutDialog view={viewRef.current} onClose={()=>setImageLayoutOpen(false)}/></Suspense>}
      {paragraphOpen && viewRef.current && <Suspense fallback={null}><ParagraphDialog view={viewRef.current} onClose={()=>setParagraphOpen(false)}/></Suspense>}
      {stylesOpen && viewRef.current && <Suspense fallback={null}><StylesDialog view={viewRef.current} onClose={()=>setStylesOpen(false)}/></Suspense>}
      {tablePropertiesOpen && viewRef.current && <Suspense fallback={null}><TablePropertiesDialog view={viewRef.current} onClose={closeTableProperties} /></Suspense>}
      {authOpen && (
        <Suspense fallback={null}>
          <host.ui.SignInDialog open={authOpen} onClose={closeAuth} />
        </Suspense>
      )}
      {!embed && <WelcomeScreen
        open={welcomeOpen}
        onClose={closeHome}
        isAuthed={isAuthed}
        user={user}
        files={files.map((f) => ({ id: f.id, name: f.name, folder: f.folder }))}
        activeId={activeId}
        onNewDocument={createFile}
        onOpenFile={openFileDialog}
        onPickTemplate={createFromTemplate}
        onOpenDocument={switchFile}
        onCopyLink={copyDocLink}
        onDeleteDocument={deleteFile}
        onDownloadDocument={downloadFile}
        onDownloadDocuments={downloadFiles}
        onDeleteDocuments={deleteFiles}
        bulkBusy={bulkBusy}
        deletingIds={deletingIds}
        loading={initialLoading}
        docHref={docUrl}
        onSignIn={openAuth}
        onOpenProfile={openProfile}
        onLogout={logout}
        sessionLoading={sessionPending}
        brandCredit={host.ui.BrandCredit}
      />}
      {askDialogs}
      {!embed?.toast && <Toaster />}
    </div>
  );
}

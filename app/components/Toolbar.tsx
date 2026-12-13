"use client";

import { applyDocumentStyle, documentStyles, BUILTIN_STYLES } from "@/lib/document-styles";
import type { DocumentStyles } from "@/lib/paragraph-format";
import { selectionFont, type MarkState } from "@/lib/selection-font";
import { effectiveParagraph } from "@/lib/paragraph-format";
import { uiText } from "@/lib/i18n/ui";
import { resolvedAlignment } from "@/lib/text-direction";

import { createContext, Fragment, memo, useCallback, useContext, useState, useEffect, useLayoutEffect, useRef, lazy, Suspense } from "react";
import { EditorView } from "prosemirror-view";
import { EditorState, Transaction, TextSelection, NodeSelection } from "prosemirror-state";
import { toggleMark, setBlockType, wrapIn } from "prosemirror-commands";
import { wrapInList } from "prosemirror-schema-list";
import { paragraphAlignmentImage, paragraphHasImage, imageAlignment, setTextAlign as applyTextAlign, adjustIndent as applyIndent } from "@/lib/editor-commands";
import { undo, redo } from "prosemirror-history";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import ColorPicker from "./ColorPicker";
import { AccentImageSquare, AccentListBullets, AccentListNumbers, AccentSmiley, AccentTextIndent, AccentTextOutdent } from "./toolbar-accents";
import { ensureEditorFont } from "@/lib/editor-fonts";
import { DEFAULT_DOCUMENT_FONT, DEFAULT_DOCUMENT_FONT_CSS, primaryDocumentFont } from "@/lib/document-font";
import { useT, useLocale } from "./I18nProvider";
import { SYMBOLS } from "./MenuBar";
import { textBoxLabels } from "@/lib/text-box-i18n";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { EmojiClickData, EmojiStyle } from "emoji-picker-react";

// Emoji picker is a large chunk — load it only when the popover opens.
const EmojiPicker = lazy(() => import("emoji-picker-react"));
import {
  ArrowCounterClockwise, ArrowClockwise,
  TextB, TextItalic, TextUnderline, TextStrikethrough,
  TextAlignLeft, TextAlignCenter, TextAlignRight, TextAlignJustify,
  ListBullets, ListNumbers, TextOutdent, TextIndent,
  Link, Quotes, Table, TextT, Highlighter, Smiley, ImageSquare, Minus, Code, Textbox, SquareSplitVertical, BookOpenText, Sigma, CalendarBlank, GlobeSimple, PageBreak,
} from "./icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue,
} from "@/components/ui/select";

/* ── Constants ─────────────────────────────────────────────────────────── */
const GRID_ROWS = 8;
const GRID_COLS = 10;

const FONTS = [
  { label: DEFAULT_DOCUMENT_FONT, value: DEFAULT_DOCUMENT_FONT_CSS },
  { label: "Arial",             value: "Arial, sans-serif" },
  { label: "Times New Roman",   value: "'Times New Roman', serif" },
  { label: "Courier New",       value: "'Courier New', monospace" },
  { label: "Georgia",           value: "Georgia, serif" },
  { label: "Verdana",           value: "Verdana, sans-serif" },
  { label: "Tahoma",            value: "Tahoma, sans-serif" },
  { label: "Trebuchet MS",      value: "'Trebuchet MS', sans-serif" },
  { label: "Inter",             value: "'Inter', sans-serif" },
  { label: "Roboto",            value: "'Roboto', sans-serif" },
  { label: "Open Sans",         value: "'Open Sans', sans-serif" },
  { label: "Lato",              value: "'Lato', sans-serif" },
  { label: "Montserrat",        value: "'Montserrat', sans-serif" },
  { label: "Raleway",           value: "'Raleway', sans-serif" },
  { label: "Nunito",            value: "'Nunito', sans-serif" },
  { label: "Poppins",           value: "'Poppins', sans-serif" },
  { label: "Josefin Sans",      value: "'Josefin Sans', sans-serif" },
  { label: "Oswald",            value: "'Oswald', sans-serif" },
  { label: "Playfair Display",  value: "'Playfair Display', serif" },
  { label: "Merriweather",      value: "'Merriweather', serif" },
  { label: "PT Serif",          value: "'PT Serif', serif" },
  { label: "Libre Baskerville", value: "'Libre Baskerville', serif" },
  { label: "Crimson Text",      value: "'Crimson Text', serif" },
  { label: "Source Code Pro",   value: "'Source Code Pro', monospace" },
  { label: "Dancing Script",    value: "'Dancing Script', cursive" },
  { label: "Pacifico",          value: "'Pacifico', cursive" },
  { label: "Lobster",           value: "'Lobster', cursive" },
  { label: "Caveat",            value: "'Caveat', cursive" },
];

const FONT_SIZES = ["8","9","10","11","12","14","16","18","20","24","28","36","48","72"];

const FONT_GROUPS = [
  { label: "Classic",    fonts: FONTS.slice(0, 8) },
  { label: "Sans-serif", fonts: FONTS.slice(8, 18) },
  { label: "Serif",      fonts: FONTS.slice(18, 23) },
  { label: "Monospace",  fonts: FONTS.slice(23, 24) },
  { label: "Decorative", fonts: FONTS.slice(24) },
];


const SZ = 22, SZ_COMPACT = 16, SZ_GROUPED = 18;
const SZ_MD = 18, SZ_MD_COMPACT = 13, SZ_MD_GROUPED = 15;   // colour-picker glyphs
const SZ_SM = 16, SZ_SM_COMPACT = 12, SZ_SM_GROUPED = 14;   // table picker

/* ── Button ─────────────────────────────────────────────────────────────── */
// Sized from --tb-ctl, which the toolbar root sets — that is the whole of the
// compact switch, so the memoized groups never need to know about it.
const BTN = cn(
  "inline-flex items-center justify-center size-(--tb-ctl) rounded cursor-pointer shrink-0",
  "transition-[width,height,color,background-color] duration-300 ease-in-out motion-reduce:transition-none",
  "hover:bg-accent hover:text-accent-foreground",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
);

function TBtn({ onClick, active, disabled, tip, children }: {
  onClick: () => void; active?: MarkState; disabled?: boolean; tip: string; children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* mousedown only prevents focus theft from the editor; the action runs
            on click so keyboard activation (Enter/Space) works too. */}
        <button
          type="button"
          aria-label={tip}
          aria-pressed={active}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onClick}
          className={cn(BTN, "disabled:opacity-40 disabled:cursor-default", active === true && "bg-accent text-accent-foreground", active === "mixed" && "border border-dashed border-muted-foreground")}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="text-xs">{tip}</TooltipContent>
    </Tooltip>
  );
}

/* ── One row (features.compactToolbar) ─────────────────────────────────────
   Read by Group and Sep only: the groups lay their rows side by side instead of
   stacking them, without labels. Off, every element below renders exactly as
   before. */
const SingleRow = createContext(false);
const Grouped = createContext(false);
/** Sheets-style colour accents for the single-row preview. */
const Accents = createContext(false);

/* ── Row: a horizontal line of buttons inside a group ───────────────────── */
function Row({ children, between, className }: { children: React.ReactNode; between?: boolean; className?: string }) {
  // One row: no box either, the row's items are the bar's
  if (useContext(SingleRow)) return <div data-edtr-contents className="contents">{children}</div>;
  return <div className={cn("flex items-center gap-0.5", between && "justify-between", className)}>{children}</div>;
}

/* ── Group: stacks rows vertically, label pinned to bottom ──────────────── */
function Group({ label, children }: { label: string; children: React.ReactNode }) {
  const grouped = useContext(Grouped);
  // One row: the group's rows side by side; its name goes to assistive tech
  // (every control keeps its own tooltip).
  // A group too wide for the bar on its own lets its rows wrap too.
  // A group lends its items to the row (display: contents): they wrap one by one, each line full
  if (useContext(SingleRow)) return <div role="group" aria-label={label} data-edtr-group data-edtr-contents className="contents">{children}</div>;
  return (
    <div className="flex flex-col justify-between shrink-0 self-stretch">
      <div className="flex flex-col gap-0.5">{children}</div>
      <span className={cn(
        "text-center text-muted-foreground select-none",
        grouped ? "text-[11px] leading-3.5 font-medium whitespace-nowrap" : "text-[9px] leading-none tracking-wide pt-(--tb-label-pt,0.25rem) transition-[padding] duration-300 ease-in-out motion-reduce:transition-none"
      )}>
        {label}
      </span>
    </div>
  );
}

/* ── Vertical separator between groups ──────────────────────────────────── */
function Sep() {
  const grouped = useContext(Grouped);
  if (useContext(SingleRow)) return <div aria-hidden="true" data-edtr-sep className="mx-1 h-5 w-px bg-border shrink-0" />;
  return <div className={cn("self-stretch w-px bg-border shrink-0", grouped ? "mx-2 my-1.5" : "mx-1.5")} />;
}

/* ── TablePicker ─────────────────────────────────────────────────────────── */
// Memoized: `onPick` and `t` are stable, so the 80-cell grid is not re-rendered
// on every editor transaction.
const TablePicker = memo(function TablePicker({ onPick, t, sz }: { onPick: (rows: number, cols: number) => void; t: ReturnType<typeof useT>; sz: number }) {
  const [hovered, setHovered] = useState({ r: 0, c: 0 });
  const [open, setOpen] = useState(false);
  const pick = (r: number, c: number) => { setOpen(false); onPick(r, c); };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button type="button" aria-label={t.toolbar.insertTable} onMouseDown={(e) => e.preventDefault()} className={cn(BTN, open && "bg-accent text-accent-foreground")}>
              <Table size={sz} />
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="text-xs">{t.toolbar.insertTable}</TooltipContent>
      </Tooltip>
      <PopoverContent side="bottom" align="start" className="w-auto p-2 space-y-1.5"
        onOpenAutoFocus={(e) => e.preventDefault()} onCloseAutoFocus={(e) => e.preventDefault()}>
        <div className="grid gap-0.5" style={{ gridTemplateColumns: `repeat(${GRID_COLS}, 1.25rem)` }}
          onMouseLeave={() => setHovered({ r: 0, c: 0 })}>
          {Array.from({ length: GRID_ROWS }, (_, ri) =>
            Array.from({ length: GRID_COLS }, (_, ci) => {
              const active = ri < hovered.r && ci < hovered.c;
              return (
                <button key={`${ri}-${ci}`} type="button"
                  aria-label={t.tableMenu.insertSized(ri + 1, ci + 1)}
                  className={cn("w-5 h-5 border rounded-sm cursor-pointer transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active ? "bg-blue-500 border-blue-600" : "bg-background border-border hover:border-blue-400")}
                  onMouseEnter={() => setHovered({ r: ri + 1, c: ci + 1 })}
                  onFocus={() => setHovered({ r: ri + 1, c: ci + 1 })}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(ri + 1, ci + 1)}
                />
              );
            })
          )}
        </div>
        <p className="text-xs text-center text-muted-foreground">
          {hovered.r > 0 && hovered.c > 0 ? t.tableMenu.rowsByCols(hovered.r, hovered.c) : t.tableMenu.selectSize}
        </p>
      </PopoverContent>
    </Popover>
  );
});

/* ── HistoryGroup ────────────────────────────────────────────────────────── */
// No active-state to mirror — memoized so per-tick renders skip it entirely.
const HistoryGroup = memo(function HistoryGroup({ onUndo, onRedo, t, sz }: {
  onUndo: () => void; onRedo: () => void; t: ReturnType<typeof useT>; sz: number;
}) {
  return (
    <Group label={t.toolbar.groupHistory}>
      <Row>
        <TBtn onClick={onUndo} tip={`${t.edit.undo} (Ctrl+Z)`}><ArrowCounterClockwise size={sz} /></TBtn>
        <TBtn onClick={onRedo} tip={`${t.edit.redo} (Ctrl+Y)`}><ArrowClockwise size={sz} /></TBtn>
      </Row>
    </Group>
  );
});

/* ── InsertGroup ─────────────────────────────────────────────────────────── */
// Static buttons + the emoji popover (lazy chunk) + table grid — none of it
// depends on the selection, so it is memoized out of the per-tick render.
const InsertGroup = memo(function InsertGroup({
  onLinkAdd, onImageAdd, onInsertDivider, onPageBreakAdd, onInsertEmoji, onInsertTable, t, sz, nativeEmoji, more,
}: {
  onLinkAdd: () => void;
  onImageAdd: () => void;
  onInsertDivider: () => void;
  onPageBreakAdd: () => void;
  onInsertEmoji: (emojiData: EmojiClickData) => void;
  onInsertTable: (rows: number, cols: number) => void;
  t: ReturnType<typeof useT>;
  sz: number;
  nativeEmoji?: boolean;
  /** The grouped bar: Insert's other commands (text box, header and footer, contents, symbol,
   *  date) after each row's icons. */
  more?: [React.ReactNode, React.ReactNode];
}) {
  // Sheets-style colour accents on the commands Word colours (toolbar-accents.tsx)
  const accent = useContext(Accents);
  const grouped = useContext(Grouped);
  return (
    <Group label={t.toolbar.groupInsert}>
      {/* Row 1: link image divider pagebreak */}
      <Row>
        <TBtn onClick={onLinkAdd}       tip={t.toolbar.insertLink}>       <Link size={sz} /></TBtn>
        <TBtn onClick={onImageAdd}      tip={t.toolbar.insertImage}>      {accent ? <AccentImageSquare size={sz} /> : <ImageSquare size={sz} />}</TBtn>
        <TBtn onClick={onInsertDivider} tip={t.toolbar.insertDivider}>    <Minus size={sz} /></TBtn>
        <TBtn onClick={onPageBreakAdd}  tip={t.toolbar.insertPageBreak}>
          {grouped ? <PageBreak size={sz} aria-hidden="true" /> : <span className="text-[9px] font-bold leading-none tracking-tight">PB</span>}
        </TBtn>
        {more?.[0]}
      </Row>
      {/* Row 2: emoji + table */}
      <Row>
        <Popover>
          <Tooltip>
            <TooltipTrigger asChild>
              <PopoverTrigger asChild>
                <button type="button" aria-label={t.toolbar.insertEmoji} onMouseDown={(e) => e.preventDefault()} className={BTN}>
                  {accent ? <AccentSmiley size={sz} /> : <Smiley size={sz} />}
                </button>
              </PopoverTrigger>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-xs">{t.toolbar.insertEmoji}</TooltipContent>
          </Tooltip>
          <PopoverContent side="bottom" align="start" className="w-auto p-0">
            <Suspense fallback={<div className="flex h-[300px] w-[300px] items-center justify-center text-sm text-muted-foreground">{t.dialog.loading}</div>}>
              <EmojiPicker onEmojiClick={onInsertEmoji} autoFocusSearch={false} skinTonesDisabled lazyLoadEmojis {...nativeEmoji && { emojiStyle: "native" as EmojiStyle }} />
            </Suspense>
          </PopoverContent>
        </Popover>
        <TablePicker t={t} onPick={onInsertTable} sz={grouped ? SZ_SM_GROUPED : sz === SZ_COMPACT ? SZ_SM_COMPACT : SZ_SM} />
        {more?.[1]}
      </Row>
    </Group>
  );
});

/* ── Props ───────────────────────────────────────────────────────────────── */
interface ToolbarProps {
  viewRef: React.MutableRefObject<EditorView | null>;
  schema: any;
  onInsertTable: (rows: number, cols: number) => void;
  onPageBreakAdd: () => void;
  onLinkAdd: () => void;
  onImageAdd: () => void;
  tick: number;
  /** Scrolled down: shrink the bar slightly to give the page more room. */
  compact?: boolean;
  /** One row of small controls, full width, no group labels (features.compactToolbar). It is
   *  already as small as `compact` makes the bar, so scrolling changes nothing. */
  singleRow?: boolean;
  /** Two rows of small controls in named groups (Home's and Insert's commands), full width,
   *  left-aligned (features.compactToolbar): between the one row and the large bar. */
  grouped?: boolean;
  /** With `grouped`: Insert's commands beyond the icons, from the menus' handlers. */
  insertMore?: {
    onImageUrlAdd?: () => void; onInsertTextBox: () => void; onHeaderFooter: () => void;
    onInsertTOC: () => void; onInsertSymbol: (symbol: string) => void; onInsertDate: () => void;
  };
  /** The emoji picker draws the system's emoji instead of loading images from a CDN. */
  nativeEmoji?: boolean;
}

/* ── Main ────────────────────────────────────────────────────────────────── */
// Memoized: still re-renders whenever `tick` changes (active marks/block state
// must track every transaction), but unrelated Editor state (dialogs, toasts,
// save status, word count) no longer reaches it.
function Toolbar({
  viewRef, schema, onInsertTable, onPageBreakAdd, onLinkAdd, onImageAdd, tick, compact: scrolled, nativeEmoji, singleRow, grouped, insertMore,
}: ToolbarProps) {
  const compact = scrolled || singleRow || grouped;
  const accents = !!singleRow;
  const { locale } = useLocale();
  const t = useT();
  const blockLabel = (value: string) =>
    value === "paragraph" ? t.toolbar.normal
      : value === "code_block" ? t.toolbar.code
      : t.toolbar.heading(Number(value[1]));
  const cmd = (command: (state: EditorState, dispatch?: (tr: Transaction) => void) => boolean) => {
    const v = viewRef.current; if (!v) return;
    command(v.state, v.dispatch); v.focus();
  };

  const applyMark = (markName: string, attrs: Record<string, string>, focusEditor = true) => {
    const v = viewRef.current;
    if (!v?.editable) return;
    const type = v.state.schema.marks[markName];
    if (!type) return;
    const { selection, tr } = v.state;
    const mark = type.create(attrs);
    if (selection.empty) {
      if (!(selection instanceof TextSelection) || !selection.$from.parent.type.allowsMarkType(type)) return;
      tr.addStoredMark(mark);
    } else {
      for (const { $from, $to } of selection.ranges) tr.addMark($from.pos, $to.pos, mark);
    }
    v.dispatch(tr);
    if (focusEditor) v.focus();
  };

  const returnToEditor = (event: Event) => {
    event.preventDefault();
    viewRef.current?.focus();
  };

  // Mirror the cursor's formatting in the selects/buttons. Recomputed per editor
  // transaction (tick) in an effect — refs must not be read during render.
  // No fontFamily mark means the editor's base font (Calibri) — show it in the
  // select instead of an empty placeholder.
  const DEFAULT_FONT = FONTS[0].value;
  const [styles,setStyles] = useState<DocumentStyles>(BUILTIN_STYLES);
  const [selectedStyle,setSelectedStyle] = useState("");
  const [selFmt, setSelFmt] = useState({ fontFamily: DEFAULT_FONT, fontSize: "12", textColor: "#000000", bgColor: "transparent", strong: false as MarkState, em: false as MarkState, underline: false as MarkState, strikethrough: false as MarkState, block: "paragraph", align: "left", image: false });
  useEffect(() => {
    const v = viewRef.current; if (!v) return;
    const selection = v.state.selection;
    const selectedImage = selection instanceof NodeSelection && selection.node.type === schema.nodes.image ? selection.node : null;
    const parent = selection.$from.parent;
    const alignmentImage = selectedImage || paragraphAlignmentImage(parent);
    setStyles(documentStyles(v.state.doc.attrs.layout));
    setSelectedStyle(parent.attrs.styleId || "");
    setSelFmt({
      ...selectionFont(v.state),
      block: parent.type === schema.nodes.heading ? `h${parent.attrs.level}`
        : parent.type === schema.nodes.code_block ? "code_block"
        : "paragraph",
      align: alignmentImage?.attrs.position === "page" ? imageAlignment(alignmentImage.attrs)
        : alignmentImage && imageAlignment(alignmentImage.attrs) || resolvedAlignment(effectiveParagraph(parent).alignment, parent.textContent),
      image: !!selectedImage || paragraphHasImage(parent),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);
  const { fontFamily: currentFontFamily, fontSize: currentFontSize, block: currentBlock, align: currentAlign } = selFmt;

  const currentFontName = primaryDocumentFont(currentFontFamily);
  const knownFont = FONTS.find(f => f.label.toLowerCase() === currentFontName.toLowerCase());

  const setTextAlign = (align: string) => applyTextAlign(viewRef.current, schema, align);
  const adjustIndent = (direction: 1 | -1) => applyIndent(viewRef.current, schema, direction);

  // Stable identities so the memoized HistoryGroup / InsertGroup never
  // re-render on a tick (viewRef and schema never change).
  const onUndo = useCallback(() => {
    const v = viewRef.current; if (!v) return;
    undo(v.state, v.dispatch); v.focus();
  }, [viewRef]);

  const onRedo = useCallback(() => {
    const v = viewRef.current; if (!v) return;
    redo(v.state, v.dispatch); v.focus();
  }, [viewRef]);

  const insertEmoji = useCallback((emojiData: EmojiClickData) => {
    const v = viewRef.current; if (!v) return;
    v.dispatch(v.state.tr.insertText(emojiData.emoji)); v.focus();
  }, [viewRef]);

  const insertDivider = useCallback(() => {
    const v = viewRef.current; if (!v) return;
    const hrType = schema.nodes.horizontal_rule;
    const paragraphType = schema.nodes.paragraph;
    if (!hrType || !paragraphType) return;
    let tr = v.state.tr.replaceSelectionWith(hrType.create());
    const pos = tr.selection.from;
    tr = tr.insert(pos, paragraphType.create());
    tr = tr.setSelection(TextSelection.create(tr.doc, pos + 1));
    v.dispatch(tr.scrollIntoView()); v.focus();
  }, [viewRef, schema]);

  const groupedLayout = grouped && !singleRow;
  const sz = groupedLayout ? SZ_GROUPED : compact ? SZ_COMPACT : SZ;
  const colorSize = groupedLayout ? SZ_MD_GROUPED : compact ? SZ_MD_COMPACT : SZ_MD;

  /* select shared class */
  // Important: shadcn's SelectTrigger carries data-[size=default]:h-9, which
  // outranks a plain height utility — without this the selects would stay 36px
  // and set the row height no matter how far the buttons shrank.
  const SEL = cn(
    "h-(--tb-ctl)! text-xs border shrink-0 cursor-pointer",
    groupedLayout
      ? "gap-1 rounded-md border-border bg-muted/40 px-2 py-0 text-start shadow-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-[state=open]:bg-accent dark:bg-muted/40 dark:hover:bg-accent dark:data-[state=open]:bg-accent"
      : "border-input rounded px-1.5 bg-background hover:bg-accent focus:outline-none focus:ring-1 focus:ring-ring transition-[height] duration-300 ease-in-out motion-reduce:transition-none"
  );

  // Wrapped, a separator left at the end or start of a row is hidden (visibility, not display:
  // its width stays, so hiding it cannot change where the rows break).
  const rowRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    // A separator shows only between two groups on the same line. One left alone on a line
    // takes no line: it is taken out of the flow. The groups have no box of their own
    // (display: contents): the neighbours are the last item before and the first after.
    const edge = (el: Element | null, last: boolean): HTMLElement | null => {
      while (el instanceof HTMLElement && el.hasAttribute("data-edtr-contents")) el = last ? el.lastElementChild : el.firstElementChild;
      return el as HTMLElement | null;
    };
    const mark = () => {
      const seps = [...row.querySelectorAll<HTMLElement>("[data-edtr-sep]")];
      for (const sep of seps) sep.style.display = "";
      const states = seps.map((sep) => {
        const before = edge(sep.previousElementSibling, true), after = edge(sep.nextElementSibling, false);
        const inline = !!before && !!after && before.offsetTop + before.offsetHeight > after.offsetTop && sep.offsetTop >= before.offsetTop && sep.offsetTop < before.offsetTop + before.offsetHeight;
        const alone = !!before && sep.offsetTop >= before.offsetTop + before.offsetHeight && (!after || after.offsetTop >= sep.offsetTop + sep.offsetHeight);
        return { inline, alone };
      });
      seps.forEach((sep, i) => {
        sep.style.visibility = states[i].inline ? "" : "hidden";
        sep.style.display = states[i].alone ? "none" : "";
      });
    };
    mark();
    const observer = new ResizeObserver(mark);
    observer.observe(row);
    // a tab's groups can arrive after the switch (its panel loads lazily)
    const children = new MutationObserver(mark);
    children.observe(row, { childList: true });
    return () => { observer.disconnect(); children.disconnect(); };
  }, [singleRow]);

  const home = (
    <>

      {/* ── History ── */}
      <HistoryGroup onUndo={onUndo} onRedo={onRedo} t={t} sz={sz} />

      <Sep />

      {/* ── Font ── */}
      <Group label={t.toolbar.groupFont}>
        {/* Row 1: font family + size + highlight */}
        <Row between className={groupedLayout ? "gap-1" : undefined}>
          <Select
            value={knownFont?.value ?? currentFontFamily}
            onValueChange={(val) => { ensureEditorFont(val); applyMark("fontFamily", { family: val }); }}
          >
            <SelectTrigger
              className={cn(SEL, "justify-between", groupedLayout ? "w-36" : "w-[120px]")}
              aria-label={t.toolbar.fontFamily}
              title={t.toolbar.fontFamily}
            >
              <SelectValue placeholder="—" />
            </SelectTrigger>
            <SelectContent onCloseAutoFocus={returnToEditor}>
              {!knownFont && currentFontFamily && (
                <SelectItem value={currentFontFamily} className="text-xs">
                  <span style={{ fontFamily: currentFontFamily }}>{currentFontName}</span>
                </SelectItem>
              )}
              {FONT_GROUPS.map((g) => (
                <SelectGroup key={g.label}>
                  <SelectLabel>{uiText(t, g.label)}</SelectLabel>
                  {g.fonts.map((f) => (
                    <SelectItem key={f.value} value={f.value} className="text-xs">
                      <span style={{ fontFamily: f.value }}>{f.label}</span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={currentFontSize}
            onValueChange={(val) => applyMark("fontSize", { size: val + "pt" })}
          >
            <SelectTrigger
              className={cn(SEL, "justify-between", groupedLayout ? "w-13 tabular-nums" : "w-[58px]")}
              aria-label={t.toolbar.fontSize}
              title={t.toolbar.fontSize}
            >
              <SelectValue placeholder="—" />
            </SelectTrigger>
            <SelectContent onCloseAutoFocus={returnToEditor}>
              {currentFontSize && !FONT_SIZES.includes(currentFontSize) && (
                <SelectItem value={currentFontSize} className="text-xs">{currentFontSize}</SelectItem>
              )}
              {FONT_SIZES.map((s) => (
                <SelectItem key={s} value={s} className="text-xs">{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <ColorPicker color={selFmt.bgColor} fallback="#ffff00" onCommit={() => viewRef.current?.focus()} onChange={color => applyMark("bgColor", { color }, false)} tip={t.toolbar.highlightColor} icon={<Highlighter size={colorSize} />} />
        </Row>
        {/* Row 2: B I U S + text color */}
        <Row between={!groupedLayout} className={groupedLayout ? "[&>:last-child]:ms-auto" : undefined}>
          <TBtn onClick={() => cmd(toggleMark(schema.marks.strong))}        active={selFmt.strong}        tip={`${t.format.bold} (Ctrl+B)`}>      <TextB size={sz} weight="bold" /></TBtn>
          <TBtn onClick={() => cmd(toggleMark(schema.marks.em))}            active={selFmt.em}            tip={`${t.format.italic} (Ctrl+I)`}>    <TextItalic size={sz} /></TBtn>
          <TBtn onClick={() => cmd(toggleMark(schema.marks.underline))}     active={selFmt.underline}     tip={`${t.format.underline} (Ctrl+U)`}> <TextUnderline size={sz} /></TBtn>
          <TBtn onClick={() => cmd(toggleMark(schema.marks.strikethrough))} active={selFmt.strikethrough} tip={t.format.strikethrough}>       <TextStrikethrough size={sz} /></TBtn>
          <ColorPicker color={selFmt.textColor} fallback="#000000" onCommit={() => viewRef.current?.focus()} onChange={color => applyMark("textColor", { color }, false)} tip={t.toolbar.textColor}      icon={<TextT size={colorSize} />} />
        </Row>
      </Group>

      <Sep />

      {/* ── Paragraph ── */}
      <Group label={t.toolbar.groupParagraph}>
        {/* Row 1: block style + alignment */}
        <Row>
          <Select
            value={selectedStyle ? `style:${selectedStyle}` : currentBlock==="code_block"?"code_block":currentBlock.startsWith("h")?`style:Heading${currentBlock.slice(1)}`:"style:Normal"}
            onValueChange={(val) => {
              const { nodes } = schema;
              if (val.startsWith("style:")) { const v=viewRef.current;if(v){const id=val.slice(6);ensureEditorFont(styles[id]?.text.family || DEFAULT_DOCUMENT_FONT_CSS);v.dispatch(applyDocumentStyle(v.state,id));v.focus();} }
              else if (val === "paragraph") { const v=viewRef.current;if(v){v.dispatch(applyDocumentStyle(v.state,"Normal"));v.focus();} }
              else if (/^h\d$/.test(val)) { const v=viewRef.current;if(v){v.dispatch(applyDocumentStyle(v.state,`Heading${val[1]}`));v.focus();} }
              else if (val === "code_block") cmd(setBlockType(nodes.code_block));
            }}
          >
            <SelectTrigger
              className={cn(SEL, "justify-between", groupedLayout ? "w-26" : "w-[86px]")}
              aria-label={t.toolbar.blockStyle}
              title={t.toolbar.blockStyle}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent onCloseAutoFocus={returnToEditor}>
              {Object.entries(styles).map(([id,style])=><SelectItem key={id} value={`style:${id}`} className="text-xs">{style.name}</SelectItem>)}
              <SelectItem value="code_block" className="text-xs">{blockLabel("code_block")}</SelectItem>
            </SelectContent>
          </Select>
          <TBtn onClick={() => setTextAlign("left")}    active={currentAlign === "left"}    tip={t.format.alignLeft}>    <TextAlignLeft size={sz} /></TBtn>
          <TBtn onClick={() => setTextAlign("center")}  active={currentAlign === "center"}  tip={t.format.alignCenter}>  <TextAlignCenter size={sz} /></TBtn>
          <TBtn onClick={() => setTextAlign("right")}   active={currentAlign === "right"}   tip={t.format.alignRight}>   <TextAlignRight size={sz} /></TBtn>
          <TBtn disabled={selFmt.image} onClick={() => setTextAlign("justify")} active={currentAlign === "justify"} tip={t.format.alignJustify}>       <TextAlignJustify size={sz} /></TBtn>
        </Row>
        {/* Row 2: list + indent + code + quote */}
        <Row>
          <TBtn onClick={() => cmd(wrapInList(schema.nodes.bullet_list))}  tip={t.toolbar.bulletedList}>   {accents ? <AccentListBullets size={sz} /> : <ListBullets size={sz} />}</TBtn>
          <TBtn onClick={() => cmd(wrapInList(schema.nodes.ordered_list))} tip={t.toolbar.numberedList}>  {accents ? <AccentListNumbers size={sz} /> : <ListNumbers size={sz} />}</TBtn>
          <TBtn onClick={() => adjustIndent(-1)}                           tip={t.format.decreaseIndent}> {accents ? <AccentTextOutdent size={sz} /> : <TextOutdent size={sz} />}</TBtn>
          <TBtn onClick={() => adjustIndent(1)}                            tip={t.format.increaseIndent}> {accents ? <AccentTextIndent size={sz} /> : <TextIndent size={sz} />}</TBtn>
          <TBtn onClick={() => cmd(setBlockType(schema.nodes.code_block))} tip={t.toolbar.codeBlock}>     <Code size={sz} /></TBtn>
          <TBtn onClick={() => cmd(wrapIn(schema.nodes.blockquote))}       tip={t.toolbar.blockquote}>     <Quotes size={sz} /></TBtn>
        </Row>
      </Group>
    </>
  );
  // The grouped bar's other Insert commands, as icons with their menu names as tooltips
  const more: [React.ReactNode, React.ReactNode] | undefined = grouped && insertMore ? [
    <Fragment key="1">
      <TBtn onClick={insertMore.onInsertTextBox} tip={textBoxLabels(locale).insert}><Textbox size={sz} /></TBtn>
      <TBtn onClick={insertMore.onHeaderFooter} tip={`${t.running.title}…`}><SquareSplitVertical size={sz} /></TBtn>
      {insertMore.onImageUrlAdd && <TBtn onClick={insertMore.onImageUrlAdd} tip={t.insert.pictureUrl}><GlobeSimple size={sz} /></TBtn>}
    </Fragment>,
    <Fragment key="2">
      <TBtn onClick={insertMore.onInsertTOC} tip={`${t.insert.tableOfContents}…`}><BookOpenText size={sz} /></TBtn>
      <DropdownMenu modal={false}>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label={t.insert.symbol} className={BTN} onMouseDown={(e) => { if (e.button === 0) e.preventDefault(); }}>
                <Sigma size={sz} />
              </button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="text-xs">{t.insert.symbol}</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="start" onCloseAutoFocus={returnToEditor}>
          <div className="grid grid-cols-6 gap-0.5 p-1">
            {SYMBOLS.map((sym) => (
              <DropdownMenuItem key={sym} onSelect={() => insertMore.onInsertSymbol(sym)} className="h-7 w-7 justify-center p-0 text-sm">{sym}</DropdownMenuItem>
            ))}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
      <TBtn onClick={insertMore.onInsertDate} tip={t.insert.dateTime}><CalendarBlank size={sz} /></TBtn>
    </Fragment>,
  ] : undefined;
  const insertGroup = (
    <>
      {/* ── Insert ── */}
      <InsertGroup
        onLinkAdd={onLinkAdd}
        onImageAdd={onImageAdd}
        onInsertDivider={insertDivider}
        onPageBreakAdd={onPageBreakAdd}
        onInsertEmoji={insertEmoji}
        onInsertTable={onInsertTable}
        t={t}
        sz={sz}
        nativeEmoji={nativeEmoji}
        more={more}
      />
    </>
  );
  const groups = (
    <>
      {home}
      <Sep />

      {insertGroup}
    </>
  );

  if (singleRow) return (
    // Sheets' ribbon density: the commands in a card on the page's ground (from md)
    <div className="bg-background px-2 pt-1 pb-1.5 select-none md:bg-[var(--docs-shell-bg,var(--background))]">
      <SingleRow.Provider value>
      <Accents.Provider value>
        <div
          ref={rowRef}
          data-edtr-toolbar="row"
          className="flex min-h-10 flex-wrap items-center gap-x-0.5 gap-y-1 overflow-x-auto rounded-lg border border-border/80 bg-background px-1.5 py-1.5 shadow-xs dark:bg-card [&_button]:rounded-md [&_[data-slot=select-trigger]]:rounded-md"
          style={{ "--tb-ctl": "1.75rem" } as React.CSSProperties}
        >
          {groups}
        </div>
      </Accents.Provider>
      </SingleRow.Provider>
    </div>
  );

  if (grouped) return (
    <div className="bg-background px-2 py-0.5 select-none md:bg-[var(--docs-shell-bg,var(--background))]">
      <Grouped.Provider value>
        <div
          data-edtr-toolbar="grouped"
          className={cn(
            "flex items-stretch overflow-x-auto [scrollbar-width:none] rounded-lg border border-border bg-background px-2 py-0.5 shadow-xs dark:bg-card",
            "[&_button]:rounded-md [&_button:is([aria-pressed=true],[aria-expanded=true])]:bg-accent [&_button:is([aria-pressed=true],[aria-expanded=true])]:text-accent-foreground",
            "[&_button:is([aria-pressed=true],[aria-expanded=true])]:inset-ring [&_button:is([aria-pressed=true],[aria-expanded=true])]:inset-ring-ring/60"
          )}
          style={{ "--tb-ctl": "2rem" } as React.CSSProperties}
        >
          {groups}
        </div>
      </Grouped.Provider>
    </div>
  );

  return (
    <div className="border-b border-border bg-card select-none overflow-x-auto">
    {/* Scrolled down the bar thins out: shorter controls, smaller icons. Control
        boxes size off --tb-ctl (one variable beats threading a prop through
        every group); icon sizes are passed explicitly, because a CSS rule broad
        enough to reach them also reaches the select triggers' carets, which
        must keep their own size. */}
    <div
      // The bar's own vertical padding is fixed — only the controls inside it
      // change size, so the bar never shifts on its own.
      className="max-w-[850px] mx-auto px-3 pt-1.5 pb-1 flex items-stretch justify-center gap-0"
      style={{
        "--tb-ctl": compact ? "1.75rem" : "2.5rem",
        // The strip between the last button row and the group labels.
        "--tb-label-pt": compact ? "0.125rem" : "0.25rem",
      } as React.CSSProperties}
    >
      {groups}
    </div>
    </div>
  );
}

export default memo(Toolbar);

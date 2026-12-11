"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { columnContentGeometryAtPos, COLUMN_FLOW_READY_EVENT } from "@/lib/column-flow";
import { documentSections } from "@/lib/document-sections";
import { formatParagraphs } from "@/lib/document-styles";
import { PAGE_GEOMETRY_READY_EVENT, pageViewport } from "@/lib/page-image-position";
import { clampMargin, rulerPage, setPageMargins, type MarginSide, type RulerPage } from "@/lib/page-margins";
import { effectiveParagraph } from "@/lib/paragraph-format";
import { indentFromPosition, indentPosition, rulerTicks, TWIPS_PER_CM, type RulerIndents, type RulerIndent } from "@/lib/ruler-geometry";
import { applyTabChanges, readTabStops, type TabOperation } from "@/lib/tab-commands";
import { tabLabels } from "@/lib/tab-i18n";
import { tabContentGeometry } from "@/lib/tab-layout";
import type { TabStop } from "@/lib/tab-stops";
import { useLocale } from "./I18nProvider";

type Geometry = NonNullable<ReturnType<typeof tabContentGeometry>>;
type Axis = { start: number; length: number; before: number; after: number };
type Indents = RulerIndents;
type Indent = RulerIndent;
type Reading = {
  geometry: Geometry | null; indents: Indents | null; paper: Axis; left: number; width: number;
  scale: number; viewportHeight: number; sheets: { axis: Axis; index: number }[]; activeSheet: number;
};
type TabAlign = Exclude<TabStop["alignment"], "clear">;
type Marker = { type: "tab"; stop: TabStop; oldPosition: number | null }
  | { type: "indent"; key: Indent; original: number; indents: Indents }
  | { type: "margin"; side: MarginSide; original: number; page: RulerPage; startClient: number; perTwip: number };
type Drag = {
  state: EditorState; marker: Marker; pointerId: number; offset: number;
  value: number; remove: boolean; capture: HTMLElement;
};
const symbols: Record<TabAlign, string> = { left: "└", center: "┴", right: "┘", decimal: "⊥" };
const rulerLabels = {
  en: ["Vertical ruler", "Left indent", "Right indent", "First line indent", "cm", "Hide ruler"],
  tr: ["Dikey cetvel", "Sol girinti", "Sağ girinti", "İlk satır girintisi", "cm", "Cetveli gizle"],
  fr: ["Règle verticale", "Retrait à gauche", "Retrait à droite", "Retrait de première ligne", "cm", "Masquer la règle"],
  zh: ["垂直标尺", "左缩进", "右缩进", "首行缩进", "厘米", "隐藏标尺"],
  ar: ["المسطرة العمودية", "المسافة البادئة اليسرى", "المسافة البادئة اليمنى", "المسافة البادئة للسطر الأول", "سم", "إخفاء المسطرة"],
};
// The margin handles (Word's ruler, `margins`): left, right, top, bottom
const marginLabels = {
  en: ["Left margin", "Right margin", "Top margin", "Bottom margin"],
  tr: ["Sol kenar boşluğu", "Sağ kenar boşluğu", "Üst kenar boşluğu", "Alt kenar boşluğu"],
  fr: ["Marge gauche", "Marge droite", "Marge supérieure", "Marge inférieure"],
  zh: ["左边距", "右边距", "上边距", "下边距"],
  ar: ["الهامش الأيسر", "الهامش الأيمن", "الهامش العلوي", "الهامش السفلي"],
};

function paragraphPosition(state: EditorState): number | null {
  const { $head } = state.selection;
  for (let depth = $head.depth; depth > 0; depth--)
    if (["paragraph", "heading"].includes($head.node(depth).type.name)) return $head.before(depth);
  return null;
}

function caretGeometry(view: EditorView, paragraphPos: number): Geometry | null {
  return columnContentGeometryAtPos(view, view.state.selection.head) ?? tabContentGeometry(view, paragraphPos);
}

function rulerReading(view: EditorView, track: HTMLElement, shell: HTMLElement): Reading | null {
  const viewport = pageViewport(view);
  if (!viewport) return null;
  const { rect, scale, pages } = viewport;
  const trackRect = track.getBoundingClientRect(), shellRect = shell.getBoundingClientRect();
  const top = shellRect.top + shell.clientTop;
  const position = view.state.selection.head;
  const sections = pages.length ? [] : documentSections(view.state.doc);
  const fallback = sections.find(item => position >= item.from && position < item.to) ?? sections.at(-1);
  const physicalPages = pages.length ? pages : fallback ? [{ top: 0, geometry: fallback.geometry }] : [];
  let active = physicalPages[0], activeSheet = 0;
  if (!active) return null;
  const caretY = physicalPages.length > 1 ? (view.coordsAtPos(position).top - rect.top) / scale : 0;
  for (const [index, page] of physicalPages.entries()) {
    if (page.top > caretY + 1) break;
    active = page;
    activeSheet = index;
  }
  const sheetGeometry = active.geometry;
  const length = sheetGeometry.width * scale / 15;
  const paper = {
    start: rect.left + (rect.width - length) / 2 - trackRect.left,
    length, before: sheetGeometry.margins.left * scale / 15, after: sheetGeometry.margins.right * scale / 15,
  };
  const sheets: Reading["sheets"] = [];
  for (const [index, page] of physicalPages.entries()) {
    const { height, margins } = page.geometry;
    const axis = {
      start: rect.top + page.top * scale - top,
      length: height * scale / 15, before: margins.top * scale / 15, after: margins.bottom * scale / 15,
    };
    if (axis.start > shell.clientHeight) break;
    if (axis.start + axis.length >= 0) sheets.push({ axis, index });
  }
  const pos = paragraphPosition(view.state);
  const geometry = pos === null ? null : caretGeometry(view, pos);
  const paragraph = pos === null ? null : view.state.doc.nodeAt(pos);
  const format = paragraph ? effectiveParagraph(paragraph) : null;
  const indents = format && { left: format.left ?? 0, right: format.right ?? 0, firstLine: format.firstLine ?? 0 };
  return { geometry, indents, paper, left: trackRect.left, width: shell.clientWidth, scale, viewportHeight: shell.clientHeight, sheets, activeSheet };
}

function RulerScale({ axis, pixelsPerCm, origin = axis.start + axis.before, reverse = false, vertical = false, word = false }:
  { axis: Axis; pixelsPerCm: number; origin?: number; reverse?: boolean; vertical?: boolean; word?: boolean }) {
  return <div aria-hidden="true" className={`edtr-ruler-scale${vertical ? " edtr-ruler-scale-vertical" : ""}`}
    style={vertical ? { top: axis.start, height: axis.length } : { left: axis.start, width: axis.length }}>
    <div className="edtr-ruler-content" style={vertical ? { top: axis.before, bottom: axis.after } : { left: axis.before, right: axis.after }} />
    {rulerTicks(axis.length, pixelsPerCm, origin - axis.start, reverse).map(({ value, position, size, label }) => (
      <span className="edtr-ruler-tick" key={value} style={vertical ? { top: position, width: size } : { left: position, height: size }}
        {...(word ? { "data-tick": label ? "number" : size === 3 ? "quarter" : "line" } : {})}>
        {label && <span>{Math.abs(value)}</span>}
      </span>
    ))}
  </div>;
}

export default function TabRuler({ view, tick, zoom, shellRef, onOpenDialog, onHide, margins = false }:
  { view: EditorView | null; tick: number; zoom: number; shellRef: RefObject<HTMLDivElement | null>; onOpenDialog: () => void; onHide: () => void;
    /** features.rulerMargins: Word's look, and handles that set the caret's section's page margins. */
    margins?: boolean }) {
  const { locale } = useLocale();
  const t = tabLabels(locale);
  const [vertical, leftIndent, rightIndent, firstLine, unit, hide] = rulerLabels[locale];
  const indentLabels = { left: leftIndent, right: rightIndent, firstLine };
  const [leftMargin, rightMargin, topMargin, bottomMargin] = marginLabels[locale];
  const marginNames: Record<MarginSide, string> = { left: leftMargin, right: rightMargin, top: topMargin, bottom: bottomMargin };
  const track = useRef<HTMLDivElement>(null), drag = useRef<Drag | null>(null);
  const measureRef = useRef<(() => void) | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [preview, setPreview] = useState<{ marker: Marker; value: number; remove: boolean } | null>(null);
  const [alignment, setAlignment] = useState<TabAlign>("left");
  const [error, setError] = useState("");
  const readOnly = !view || view.isDestroyed || !view.editable;
  const state = view && !view.isDestroyed ? view.state : null;
  const snapshot = useMemo(() => state ? readTabStops(state) : null, [state]);
  const geometry = reading?.geometry, indents = reading?.indents;
  const labels = { left: t.left, center: t.center, right: t.right, decimal: t.decimal };

  function dismissDrag(keepPreview = false) {
    const current = drag.current;
    drag.current = null;
    if (current?.capture.hasPointerCapture(current.pointerId)) current.capture.releasePointerCapture(current.pointerId);
    if (!keepPreview) setPreview(null);
  }

  // A dropped margin keeps its preview until the ruler has measured the page with it (a few
  // frames later), so the markers do not go back to the old margin for those frames.
  const heldMargin = useRef<{ side: MarginSide; px: number; until: number } | null>(null);
  function releaseHeldMargin(next: ReturnType<typeof rulerReading>) {
    const held = heldMargin.current;
    if (!held || !next) return;
    const sheet = next.sheets.find(s => s.index === next.activeSheet)?.axis;
    const measured = held.side === "left" ? next.paper.before : held.side === "right" ? next.paper.after
      : held.side === "top" ? sheet?.before : sheet?.after;
    if (performance.now() > held.until || (measured !== undefined && Math.abs(measured - held.px) < 1.5)) {
      heldMargin.current = null;
      setPreview(null);
    }
  }

  useEffect(() => {
    if (!view) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (view.isDestroyed || !track.current || !shellRef.current) return;
        const current = drag.current;
        if (current && (!view.editable || view.state.doc !== current.state.doc || !view.state.selection.eq(current.state.selection))) dismissDrag();
        const next = rulerReading(view, track.current, shellRef.current);
        setReading(next);
        releaseHeldMargin(next);
      });
    };
    measureRef.current = measure;
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    view.dom.addEventListener(COLUMN_FLOW_READY_EVENT, measure);
    view.dom.addEventListener(PAGE_GEOMETRY_READY_EVENT, measure);
    const observer = new ResizeObserver(measure);
    if (track.current) observer.observe(track.current);
    if (shellRef.current) observer.observe(shellRef.current);
    observer.observe(view.dom);
    document.fonts?.addEventListener("loadingdone", measure);
    return () => {
      measureRef.current = null;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
      view.dom.removeEventListener(COLUMN_FLOW_READY_EVENT, measure);
      view.dom.removeEventListener(PAGE_GEOMETRY_READY_EVENT, measure);
      observer.disconnect();
      document.fonts?.removeEventListener("loadingdone", measure);
    };
  }, [view, shellRef]);

  useEffect(() => { measureRef.current?.(); }, [tick, zoom]);

  useEffect(() => {
    if (!view) return;
    const update = (e: PointerEvent) => {
      const current = drag.current;
      if (!current || current.pointerId !== e.pointerId) return;
      if (view.isDestroyed || !view.editable || view.state.doc !== current.state.doc || !view.state.selection.eq(current.state.selection)) { dismissDrag(); return; }
      if (current.marker.type === "margin") {
        // a page margin needs no paragraph: the pointer's travel in twips, inward positive
        const m = current.marker, horizontal = m.side === "left" || m.side === "right";
        const travel = ((horizontal ? e.clientX : e.clientY) - m.startClient) / m.perTwip;
        current.value = clampMargin(m.page, m.side, m.original + (m.side === "left" || m.side === "top" ? travel : -travel));
        setPreview({ marker: m, value: current.value, remove: false });
        e.preventDefault();
        return;
      }
      const pos = paragraphPosition(current.state), g = pos === null ? null : caretGeometry(view, pos), rect = track.current?.getBoundingClientRect();
      if (!g || !rect) { dismissDrag(); return; }
      const x = e.clientX - current.offset;
      current.value = current.marker.type === "indent" ? Math.abs(x - indentPosition(g, current.marker.indents, current.marker.key)) < 1
        ? current.marker.original : indentFromPosition(g, current.marker.indents, current.marker.key, x)
        : Math.max(0, Math.min(Math.floor(g.availableWidthTwips), Math.round((x - g.originClientX) * (g.direction === "rtl" ? -1 : 1) / g.cssPixelsPerTwip)));
      current.remove = current.marker.type === "tab" && (e.clientY < rect.top - 18 || e.clientY > rect.bottom + 18);
      setPreview({ marker: current.marker, value: current.value, remove: current.remove });
      e.preventDefault();
    };
    const up = (e: PointerEvent) => {
      const current = drag.current;
      if (!current || current.pointerId !== e.pointerId) return;
      update(e);
      if (!drag.current) return;
      const { marker, value, remove, state } = current;
      const holds = marker.type === "margin" && value !== marker.original;
      dismissDrag(holds);
      try {
        if (marker.type === "margin") {
          if (value === marker.original) return;
          const tr = setPageMargins(state, { ...marker.page.margins, [marker.side]: value }, "section");
          heldMargin.current = { side: marker.side, px: value * marker.perTwip, until: performance.now() + 500 };
          // in case no measurement follows
          window.setTimeout(() => { if (heldMargin.current) { heldMargin.current = null; setPreview(null); } }, 600);
          if (tr.docChanged) view.dispatch(tr);
        } else if (marker.type === "indent") {
          if (value === marker.original) return;
          const tr = formatParagraphs(state, { [marker.key]: value });
          if (tr.docChanged) view.dispatch(tr);
        } else {
          const operations: TabOperation[] = [];
          if (marker.oldPosition !== null && (remove || value !== marker.oldPosition)) operations.push({ type: "remove", position: marker.oldPosition });
          if (!remove && (marker.oldPosition === null || value !== marker.oldPosition)) operations.push({ type: "upsert", stop: { ...marker.stop, position: value } });
          if (!operations.length) return;
          const tr = applyTabChanges(state, { operations });
          if (tr.docChanged) view.dispatch(tr);
        }
        view.focus();
        setError("");
      } catch { heldMargin.current = null; setPreview(null); setError(t.failed); }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && drag.current) { e.preventDefault(); e.stopPropagation(); dismissDrag(); }
    };
    const pointerCancel = (e: PointerEvent) => { if (drag.current?.pointerId === e.pointerId) dismissDrag(); };
    window.addEventListener("pointermove", update, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", pointerCancel);
    window.addEventListener("keydown", key, true);
    const blur = () => dismissDrag();
    window.addEventListener("blur", blur);
    return () => {
      dismissDrag();
      window.removeEventListener("pointermove", update);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", pointerCancel);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", blur);
    };
  }, [view, t.failed]);

  function start(e: ReactPointerEvent<HTMLElement>, marker?: Exclude<Marker, { type: "margin" }>) {
    if (!view || view.isDestroyed || !view.editable || !e.isPrimary || e.button !== 0) return;
    const pos = paragraphPosition(view.state), g = pos === null ? null : caretGeometry(view, pos);
    if (!g) return;
    const sign = g.direction === "rtl" ? -1 : 1;
    const tabPosition = (e.clientX - g.originClientX) * sign / g.cssPixelsPerTwip;
    if (!marker && (tabPosition < 0 || tabPosition > g.availableWidthTwips)) return;
    e.preventDefault();
    e.stopPropagation();
    const value = marker?.type === "indent" ? marker.original : marker?.oldPosition ?? Math.round(tabPosition);
    const origin = marker?.type === "indent" ? indentPosition(g, marker.indents, marker.key)
      : marker ? g.originClientX + value * g.cssPixelsPerTwip * sign : e.clientX;
    const picked: Marker = marker ?? { type: "tab", oldPosition: null, stop: { position: value, alignment, leader: "none" } };
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { state: view.state, marker: picked, pointerId: e.pointerId, offset: e.clientX - origin, value, remove: false, capture: e.currentTarget };
    setPreview({ marker: picked, value, remove: false });
    setError("");
  }

  function startMargin(e: ReactPointerEvent<HTMLElement>, side: MarginSide) {
    if (!view || view.isDestroyed || !view.editable || !reading || !e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const page = rulerPage(view.state);
    const marker: Marker = { type: "margin", side, original: page.margins[side], page,
      startClient: side === "left" || side === "right" ? e.clientX : e.clientY, perTwip: reading.scale / 15 };
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { state: view.state, marker, pointerId: e.pointerId, offset: 0, value: marker.original, remove: false, capture: e.currentTarget };
    setPreview({ marker, value: marker.original, remove: false });
    setError("");
  }

  // The arrows move a handle the way they point: a millimetre, a centimetre with Shift
  function marginKey(e: ReactKeyboardEvent<HTMLButtonElement>, side: MarginSide) {
    if (!view || readOnly) return;
    const horizontal = side === "left" || side === "right";
    const keys = horizontal ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const page = rulerPage(view.state), toward = e.key === keys[1] ? 1 : -1;
    const step = (e.shiftKey ? TWIPS_PER_CM : TWIPS_PER_CM / 10) * toward * (side === "left" || side === "top" ? 1 : -1);
    const value = clampMargin(page, side, page.margins[side] + step);
    if (value === page.margins[side]) return;
    try {
      const tr = setPageMargins(view.state, { ...page.margins, [side]: value }, "section");
      if (tr.docChanged) view.dispatch(tr);
      setError("");
    } catch { setError(t.failed); }
  }

  function tabKey(e: ReactKeyboardEvent<HTMLButtonElement>, stop: TabStop) {
    if (!view || view.isDestroyed || !view.editable || !geometry) return;
    let operations: TabOperation[] = [], nextPosition: number | null = null;
    if (e.key === "Delete" || e.key === "Backspace") operations = [{ type: "remove", position: stop.position }];
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      const direction = (e.key === "ArrowRight" ? 1 : -1) * (geometry.direction === "rtl" ? -1 : 1);
      const position = Math.max(0, Math.min(Math.floor(geometry.availableWidthTwips), stop.position + direction * (e.shiftKey ? 144 : 20)));
      if (position === stop.position) return;
      nextPosition = position;
      operations = [{ type: "remove", position: stop.position }, { type: "upsert", stop: { ...stop, position } }];
    } else if (e.key === "Enter") { e.preventDefault(); onOpenDialog(); return; }
    else return;
    e.preventDefault();
    e.stopPropagation();
    try {
      const tr = applyTabChanges(view.state, { operations });
      if (tr.docChanged) view.dispatch(tr);
      if (nextPosition !== null) requestAnimationFrame(() => track.current?.querySelector<HTMLButtonElement>(`[data-tab-position="${nextPosition}"]`)?.focus({ preventScroll: true }));
      setError("");
    } catch { setError(t.failed); }
  }

  function indentKey(e: ReactKeyboardEvent<HTMLButtonElement>, key: Indent) {
    if (!view || readOnly || !geometry || !indents || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const current = indentPosition(geometry, indents, key);
    const delta = (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 144 : 20) * geometry.cssPixelsPerTwip;
    const value = indentFromPosition(geometry, indents, key, current + delta);
    if (value === indents[key]) return;
    const tr = formatParagraphs(view.state, { [key]: value });
    if (tr.docChanged) view.dispatch(tr);
  }

  // a margin being dragged: the ruler shows the new margin; the page changes on release. The
  // markers move with it, as Word's do: those counted from the margin the drag moves.
  const marginPreview = margins && preview?.marker.type === "margin" ? { side: preview.marker.side, px: preview.value * preview.marker.perTwip } : null;
  const leftShift = marginPreview?.side === "left" && reading ? marginPreview.px - reading.paper.before : 0;
  const rightShift = marginPreview?.side === "right" && reading ? reading.paper.after - marginPreview.px : 0;
  const rtl = geometry?.direction === "rtl";
  const leadShift = rtl ? rightShift : leftShift;
  const x = (position: number) => geometry && reading
    ? geometry.originClientX - reading.left + leadShift + (rtl ? -1 : 1) * position * geometry.cssPixelsPerTwip : 0;
  const cm = (value: number) => `${(value / TWIPS_PER_CM).toLocaleString(locale, { maximumFractionDigits: 2 })} ${unit}`;
  const stops = snapshot?.stops?.filter(stop => stop.alignment !== "clear") ?? [];
  const pixelsPerCm = (reading?.scale ?? 1) * TWIPS_PER_CM / 15;
  const paper = reading && marginPreview?.side === "left" ? { ...reading.paper, before: marginPreview.px }
    : reading && marginPreview?.side === "right" ? { ...reading.paper, after: marginPreview.px } : reading?.paper;
  const marginValue = (side: MarginSide) => marginPreview?.side === side ? preview!.value
    : view && !view.isDestroyed ? rulerPage(view.state).margins[side] : 0;
  const marginHandle = (side: MarginSide, style: CSSProperties) => {
    const title = `${marginNames[side]} ${cm(marginValue(side))}`;
    return <button type="button" key={side} data-ruler-margin={side} disabled={readOnly} aria-label={title} title={title}
      className={`${side === "left" || side === "right" ? "edtr-ruler-margin" : "edtr-ruler-margin-v"}${marginPreview?.side === side ? " edtr-ruler-margin-active" : ""}`}
      style={style} onPointerDown={e => startMargin(e, side)} onKeyDown={e => marginKey(e, side)} />;
  };
  return <div className="edtr-ruler" aria-label={t.ruler} {...(margins ? { "data-ruler-word": "" } : {})}>
    <button type="button" className="edtr-ruler-corner" aria-label={hide} title={hide} onClick={() => {
      onHide();
      if (view && !view.isDestroyed) view.focus();
    }}><span aria-hidden="true">×</span></button>
    <div ref={track} dir="ltr" data-tab-ruler-track className="edtr-ruler-track"
      style={reading ? { width: reading.width } : undefined}
      onPointerDown={e => { if (e.target === e.currentTarget) start(e); }}
      title={geometry ? t.rulerHint : t.unavailable}>
      {reading && paper && <RulerScale axis={paper} pixelsPerCm={pixelsPerCm} word={margins}
        origin={geometry && !marginPreview ? x(0) : undefined} reverse={geometry?.direction === "rtl"} />}
      {margins && paper && <>
        {marginHandle("left", { left: paper.start + paper.before })}
        {marginHandle("right", { left: paper.start + paper.length - paper.after })}
      </>}
      {geometry && stops.map(stop => {
        const value = stop.alignment as TabAlign;
        const title = `${labels[value]} ${cm(stop.position)}`;
        const hidden = preview?.marker.type === "tab" && preview.marker.oldPosition === stop.position;
        return <button type="button" className="edtr-ruler-tab" key={`${stop.position}-${stop.alignment}`}
          data-tab-position={stop.position} disabled={readOnly} aria-label={title} title={title}
          style={{ left: x(stop.position), opacity: hidden ? 0 : undefined }}
          onPointerDown={e => start(e, { type: "tab", stop, oldPosition: stop.position })}
          onKeyDown={e => tabKey(e, stop)} onDoubleClick={onOpenDialog}>{symbols[value]}</button>;
      })}
      {geometry && preview?.marker.type === "tab" && <span aria-hidden="true" className="edtr-ruler-tab edtr-ruler-preview"
        style={{ left: x(preview.value), opacity: preview.remove ? .35 : 1 }}>{symbols[preview.marker.stop.alignment as TabAlign]}</span>}
      {reading && geometry && indents && (["left", "right", "firstLine"] as const).map(key => {
        const active = preview?.marker.type === "indent" && preview.marker.key === key;
        const indentX = active
          ? indentPosition(geometry, indents, key) + (preview.value - indents[key]) * geometry.cssPixelsPerTwip *
            (key === "left" ? 1 : key === "right" ? -1 : geometry.direction === "rtl" ? -1 : 1)
          : indentPosition(geometry, indents, key);
        const shift = key === "left" ? leftShift : key === "right" ? rightShift : leadShift;
        const title = `${indentLabels[key]} ${cm(active ? preview.value : indents[key])}`;
        return <button type="button" key={key} className={`edtr-ruler-indent${active ? " edtr-ruler-indent-active" : ""}`}
          data-ruler-indent={key} disabled={readOnly} aria-label={title} title={title} style={{ left: indentX - reading.left + shift }}
          onPointerDown={e => start(e, { type: "indent", key, original: indents[key], indents })}
          onKeyDown={e => indentKey(e, key)}><span aria-hidden="true" /></button>;
      })}
    </div>
    <div className="edtr-ruler-tools" dir="ltr" style={{ left: `calc(var(--edtr-ruler-gutter) + ${Math.max(4, (reading?.paper.start ?? 0) - 53)}px)` }}>
      <label className="edtr-ruler-tool" title={`${t.addType} · ${labels[alignment]}`}>
        <span aria-hidden="true">{symbols[alignment]}</span>
        <select aria-label={t.addType} value={alignment} disabled={!geometry || readOnly}
          onChange={e => setAlignment(e.target.value as TabAlign)}>
          {(["left", "center", "right", "decimal"] as const).map(key => <option key={key} value={key}>{symbols[key]} {labels[key]}</option>)}
        </select>
      </label>
      <button type="button" className="edtr-ruler-tool" disabled={readOnly} onClick={onOpenDialog}
        aria-label={t.openDialog} title={t.openDialog}>…</button>
      {snapshot?.mixed && <span className="sr-only">{t.mixedValue}</span>}
    </div>
    {reading && <div className="edtr-vertical-rulers" aria-label={vertical} style={{ height: reading.viewportHeight }}>
      {reading.sheets.map(({ axis, index }) => {
        // the caret's page: its top and bottom margins have handles
        const own = margins && index === reading.activeSheet;
        const shown = own && marginPreview?.side === "top" ? { ...axis, before: marginPreview.px }
          : own && marginPreview?.side === "bottom" ? { ...axis, after: marginPreview.px } : axis;
        return <div key={index} className="edtr-vertical-ruler" data-vertical-ruler={index}>
          <RulerScale axis={shown} pixelsPerCm={pixelsPerCm} vertical word={margins} />
          {own && marginHandle("top", { top: shown.start + shown.before })}
          {own && marginHandle("bottom", { top: shown.start + shown.length - shown.after })}
        </div>;
      })}
    </div>}
    {error && <p role="alert" className="absolute left-2 top-full z-10 rounded bg-background px-2 py-1 text-xs text-destructive shadow">{error}</p>}
  </div>;
}

"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { columnContentGeometryAtPos, COLUMN_FLOW_READY_EVENT } from "@/lib/column-flow";
import { documentSections } from "@/lib/document-sections";
import { formatParagraphs } from "@/lib/document-styles";
import { PAGE_GEOMETRY_READY_EVENT, pageViewport } from "@/lib/page-image-position";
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
  scale: number; viewportHeight: number; sheets: { axis: Axis; index: number }[];
};
type TabAlign = Exclude<TabStop["alignment"], "clear">;
type Marker = { type: "tab"; stop: TabStop; oldPosition: number | null }
  | { type: "indent"; key: Indent; original: number; indents: Indents };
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
  let active = physicalPages[0];
  if (!active) return null;
  const caretY = physicalPages.length > 1 ? (view.coordsAtPos(position).top - rect.top) / scale : 0;
  for (const page of physicalPages) {
    if (page.top > caretY + 1) break;
    active = page;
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
  return { geometry, indents, paper, left: trackRect.left, width: shell.clientWidth, scale, viewportHeight: shell.clientHeight, sheets };
}

function RulerScale({ axis, pixelsPerCm, origin = axis.start + axis.before, reverse = false, vertical = false }:
  { axis: Axis; pixelsPerCm: number; origin?: number; reverse?: boolean; vertical?: boolean }) {
  return <div aria-hidden="true" className={`edtr-ruler-scale${vertical ? " edtr-ruler-scale-vertical" : ""}`}
    style={vertical ? { top: axis.start, height: axis.length } : { left: axis.start, width: axis.length }}>
    <div className="edtr-ruler-content" style={vertical ? { top: axis.before, bottom: axis.after } : { left: axis.before, right: axis.after }} />
    {rulerTicks(axis.length, pixelsPerCm, origin - axis.start, reverse).map(({ value, position, size, label }) => (
      <span className="edtr-ruler-tick" key={value} style={vertical ? { top: position, width: size } : { left: position, height: size }}>
        {label && <span>{Math.abs(value)}</span>}
      </span>
    ))}
  </div>;
}

export default function TabRuler({ view, tick, zoom, shellRef, onOpenDialog, onHide }:
  { view: EditorView | null; tick: number; zoom: number; shellRef: RefObject<HTMLDivElement | null>; onOpenDialog: () => void; onHide: () => void }) {
  const { locale } = useLocale();
  const t = tabLabels(locale);
  const [vertical, leftIndent, rightIndent, firstLine, unit, hide] = rulerLabels[locale];
  const indentLabels = { left: leftIndent, right: rightIndent, firstLine };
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

  function dismissDrag() {
    const current = drag.current;
    drag.current = null;
    if (current?.capture.hasPointerCapture(current.pointerId)) current.capture.releasePointerCapture(current.pointerId);
    setPreview(null);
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
        setReading(rulerReading(view, track.current, shellRef.current));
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
      dismissDrag();
      const { marker, value, remove, state } = current;
      try {
        if (marker.type === "indent") {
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
      } catch { setError(t.failed); }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && drag.current) { e.preventDefault(); e.stopPropagation(); dismissDrag(); }
    };
    const pointerCancel = (e: PointerEvent) => { if (drag.current?.pointerId === e.pointerId) dismissDrag(); };
    window.addEventListener("pointermove", update, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", pointerCancel);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", dismissDrag);
    return () => {
      dismissDrag();
      window.removeEventListener("pointermove", update);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", pointerCancel);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", dismissDrag);
    };
  }, [view, t.failed]);

  function start(e: ReactPointerEvent<HTMLElement>, marker?: Marker) {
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

  const x = (position: number) => geometry && reading
    ? geometry.originClientX - reading.left + (geometry.direction === "rtl" ? -1 : 1) * position * geometry.cssPixelsPerTwip : 0;
  const cm = (value: number) => `${(value / TWIPS_PER_CM).toLocaleString(locale, { maximumFractionDigits: 2 })} ${unit}`;
  const stops = snapshot?.stops?.filter(stop => stop.alignment !== "clear") ?? [];
  const pixelsPerCm = (reading?.scale ?? 1) * TWIPS_PER_CM / 15;
  return <div className="edtr-ruler" aria-label={t.ruler}>
    <button type="button" className="edtr-ruler-corner" aria-label={hide} title={hide} onClick={() => {
      onHide();
      if (view && !view.isDestroyed) view.focus();
    }}><span aria-hidden="true">×</span></button>
    <div ref={track} dir="ltr" data-tab-ruler-track className="edtr-ruler-track"
      style={reading ? { width: reading.width } : undefined}
      onPointerDown={e => { if (e.target === e.currentTarget) start(e); }}
      title={geometry ? t.rulerHint : t.unavailable}>
      {reading && <RulerScale axis={reading.paper} pixelsPerCm={pixelsPerCm}
        origin={geometry ? x(0) : undefined} reverse={geometry?.direction === "rtl"} />}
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
        const title = `${indentLabels[key]} ${cm(active ? preview.value : indents[key])}`;
        return <button type="button" key={key} className={`edtr-ruler-indent${active ? " edtr-ruler-indent-active" : ""}`}
          data-ruler-indent={key} disabled={readOnly} aria-label={title} title={title} style={{ left: indentX - reading.left }}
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
      {reading.sheets.map(({ axis, index }) => <div key={index} className="edtr-vertical-ruler" data-vertical-ruler={index}>
        <RulerScale axis={axis} pixelsPerCm={pixelsPerCm} vertical />
      </div>)}
    </div>}
    {error && <p role="alert" className="absolute left-2 top-full z-10 rounded bg-background px-2 py-1 text-xs text-destructive shadow">{error}</p>}
  </div>;
}

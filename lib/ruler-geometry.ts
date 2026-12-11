/** Shared coordinate math for editor rulers and temporary picture guides. */
export const TWIPS_PER_CM = 1440 / 2.54;

export function rulerTicks(length: number, pixelsPerCm: number, origin: number, reverse = false) {
  const ticks: { value: number; position: number; size: number; label: boolean }[] = [];
  if (![length, pixelsPerCm, origin].every(Number.isFinite) || length <= 0 || pixelsPerCm <= 0) return ticks;
  const divisions = pixelsPerCm >= 24 ? 4 : pixelsPerCm >= 12 ? 2 : 1;
  const step = pixelsPerCm / divisions;
  const end = Math.floor((length - origin) / step);
  for (let i = Math.ceil(-origin / step); i <= end; i++) {
    const value = i * (reverse ? -1 : 1) / divisions;
    const major = Number.isInteger(value);
    const position = origin + i * step;
    ticks.push({ value, position, size: major ? 7 : Number.isInteger(value * 2) ? 5 : 3,
      label: major && position > 5 && position < length - 5 && (pixelsPerCm >= 24 || value % 2 === 0) });
  }
  return ticks;
}

export type RulerIndents = { left: number; right: number; firstLine: number };
export type RulerIndent = keyof RulerIndents;
type IndentGeometry = {
  direction: "ltr" | "rtl"; availableWidthTwips: number; originClientX: number; cssPixelsPerTwip: number;
};

function indentAxis(g: IndentGeometry, indents: RulerIndents) {
  const leadingKey = g.direction === "rtl" ? "right" : "left";
  const sign = g.direction === "rtl" ? -1 : 1;
  const leading = indents[leadingKey];
  const trailing = indents[leadingKey === "left" ? "right" : "left"];
  return {
    origin: g.originClientX - sign * Math.min(0, leading) * g.cssPixelsPerTwip,
    width: g.availableWidthTwips + trailing + Math.min(0, leading), leading, leadingKey, sign,
  };
}

export function indentPosition(g: IndentGeometry, indents: RulerIndents, key: RulerIndent) {
  const { origin, width, leading, leadingKey, sign } = indentAxis(g, indents);
  const position = key === "firstLine" ? leading + indents.firstLine
    : key === leadingKey ? leading : width - indents[key];
  return origin + position * g.cssPixelsPerTwip * sign;
}

export function indentFromPosition(g: IndentGeometry, indents: RulerIndents, key: RulerIndent, x: number) {
  const { origin, width, leading, leadingKey, sign } = indentAxis(g, indents);
  const coordinate = (x - origin) / g.cssPixelsPerTwip * sign;
  const min = key === "firstLine" ? Math.max(-14400, Math.min(14400, -leading)) : 0;
  const max = key === "firstLine" ? width - indents.left - indents.right - 120
    : width - indents[key === "left" ? "right" : "left"] - 120;
  const value = key === "firstLine" ? coordinate - leading : key === leadingKey ? coordinate : width - coordinate;
  return Math.round(Math.max(min, Math.min(14400, max, value)));
}

export function centerImageOnSheet(
  x: number, y: number, imageWidth: number, imageHeight: number,
  sheetWidth: number, sheetHeight: number, scale: number, allowed: boolean,
) {
  const axis = (position: number, space: number) => {
    const clamped = Math.max(0, Math.min(space, position));
    // The attraction radius is in screen pixels and is independent of zoom.
    const center = space / 2;
    const snap = allowed && space >= 0 && Math.abs(clamped - center) * scale <= 6;
    return { position: snap ? center : clamped, snap };
  };
  const horizontal = axis(x, sheetWidth - imageWidth);
  const vertical = axis(y, sheetHeight - imageHeight);
  return { x: horizontal.position, y: vertical.position, snapX: horizontal.snap, snapY: vertical.snap };
}

/** A margin within what the section accepts, on whole millimetres. */
export function clampMargin(page:{margins:{top:number;right:number;bottom:number;left:number};width:number;height:number;minWidth:number;minHeight:number},side:"top"|"right"|"bottom"|"left",value:number){
 const m=page.margins,mm=1440/25.4;
 const max=side==="left"?page.width-m.right-page.minWidth:side==="right"?page.width-m.left-page.minWidth
  :side==="top"?page.height-m.bottom-page.minHeight:page.height-m.top-page.minHeight;
 const snapped=Math.round(Math.round(value/mm)*mm);
 return Math.max(0,Math.min(Math.floor(max),snapped));
}

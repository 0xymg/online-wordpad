/* The zoom slider's arithmetic (features.zoomSlider), kept apart from React for the checks. */
export const ZOOM_MIN = 25;
export const ZOOM_MAX = 300;
export const SLIDER_STEPS = 1000;

/** The slider's position (0–1000) for a zoom: 25–100 % on the first half, 100–300 % on the second. */
export function zoomToSlider(zoom: number) {
  const z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoom));
  const half = SLIDER_STEPS / 2;
  return Math.round(z <= 100 ? (z - ZOOM_MIN) / (100 - ZOOM_MIN) * half : half + (z - 100) / (ZOOM_MAX - 100) * half);
}

/** The zoom at a slider position, whole percent; within 3 % of 100 it is 100. */
export function sliderToZoom(position: number) {
  const half = SLIDER_STEPS / 2;
  const z = position <= half ? ZOOM_MIN + position / half * (100 - ZOOM_MIN) : 100 + (position - half) / half * (ZOOM_MAX - 100);
  const rounded = Math.round(z);
  return Math.abs(rounded - 100) <= 3 ? 100 : rounded;
}

/** The next ten in a direction: 87 → 90 (+) or 80 (−). */
export function stepZoom(zoom: number, direction: 1 | -1) {
  const next = direction > 0 ? Math.floor(zoom / 10) * 10 + 10 : Math.ceil(zoom / 10) * 10 - 10;
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, next));
}

/** The zoom that shows the whole page width in `available` CSS pixels. */
export function fitZoom(available: number, pageWidth: number) {
  if (!(available > 0) || !(pageWidth > 0)) return 100;
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.floor(available / pageWidth * 100)));
}

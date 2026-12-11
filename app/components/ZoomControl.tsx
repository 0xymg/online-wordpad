"use client";

/*
 * The status bar's zoom as Word's (features.zoomSlider): −, a slider, +, the
 * percentage (the preset list, as without the option) and Fit. The slider runs
 * 25–300 % with 100 % in the middle, as Word's does, so the common range below
 * 100 % is not squeezed into a sixth of the track. − and + step by tens. Fit
 * gives the page's width to the editor's (the caller measures both).
 */
import type { ReactNode } from "react";
import { Minus, Plus } from "./icons";
import { SLIDER_STEPS, ZOOM_MAX, ZOOM_MIN, sliderToZoom, stepZoom, zoomToSlider } from "@/lib/zoom-steps";

export { fitZoom } from "@/lib/zoom-steps";

const BUTTON = "inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:cursor-default disabled:opacity-40";

export default function ZoomControl({ zoom, onZoom, onFit, onDone, labels, readout }: {
  zoom: number;
  onZoom: (zoom: number) => void;
  onFit: () => void;
  /** After a pointer gesture: the text gets the focus back. */
  onDone: () => void;
  labels: { zoom: string; zoomOut: string; zoomIn: string; fit: string; fitWidth: string };
  /** The percentage: the preset list. */
  readout: ReactNode;
}) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label={labels.zoom} data-edtr-zoom>
      <button type="button" className={BUTTON} aria-label={labels.zoomOut} title={labels.zoomOut} disabled={zoom <= ZOOM_MIN}
        onMouseDown={(e) => e.preventDefault()} onClick={() => onZoom(stepZoom(zoom, -1))}>
        <Minus size={14} aria-hidden="true" />
      </button>
      <input type="range" min={0} max={SLIDER_STEPS} step={1} value={zoomToSlider(zoom)} aria-label={labels.zoom}
        aria-valuetext={`${zoom}%`} data-edtr-zoom-slider
        className="edtr-zoom-slider max-sm:hidden"
        onChange={(e) => onZoom(sliderToZoom(Number(e.currentTarget.value)))}
        onPointerUp={onDone} />
      <button type="button" className={BUTTON} aria-label={labels.zoomIn} title={labels.zoomIn} disabled={zoom >= ZOOM_MAX}
        onMouseDown={(e) => e.preventDefault()} onClick={() => onZoom(stepZoom(zoom, 1))}>
        <Plus size={14} aria-hidden="true" />
      </button>
      {readout}
      <button type="button" className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-md px-2 text-muted-foreground hover:bg-accent hover:text-foreground"
        title={labels.fitWidth} aria-label={labels.fitWidth} data-edtr-zoom-fit
        onMouseDown={(e) => e.preventDefault()} onClick={onFit}>
        {labels.fit}
      </button>
    </div>
  );
}

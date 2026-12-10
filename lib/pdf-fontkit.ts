/** The font engine pdf-lib embeds fonts with: upstream fontkit 2, adapted to the fontkit 1 shape
 *  pdf-lib expects. @pdf-lib/fontkit 1.1.1 dropped glyphs when it subset Carlito (a subset PDF drew
 *  "seve nes e," for "several lines of a page,"); fontkit 2 keeps every glyph and is smaller.
 *  pdf-lib reads a subset with `encodeStream()` (fontkit 1); fontkit 2 has `encode()`, so the
 *  adapter hands its bytes over as a one-chunk stream. */
import * as fontkit from "fontkit";
import type { Fontkit } from "pdf-lib/cjs/types/fontkit";

type Listener = (chunk?: Uint8Array) => void;

function oneChunkStream(bytes: Uint8Array) {
  const listeners: Record<string, Listener> = {};
  const stream = {
    on(event: string, listener: Listener) {
      listeners[event] = listener;
      if (event === "end") queueMicrotask(() => { listeners.data?.(bytes); listeners.end?.(); });
      return stream;
    },
  };
  return stream;
}

export const pdfFontkit = {
  create(buffer: Uint8Array, postscriptName?: string) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fontkit 2's Font, given the fontkit 1 subset shape
    const font = fontkit.create(buffer as never, postscriptName) as any;
    const createSubset = font.createSubset.bind(font);
    font.createSubset = () => {
      const subset = createSubset();
      subset.encodeStream = () => oneChunkStream(subset.encode());
      return subset;
    };
    return font;
  },
} as unknown as Fontkit;

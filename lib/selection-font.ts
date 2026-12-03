import type { Mark, Node } from "prosemirror-model";
import type { EditorState } from "prosemirror-state";
import { DEFAULT_DOCUMENT_FONT_CSS, primaryDocumentFont } from "./document-font";

export type MarkState = boolean | "mixed";

function normalizeColor(color: string) {
  const value = color.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(value)) return "#" + [...value.slice(1)].map(c => c + c).join("");
  const rgb = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(value);
  if (rgb) return "#" + rgb.slice(1).map(c => Number(c).toString(16).padStart(2, "0")).join("");
  return value;
}

function runFont(state: EditorState, parent: Node, marks: readonly Mark[]) {
  const { fontSize, fontFamily } = state.schema.marks;
  const family = fontFamily.isInSet(marks)?.attrs.family ?? parent.attrs.styleText?.family ?? DEFAULT_DOCUMENT_FONT_CSS;
  const size: string | undefined = fontSize.isInSet(marks)?.attrs.size;
  // Unstyled heading sizes mirror the document stylesheet.
  const headingSize = parent.type.name === "heading" && [24, 18, 14.04][parent.attrs.level - 1];
  const fallback = Number(parent.attrs.styleText?.size) || headingSize || 12;
  const absolute = size?.match(/^(\d+(?:\.\d+)?)(pt|px)$/i);
  const points = absolute ? Number(absolute[1]) * (absolute[2].toLowerCase() === "px" ? 0.75 : 1) : fallback;
  const m = state.schema.marks;
  return {
    fontFamily: family as string, fontSize: String(Number(points.toFixed(3))),
    textColor: normalizeColor(m.textColor?.isInSet(marks)?.attrs.color ?? parent.attrs.styleText?.color ?? "#000000"),
    bgColor: normalizeColor(m.bgColor?.isInSet(marks)?.attrs.color ?? "transparent"),
    strong: !!m.strong?.isInSet(marks) as MarkState, em: !!m.em?.isInSet(marks) as MarkState,
    underline: !!m.underline?.isInSet(marks) as MarkState, strikethrough: !!m.strikethrough?.isInSet(marks) as MarkState,
  };
}

/** Empty picker values and mixed button states represent nonuniform selections. */
export function selectionFont(state: EditorState) {
  const { selection } = state;
  const atCursor = () => runFont(state, selection.$from.parent, state.storedMarks ?? selection.$from.marks());
  if (selection.empty) return atCursor();
  let common: ReturnType<typeof runFont> | undefined;
  for (const { $from, $to } of selection.ranges) {
    state.doc.nodesBetween($from.pos, $to.pos, (node, _pos, parent) => {
      if (!node.isText && !(node.isTextblock && !node.content.size)) return;
      const run = runFont(state, node.isText && parent ? parent : node, node.marks);
      if (!common) common = run;
      else {
        if (primaryDocumentFont(common.fontFamily).toLowerCase() !== primaryDocumentFont(run.fontFamily).toLowerCase()) common.fontFamily = "";
        for (const key of ["fontSize", "textColor", "bgColor"] as const) {
          if (common[key] !== run[key]) common[key] = "";
        }
        for (const key of ["strong", "em", "underline", "strikethrough"] as const) {
          if (common[key] !== run[key]) common[key] = "mixed";
        }
      }
    });
  }
  return common ?? atCursor();
}

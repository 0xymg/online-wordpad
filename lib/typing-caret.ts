import { Plugin, TextSelection } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";

/** Stored marks style the next character, but have no DOM for the native caret. */
export function typingCaretPlugin() {
  return new Plugin({
    props: {
      decorations(state) {
        const cursor = state.selection instanceof TextSelection && state.selection.$cursor;
        if (!cursor || !state.storedMarks || !cursor.parent.type.allowsMarkType(state.schema.marks.fontSize)) return null;
        const sizeMark = state.schema.marks.fontSize;
        const size = sizeMark.isInSet(state.storedMarks)?.attrs.size;
        if (!size || !/^\d+(?:\.\d+)?(?:pt|px)$/.test(size) || size === sizeMark.isInSet(cursor.marks())?.attrs.size) return null;
        const empty = !cursor.parent.content.size;
        const block = Decoration.node(cursor.before(), cursor.after(), {
          class: empty ? "edtr-empty-typing-block" : "edtr-pending-typing-block",
          style: `--edtr-typing-size:${size}`,
        });
        if (empty) return DecorationSet.create(state.doc, [block]);

        const caret = Decoration.widget(cursor.pos, view => {
          const marker = view.dom.ownerDocument.createElement("span");
          marker.className = "edtr-typing-caret";
          marker.setAttribute("aria-hidden", "true");
          return marker;
        }, { key: "edtr-typing-caret", side: -1, marks: [], ignoreSelection: true });
        return DecorationSet.create(state.doc, [block, caret]);
      },
    },
  });
}

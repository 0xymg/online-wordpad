import { history } from "prosemirror-history";
import { Plugin } from "prosemirror-state";

/** Switching documents starts fresh undo/redo stacks in the existing view. */
export function documentHistory() {
  const { spec } = history();
  const field = spec.state!;
  return new Plugin({
    ...spec,
    state: {
      ...field,
      apply(tr, previous, oldState, nextState) {
        return tr.getMeta("documentLoad")
          ? field.init.call(this, {}, nextState)
          : field.apply.call(this, tr, previous, oldState, nextState);
      },
    },
  });
}

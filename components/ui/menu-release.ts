import type * as React from "react"

// Radix's menu items take a pointerup they never saw pressed as a pick: the
// gesture of a press on a dropdown's trigger dragged to an item and let go.
// A context menu opens on the press of a right click (or a Control-click),
// and near the window's bottom it is placed over the pointer, so the
// button's release picked the item under it (the table menu: Toggle header
// column, Delete table).

/** A context menu's item: picked by a click (or the keyboard), never by a release alone. */
export function contextItemPointerUp(
  onPointerUp?: React.PointerEventHandler<HTMLDivElement>,
): React.PointerEventHandler<HTMLDivElement> {
  return (event) => {
    onPointerUp?.(event)
    // Radix skips its release pick on a prevented event
    event.preventDefault()
  }
}

/** A dropdown's or menu bar's item: the main button's press-drag-release still picks; another button's release never does. */
export function dropdownItemPointerUp(
  onPointerUp?: React.PointerEventHandler<HTMLDivElement>,
): React.PointerEventHandler<HTMLDivElement> {
  return (event) => {
    onPointerUp?.(event)
    if (event.button !== 0 || event.ctrlKey) event.preventDefault()
  }
}

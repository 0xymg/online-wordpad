/** The one-row toolbar's tabs (features.compactToolbar), in order. Apart from
 *  RibbonPanels.tsx so the toolbar names them without loading the panels: those
 *  load only in a host that turns the tabs on. File is no tab: it is a menu that
 *  drops down from the start of the tab row (RibbonPanels' File menu), as in Word. */
export type RibbonTab = "home" | "insert" | "layout" | "view";
export const RIBBON_TABS: readonly RibbonTab[] = ["home", "insert", "layout", "view"];

/** A tab's look, shared by the File menu's button so it reads as one of the row. */
export const RIBBON_TAB_CLASS =
  "relative h-7 shrink-0 cursor-pointer whitespace-nowrap rounded-md px-2 text-[0.8125rem] text-foreground/80 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:px-2.5";

/** The one-row toolbar's tabs (features.compactToolbar), in order. Apart from
 *  RibbonPanels.tsx so the toolbar names them without loading the panels: those
 *  load only in a host that turns the tabs on. */
export type RibbonTab = "file" | "home" | "insert" | "layout" | "view";
export const RIBBON_TABS: readonly RibbonTab[] = ["file", "home", "insert", "layout", "view"];

export const printPageStyle = `
  @page { margin:0; }
  html,body { margin:0!important; padding:0!important; background:white!important; color:black!important; }
  .edtr-print-root { display:block!important; }
  .edtr-print-sheet { print-color-adjust:exact; -webkit-print-color-adjust:exact; }
  /* Printed and PDF pages keep the light document colours, whatever the host's screen theme (docs-theme.css). */
  .edtr-print-sheet { --docs-page-bg:#ffffff; --docs-page-text:#000; --docs-page-number:#777; --docs-link:#0078D7; --docs-table-border:#bbb; --docs-table-header-bg:#f0f0f0; --docs-code-bg:#f4f4f4; --docs-blockquote-border:#ccc; --docs-blockquote-text:#555; --docs-rule:#c4c4c4; --docs-field-bg:#8881; }
  .edtr-print-sheet .pm-running-layer { display:block!important; }
  .edtr-print-sheet .pm-page-spacer,.edtr-print-sheet .pm-page-number { visibility:visible!important; }
  .edtr-print-sheet .pm-page-spacer-gap { background:white!important; }
  .edtr-print-sheet .pm-page-spacer-edge { box-shadow:none!important; }
  .edtr-print-sheet .pm-sheet-backgrounds { display:block!important; }
  .edtr-print-sheet .pm-section-sheet { background:transparent!important; box-shadow:none!important; }
  .edtr-print-sheet .pm-page { --sheet-bg:white!important; }
  .edtr-print-sheet .pm-page * { break-before:auto!important; break-after:auto!important; }
  .edtr-print-sheet hr.pm-page-break::after { display:none!important; }
`;

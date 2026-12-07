# Check baseline notes (5629f9c)

`docs/check-baseline.json` is every `scripts/check-*` run twice against a production build
(`next start` on :3107) in Google Chrome 158.0.8127.108, headless, with no account or database
configuration (guest mode). 142 pass in both runs. The checks that did not were run again,
twice, against `next dev` on :3120 (`docs/check-baseline-dev.json`), because about forty checks
default to that port and several were written against a development server.

Results are recorded as they came out; nothing here was fixed. A later change is compared with
`npm run check -- --serve --compare docs/check-baseline.json` on the same browser build.

| Check | Production (:3107) | Dev (:3120) | What the output says |
| --- | --- | --- | --- |
| check-about.cjs | unstable | pass | First check of the run; a timeout while the server warmed up |
| check-pagination.cjs | unstable | pass | Timeout in one run |
| check-paragraph-border.cjs | unstable | pass | Failed in one run |
| check-paragraph-styles.cjs | unstable | pass | Failed in one run |
| check-typing-format.cjs | unstable | pass | An assertion failed in one run |
| check-column-mixed-paper-keys.cjs | fail | pass | "editor view not found": reads a development-only handle |
| check-note-output-snapshot.cjs | fail | pass | "Exporter module was not intercepted": needs the development module graph |
| check-word-auto-spacing.cjs | fail | pass | Console error from `/api/auth/get-session` (500 without account configuration) |
| check-reference-docx.cjs | fail | unstable | Timeout |
| check-ruler-image-guides.cjs | fail | unstable | Timeout |
| check-column-table-handle-mutation.cjs | fail | fail | Timeout |
| check-column-table-live-bands.cjs | fail | fail | Timeout |
| check-footnote-image-load.cjs | fail | fail | Assertion |
| check-footnote-objects.cjs | fail | fail | Timeout |
| check-footnote-rich-output.cjs | fail | fail | Assertion |
| check-image-text-plane.cjs | fail | fail | Assertion |
| check-native-kerning.cjs | fail | fail | "native plain TOC anchor inherits black ink with no browser underline" |
| check-note-dialog-locales.cjs | fail | fail | Timeout |
| check-note-feature-gate-ui.cjs | fail | fail | Assertion (strict equality) |
| check-note-word-footnotes-codec.cjs | fail | fail | Assertion (strict equality) |
| check-notes-ui.cjs | fail | fail | "owner/body return PDF links" |
| check-pdf-mixed-text.cjs | fail | fail | Assertion (strict equality) |
| check-reference-browser.cjs | fail | fail | "legacy HTML migrates directly to v5" |
| check-tab-model.cjs | fail | fail | "model v5 normalizes and retains a literal tab position" |
| check-bibliography-browser.cjs | environment | — | Loads `http://localhost/…` (port 80), which this setup does not serve |
| check-pdf-output.py | not run | — | Helper for `check-pdf-print.cjs`; needs that check's output directory |

Fourteen checks fail on both servers. Several of them (`tab-model`, `reference-browser`) expect
document model v5 behaviour that the current code does not show; they may be stale or real
regressions, which is a separate investigation.

`check-word-font-profiles.cjs` rewrites tracked evidence files under
`fixtures/compatibility/a7-3-fonts` when it runs; the runner lists such files in
`modifiedTrackedFiles`. Restore them unless the change is intended.

## Seen after the baseline

`check-image-insertion-startup.cjs` passed twice in the baseline but fails on its own against
052e5a5, the commit this baseline was merged as, in 12 of 12 runs (2026-12-07, same Chrome
build): text typed after the inserted image lands in "Second line", and the dark-mode sheet
widths differ below a pixel. It passes some runs inside a full suite run. It depends on timing,
not on a code change; a `--compare` that reports it needs a rerun on the base commit before it
counts as a regression.

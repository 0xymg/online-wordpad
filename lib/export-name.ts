/**
 * The base name of a downloaded file (export, the .docx zip entries), from a document's name.
 * Letters, digits and marks of every script stay (NFC, so "Çalışma planı" stays itself);
 * control and invisible format characters (bidi overrides, zero-width) go; characters a file
 * system reserves (\ / : * ? " < > |) and line breaks become spaces; spaces collapse; no leading dot, no
 * trailing dot or space; at most 120 characters. Nothing left: the fallback.
 */
export function exportBaseName(name: string | null | undefined, fallback = "document"): string {
  const s = (name ?? "")
    .normalize("NFC")
    .replace(/[\\/:*?"<>|\s]+/g, " ")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/ {2,}/g, " ")
    .replace(/^[.\s]+/, "");
  const cut = Array.from(s).slice(0, 120).join("").replace(/[.\s]+$/, "");
  return cut || fallback;
}

/** Text for an HTML document's <title> or body. */
export function escapeHtmlText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

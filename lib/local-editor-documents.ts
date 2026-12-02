export type LocalEditorDocument = { id: string; name: string; html?: string; folder?: string | null };

/** Recover usable entries without dropping records we cannot interpret. */
export function readLocalDocumentIndex(raw: string) {
  const saved: unknown = JSON.parse(raw);
  if (!Array.isArray(saved)) throw new Error("Invalid saved document list");
  const list: LocalEditorDocument[] = [], unrecognized: unknown[] = [];
  const ids = new Set<string>();
  for (const item of saved) {
    if (!item || typeof item.id !== "string" || !item.id || ids.has(item.id)
      || (item.html != null && typeof item.html !== "string")) {
      unrecognized.push(item);
      continue;
    }
    ids.add(item.id);
    list.push({ ...item, name: typeof item.name === "string" ? item.name : "Untitled document" });
  }
  if (!list.length && unrecognized.length) throw new Error("No readable saved documents");
  return { list, unrecognized };
}

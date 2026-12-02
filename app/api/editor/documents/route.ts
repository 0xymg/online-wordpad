import { getDocumentHtml, loadEditorDocuments } from "@/app/actions/user-data";

const headers = { "Cache-Control": "private, no-store" };

/** Read outside the client mutation queue. The actions still check document ownership. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  try {
    if (id !== null) {
      const html = await getDocumentHtml(id);
      if (html === null) return Response.json({ error: "Not found" }, { status: 404, headers });
      return Response.json({ html }, { headers });
    }
    return Response.json(await loadEditorDocuments(params.get("active")), { headers });
  } catch (error) {
    const status = error instanceof Error && error.message === "UNAUTHENTICATED" ? 401 : 503;
    return Response.json({ error: "Documents unavailable" }, { status, headers });
  }
}

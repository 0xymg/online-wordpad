/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { test } = require("node:test");
const ts = require("typescript");
const { readLocalDocumentIndex } = require("../lib/local-editor-documents.ts");

function loadModule(path, sources) {
  const { outputText } = ts.transpileModule(fs.readFileSync(require.resolve(path), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("require", "exports", outputText)(id => sources[id] ?? require(id), exports);
  return exports;
}

function openAction(query, userId = "owner") {
  const sources = {
    "next/headers": { headers: async () => new Headers() },
    "@/lib/auth": { auth: { api: { getSession: async () => userId ? { user: { id: userId } } : null } } },
    "@/lib/db": { pool: { query } },
  };
  return loadModule("../app/actions/user-data.ts", sources).loadEditorDocuments;
}

test("bootstrap fetches a user's library and the requested body in one read", async () => {
  const calls = [];
  const load = openAction(async (query, params) => {
    calls.push(params);
    assert.match(query, /user_id = \$1 AND id = \$2/);
    assert.match(query, /CASE WHEN d.id = selected.id THEN d.html END/);
    return { rows: [{ id: "latest", name: "Latest", html: null, folder: null }, { id: "linked", name: "Linked", html: "<p>Body</p>", folder: "A" }] };
  });
  assert.deepEqual(await load("linked"), { activeId: "linked", documents: [
    { id: "latest", name: "Latest", folder: null },
    { id: "linked", name: "Linked", folder: "A", html: "<p>Body</p>" },
  ] });
  assert.deepEqual(calls, [["owner", "linked"]]);
});

test("old schemas can read documents without ALTER permissions", async () => {
  let reads = 0;
  const load = openAction(async query => {
    assert.doesNotMatch(query, /\bALTER\b/);
    reads++;
    if (reads === 1) throw Object.assign(new Error("Missing folder"), { code: "42703" });
    assert.match(query, /NULL::text AS folder/);
    return { rows: [] };
  });
  assert.deepEqual(await load(null), { activeId: null, documents: [] });
  assert.equal(reads, 2);
});

test("unauthenticated requests do not read documents", async () => {
  await assert.rejects(openAction(() => assert.fail("unexpected database call"), null)(null), /UNAUTHENTICATED/);
});

test("the editor read endpoint keeps every response private and never discloses errors", async () => {
  const { GET } = loadModule("../app/api/editor/documents/route.ts", {
    "@/app/actions/user-data": {
      getDocumentHtml: async id => id === "available" ? "<p>Document</p>" : null,
      loadEditorDocuments: async id => {
        if (id === "blocked") throw new Error("UNAUTHENTICATED");
        if (id === "unavailable") throw new Error("internal storage connection details");
        return { documents: [], activeId: null };
      },
    },
  });
  for (const [query, status, expected] of [
    ["", 200, { documents: [], activeId: null }],
    ["?id=available", 200, { html: "<p>Document</p>" }],
    ["?id=missing", 404, { error: "Not found" }],
    ["?active=blocked", 401, { error: "Documents unavailable" }],
    ["?active=unavailable", 503, { error: "Documents unavailable" }],
  ]) {
    const response = await GET(new Request("http://localhost/api/editor/documents" + query));
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await response.json(), expected);
  }
});

test("a broken local index entry does not hide readable documents", () => {
  const invalid = { id: "invalid", html: { raw: "Keep me" } };
  const original = [{ id: "safe", html: "<p>Keep this too</p>" }, invalid, null];
  const loaded = readLocalDocumentIndex(JSON.stringify(original));
  assert.deepEqual(loaded, {
    list: [{ id: "safe", name: "Untitled document", html: "<p>Keep this too</p>" }],
    unrecognized: [invalid, null],
  });
  assert.throws(() => readLocalDocumentIndex("not-json"));
  assert.throws(() => readLocalDocumentIndex("[null]"), /No readable saved documents/);
  assert.deepEqual(readLocalDocumentIndex("[]"), { list: [], unrecognized: [] });
});

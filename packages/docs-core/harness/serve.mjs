#!/usr/bin/env node
// Serves the harness: the page at /pad (and /, where the editor's Home button leads guests), the
// bundle at /out/, the built library at /docs-core/ (styles, fonts, PDF fonts). Nothing else.
//   node packages/docs-core/harness/serve.mjs --port 3151 [--theme alt] [--embed]
// --theme alt serves the page with out/harness-alt.css and without dist/docs-theme.css (alt-theme.css
// declares its own --docs-* variables).
// --embed serves embed.html: the editor in embed mode inside a framed host page (embed.tsx).
// The last --port wins, so `npm run harness:docs-core -- --port 3170` moves the server.
import http from "node:http"
import fs from "node:fs"
import path from "node:path"

const here = path.dirname(new URL(import.meta.url).pathname)
const args = process.argv.slice(2)
const port = Number(args.includes("--port") ? args[args.lastIndexOf("--port") + 1] : 3151)
const embed = args.includes("--embed")
const theme = args.includes("--theme") ? args[args.indexOf("--theme") + 1] : "wordpad"
if (!["wordpad", "alt"].includes(theme)) {
  console.error(`harness: unknown theme ${theme} (wordpad, alt)`)
  process.exit(1)
}
function page() {
  const html = fs.readFileSync(path.join(here, embed ? "embed.html" : "index.html"), "utf8")
  if (theme === "wordpad") return html
  return html.replace(`href="/out/harness.css"`, `href="/out/harness-alt.css"`).replace(/\s*<link rel="stylesheet" href="\/docs-core\/docs-theme.css">/, "")
}
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".woff2": "font/woff2", ".ttf": "font/ttf", ".txt": "text/plain; charset=utf-8", ".svg": "image/svg+xml" }
const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#191919"/></svg>`
const mounts = { "/out/": path.join(here, "out"), "/docs-core/": path.join(here, "../dist") }

function send(res, status, type, body) {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" })
  res.end(body)
}

http.createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost")
  if (pathname === "/" || pathname === "/pad" || pathname === "/pad/") return send(res, 200, TYPES[".html"], page())
  if (pathname === "/favicon.svg" || pathname === "/favicon.ico") return send(res, 200, TYPES[".svg"], FAVICON)
  for (const [prefix, dir] of Object.entries(mounts)) {
    if (!pathname.startsWith(prefix)) continue
    const file = path.normalize(path.join(dir, decodeURIComponent(pathname.slice(prefix.length))))
    if (!file.startsWith(dir + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) break
    return send(res, 200, TYPES[path.extname(file)] || "application/octet-stream", fs.readFileSync(file))
  }
  send(res, 404, "text/plain", "not found")
}).listen(port, "127.0.0.1", () => console.log(`docs-core harness (${theme} theme${embed ? ", embed mode" : ""}): http://localhost:${port}/pad`))

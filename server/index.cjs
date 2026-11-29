"use strict";

const { createServer } = require("node:http");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { createMatchStore, MatchError } = require("./matches.cjs");

const dist = resolve(__dirname, "../dist");
const catalog = JSON.parse(readFileSync(resolve(dist, "cards.js"), "utf8")
  .replace(/^const catalog = /, "").trim().replace(/;$/, ""));
const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
const files = new Map([
  ["/online/", [resolve(__dirname, "preview/index.html"), "text/html"]],
  ["/online/online.js", [resolve(__dirname, "preview/online.js"), "text/javascript"]],
  ["/battle.css", ["battle.css", "text/css"]],
  ["/cards.js", ["cards.js", "text/javascript"]],
  ["/deck-rules.js", ["deck-rules.js", "text/javascript"]],
]);

function send(response, status, data) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(data));
}

async function readBody(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 8192) throw new MatchError(413, "body_too_large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new MatchError(400, "invalid_json");
  }
}

function createMatchServer({ random } = {}) {
  const store = createMatchStore(cards, random);
  return createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url, "http://localhost");
      const method = request.method;
      const token = request.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
      if (pathname === "/api/matches" && method === "POST") {
        return send(response, 201, store.create((await readBody(request))?.deck));
      }
      const route = pathname.match(/^\/api\/matches\/([A-Za-z0-9_-]+)(?:\/(join|actions))?$/);
      if (route) {
        const [, id, action] = route;
        if (!action && method === "GET") return send(response, 200, store.state(id, token));
        if (action === "join" && method === "POST") return send(response, 200, store.join(id, (await readBody(request))?.deck));
        if (action === "actions" && method === "POST") return send(response, 200, store.act(id, token, await readBody(request)));
      }
      if (method === "GET" && files.has(pathname)) {
        const [file, type] = files.get(pathname);
        response.writeHead(200, { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store" });
        return response.end(readFileSync(resolve(dist, file)));
      }
      send(response, 404, { error: "not_found" });
    } catch (error) {
      if (!(error instanceof MatchError)) console.error(error);
      if (!response.headersSent) send(response, error.status ?? 500, { error: error instanceof MatchError ? error.message : "internal_error" });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.STELLIVE_PORT ?? 3000);
  createMatchServer().listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/online/`));
}
module.exports = { createMatchServer };

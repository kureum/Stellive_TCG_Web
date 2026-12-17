"use strict";

const { createServer } = require("node:http");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { createMatchStore, MatchError } = require("./matches.cjs");

const { createAuth, configuredAuth } = require("./auth.cjs");
const { createPlayers } = require("./players.cjs");

const dist = resolve(__dirname, "../dist");
const catalog = JSON.parse(readFileSync(resolve(dist, "cards.js"), "utf8")
  .replace(/^const catalog = /, "").trim().replace(/;$/, ""));
const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
const files = new Map([
  ["/admin/", ["player/admin.html", "text/html"]],
  ["/player/admin.js", ["player/admin.js", "text/javascript"]],
  ["/player/presets.js", ["player/presets.js", "text/javascript"]],
  ["/player/", ["player/index.html", "text/html"]],
  ["/player/player.js", ["player/player.js", "text/javascript"]],
  ["/player/player.css", ["player/player.css", "text/css"]],
  ["/online/", [resolve(__dirname, "preview/index.html"), "text/html"]],
  ["/online/online.js", [resolve(__dirname, "preview/online.js"), "text/javascript"]],
  ["/", ["index.html", "text/html"]],
  ["/lobby/", ["lobby/index.html", "text/html"]],
  ["/lobby/lobby.js", ["lobby/lobby.js", "text/javascript"]],
  ["/battle/", ["battle/index.html", "text/html"]],
  ["/battle-tutorial.js", ["battle-tutorial.js", "text/javascript"]],
  ["/battle.js", ["battle.js", "text/javascript"]],
  ["/battle-presentation.js", ["battle-presentation.js", "text/javascript"]],
  ["/battle-online.js", ["battle-online.js", "text/javascript"]],
  ["/battle-engine.js", ["battle-engine.js", "text/javascript"]],
  ["/online-match.js", ["online-match.js", "text/javascript"]],
  ["/deck/", ["deck/index.html", "text/html"]],
  ["/deck/deck.js", ["deck/deck.js", "text/javascript"]],
  ["/deck/deck.css", ["deck/deck.css", "text/css"]],
  ["/effect-display.js", ["effect-display.js", "text/javascript"]],
  ["/scenes.css", ["scenes.css", "text/css"]],
  ["/battle.css", ["battle.css", "text/css"]],
  ["/cards.js", ["cards.js", "text/javascript"]],
  ["/deck-rules.js", ["deck-rules.js", "text/javascript"]],
  ["/assets-index.js", ["assets-index.js", "text/javascript"]],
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

function createMatchServer({ random, now, auth } = {}) {
  const store = createMatchStore(cards, random, now);
  const players = auth && createPlayers(auth.db, cards, now);
  const server = createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url, "http://localhost");
      const method = request.method;
      if (method === "GET" && pathname === "/healthz") {
        return send(response, 200, { status: "ok" });
      }
      if (method === "GET" && ["/admin", "/player", "/online", "/lobby", "/battle", "/deck"].includes(pathname)) {
        response.writeHead(302, { Location: pathname + "/", "Cache-Control": "no-store" });
        return response.end();
      }
      if (method === "GET" && pathname === "/api/player/config") {
        return send(response, 200, { mailEnabled: !!auth?.mailEnabled });
      }
      if (pathname.startsWith("/api/player/")) {
        if (!auth) return send(response, 503, { error: "disabled" });
        const action = pathname.slice("/api/player/".length);
        const body = await readBody(request);
        const result = await auth.handle(request, response, action, body);
        return send(response, 200, result.ok ? result : players.handle(result.user, action, body));
      }
      const uid = auth && pathname.startsWith("/api/matches") ? await auth.matchUser(request) : undefined;
      async function submittedDeck() {
        const ids = (await readBody(request))?.deck;
        players?.requireOwned(uid, ids);
        return ids;
      }
      const token = request.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
      if (pathname === "/api/matches" && method === "POST") {
        return send(response, 201, store.create(await submittedDeck(), uid));
      }
      const route = pathname.match(/^\/api\/matches\/([A-Za-z0-9_-]+)(?:\/(join|actions))?$/);
      if (route) {
        const [, id, action] = route;
        if (!action && method === "GET") return send(response, 200, store.state(id, token, uid));
        if (action === "join" && method === "POST") return send(response, 200, store.join(id, await submittedDeck(), uid));
        if (action === "actions" && method === "POST") return send(response, 200, store.act(id, token, await readBody(request), uid));
      }
      if (method === "GET" && /^\/assets\/(?:[A-Z]+-[A-Z0-9]+|Card_Backside|Background|menu-(?:arena|deck|acquire|tutorial))\.webp$/.test(pathname)) {
        let image;
        try {
          image = readFileSync(resolve(dist, "." + pathname));
        } catch (error) {
          if (error.code === "ENOENT") return send(response, 404, { error: "not_found" });
          throw error;
        }
        response.writeHead(200, { "Content-Type": "image/webp", "Cache-Control": "public, max-age=3600" });
        return response.end(image);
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
  server.on("listening", () => {
    const timer = setInterval(() => {
      store.sweep();
      try { players?.sweep(); } catch (error) { console.error("Settlement failed", error.code); }
    }, 1_000);
    timer.unref();
    server.once("close", () => clearInterval(timer));
  });
  return server;
}

async function main() {
  const port = Number(process.env.PORT ?? process.env.STELLIVE_PORT ?? 3000);
  const host = process.env.STELLIVE_HOST ?? (process.env.PORT ? "0.0.0.0" : "127.0.0.1");
  const config = configuredAuth();
  if (!config && process.env.NODE_ENV === "production") throw Error("Production requires account authentication");
  const server = createMatchServer({ auth: config && await createAuth(config) });
  server.listen(port, host, () => console.log(`Stellive match server listening on ${host}:${server.address().port}`));
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.once(signal, () => server.close());
  }
}
if (require.main === module) main();
module.exports = { createMatchServer };

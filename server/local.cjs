// Explicit development entry point. Never use production mail or account data.
"use strict";
const { randomBytes, randomUUID } = require("node:crypto");
const { mkdirSync, existsSync, readFileSync, writeFileSync } = require("node:fs");
const { createAuth } = require("./auth.cjs");
const { createMatchServer } = require("./index.cjs");
async function local() {
  const dir = ".player-dev";
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const key = dir + "/secret";
  if (!existsSync(key)) writeFileSync(key, randomBytes(32).toString("hex"), { flag: "wx", mode: 0o600 });
  const port = Number(process.env.STELLIVE_PORT || 3000);
  const origin = "http://127.0.0.1:" + port;
  const auth = await createAuth({
    origin,
    adminCode: process.env.ADMIN_CODE,
    adminHash: existsSync(dir + "/admin.hash") ? readFileSync(dir + "/admin.hash", "utf8") : undefined,
    file: dir + "/local.sqlite",
    secret: readFileSync(key, "utf8"),
    deliver: async ({ to, subject, url }) => {
      const path = dir + "/" + randomUUID() + ".txt";
      writeFileSync(path, [to, subject, url].join("\n"), { mode: 0o600, flag: "wx" });
      console.log("Local mail:", path);
    },
  });
  createMatchServer({ auth }).listen(port, "127.0.0.1", () => console.log(origin + "/player/"));
}
local();

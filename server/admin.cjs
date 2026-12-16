"use strict";
const { randomUUID } = require("node:crypto");
const { createAuthEndpoint } = require("better-auth/api");
const { setSessionCookie } = require("better-auth/cookies");
const { verifyPassword } = require("better-auth/crypto");
const { MatchError } = require("./matches.cjs");

// Only register this plugin on the private server API. No HTTP passthrough to Better Auth.
function adminAccess(hash) {
  let admin;
  const plugin = {
    id: "stage-admin",
    endpoints: {
      enterStage: createAuthEndpoint("/enter-stage", { method: "POST" }, async (ctx) => {
        const session = await ctx.context.internalAdapter.createSession(
          admin.id,
          true,
          { expiresAt: new Date(Date.now() + 30 * 60_000) },
          true,
        );
        await setSessionCookie(ctx, { session, user: admin }, true);
        return ctx.json({ ok: true });
      }),
    },
  };
  async function initialize(auth, db) {
    db.exec(
      "CREATE TABLE IF NOT EXISTS stage_admin (slot INTEGER PRIMARY KEY CHECK(slot=1), uid TEXT UNIQUE NOT NULL REFERENCES user(id)) STRICT",
    );
    const row = db.prepare("SELECT uid FROM stage_admin").get();
    const { internalAdapter } = await auth.$context;
    // Restarts and code rotation invalidate privileged sessions.
    if (row) await internalAdapter.deleteUserSessions(row.uid);
    if (!hash) return;
    if (row) admin = await internalAdapter.findUserById(row.uid);
    else {
      admin = await internalAdapter.createUser({
        name: "관리자",
        email: randomUUID() + "@stage.invalid",
        emailVerified: true,
      });
      db.prepare("INSERT INTO stage_admin VALUES(1,?)").run(admin.id);
    }
  }
  async function verify(code) {
    if (
      !admin ||
      typeof code !== "string" ||
      !code ||
      code.length > 128 ||
      !(await verifyPassword({ hash, password: code }))
    )
      throw new MatchError(400, "invalid_code");
  }
  return { plugin, initialize, verify, isAdmin: (id) => !!admin && admin.id === id };
}
module.exports = { adminAccess };

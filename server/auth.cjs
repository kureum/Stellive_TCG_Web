"use strict";
const { DatabaseSync } = require("node:sqlite");
const { betterAuth } = require("better-auth");
const { getMigrations } = require("better-auth/db/migration");
const { fromNodeHeaders } = require("better-auth/node");
const { MatchError } = require("./matches.cjs");

const { hashPassword } = require("better-auth/crypto");
const { adminAccess } = require("./admin.cjs");

function configuredAuth() {
  const {
    APP_ORIGIN: origin = process.env.RENDER_EXTERNAL_URL,
    ADMIN_CODE: adminCode,
    BETTER_AUTH_SECRET: secret,
    PLAYER_DB: file,
  } = process.env;
  if (!process.env.APP_ORIGIN && !file && !secret && !adminCode) return;
  if (!file) throw Error("Configure PLAYER_DB");
  const deliver = require("./mail.cjs").mailDelivery(process.env);
  return { origin, secret, file, adminCode, deliver };
}

async function createAuth({ origin, secret, file, deliver, adminCode, adminHash }) {
  if (
    !secret ||
    secret.length < 32 ||
    new URL(origin).origin !== origin ||
    (!/^https:\/\//.test(origin) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
  )
    throw Error("Invalid APP_ORIGIN or BETTER_AUTH_SECRET");
  if (adminCode && (adminCode.length < 16 || adminCode.length > 128))
    throw Error("ADMIN_CODE must be 16-128 characters");
  const admin = adminAccess(adminCode ? await hashPassword(adminCode) : adminHash);
  const db = new DatabaseSync(file);
  db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL");
  const mail =
    (kind, subject) =>
    ({ user, token }) =>
      deliver({
        to: user.email,
        subject,
        url: origin + "/player/#" + kind + "=" + encodeURIComponent(token),
      });
  const options = {
    database: db,
    user: { deleteUser: { enabled: true } },
    plugins: [admin.plugin],
    baseURL: origin,
    secret,
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: mail("reset", "Dreamers’ Stage 비밀번호 재설정"),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendVerificationEmail: mail("verify", "Dreamers’ Stage 이메일 인증"),
    },
  };
  await (await getMigrations(options)).runMigrations();
  const auth = betterAuth(options);
  await admin.initialize(auth, db);
  const { api } = auth;
  const limits = new Map();
  function limit(key, max) {
    const now = Date.now();
    if (limits.size >= 10000) for (const [id, item] of limits) if (item.until <= now) limits.delete(id);
    if (!limits.has(key) && limits.size >= 10000) throw new MatchError(429, "slow_down");
    if (!limits.has(key) || limits.get(key).until <= now) limits.set(key, { until: now + 60000, n: 0 });
    if (++limits.get(key).n > max) throw new MatchError(429, "slow_down");
  }
  async function handle(req, res, action, body) {
    const headers = fromNodeHeaders(req.headers);
    const peer = req.socket.remoteAddress;
    // Only the local Nginx service is allowed to supply the client IP.
    const ip =
      process.env.STAGE_LOCAL_PROXY === "1" &&
      peer === "127.0.0.1" &&
      require("node:net").isIP(headers.get("x-real-ip") || "")
        ? headers.get("x-real-ip")
        : peer;
    if (
      req.method !== "POST" ||
      headers.get("origin") !== origin ||
      headers.get("content-type") !== "application/json"
    )
      throw new MatchError(403, "origin");
    if (!body || typeof body !== "object") throw new MatchError(400, "invalid");
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const token = typeof body.token === "string" ? body.token : "";
    if (action === "admin") {
      limit("admin:" + ip, 5);
      limit("admin-global", 30);
      await admin.verify(body.code);
      const response = await api.enterStage({ headers, asResponse: true });
      if (!response.ok) throw new MatchError(400, "invalid_code");
      res.setHeader("Set-Cookie", response.headers.getSetCookie());
      return { ok: true };
    }
    if (email.endsWith("@stage.invalid")) throw new MatchError(400, "auth_failed");
    if (!deliver && ["signup", "resend", "forgot"].includes(action))
      throw new MatchError(503, "mail_disabled");
    const routes = new Map([
      ["signup", [api.signUpEmail, { body: { email, password, name: "Player" } }]],
      ["login", [api.signInEmail, { body: { email, password } }]],
      ["verify", [api.verifyEmail, { query: { token } }]],
      ["resend", [api.sendVerificationEmail, { body: { email } }]],
      ["forgot", [api.requestPasswordReset, { body: { email } }]],
      ["reset", [api.resetPassword, { body: { token, newPassword: password } }]],
      ["logout", [api.signOut, { body: {} }]],
    ]);
    if (routes.has(action)) {
      limit("ip:" + ip, 60);
      if (email) limit("email:" + email, 12);
      const [fn, args] = routes.get(action);
      const response = await fn({ ...args, headers, asResponse: true });
      if (!response.ok) throw new MatchError(400, "auth_failed");
      res.setHeader("Set-Cookie", response.headers.getSetCookie());
      return { ok: true };
    }
    const session = await api.getSession({ headers, query: { disableRefresh: true } });
    if (!session?.user.emailVerified) throw new MatchError(401, "login_required");
    if (action === "change-password" || action === "delete-account") {
      const uid = session.user.id;
      if (body.owner !== uid || admin.isAdmin(uid)) throw new MatchError(403, "account_changed");
      limit("security:" + uid, 5);
      const deleting = action === "delete-account";
      if (!password || (deleting ? body.confirm !== "삭제" :
          typeof body.newPassword !== "string" || body.newPassword === password ||
          body.newPassword.length < 8 || body.newPassword.length > 128))
        throw new MatchError(400, "security");
      const response = deleting
        ? await api.deleteUser({ headers, body: { password }, asResponse: true })
        : await api.changePassword({ headers, body: {
            currentPassword: password, newPassword: body.newPassword, revokeOtherSessions: true,
          }, asResponse: true });
      if (!response.ok) throw new MatchError(400, "security");
      res.setHeader("Set-Cookie", response.headers.getSetCookie());
      return { ok: true };
    }
    limit("user:" + session.user.id, 600);
    return { user: { ...session.user, isAdmin: admin.isAdmin(session.user.id) } };
  }
  async function matchUser(req) {
    if (req.method === "POST" && req.headers.origin !== origin) throw new MatchError(403, "origin");
    const session = await api.getSession({ headers: fromNodeHeaders(req.headers), query: { disableRefresh: true } });
    if (!session?.user.emailVerified) throw new MatchError(401, "login_required");
    return session.user.id;
  }
  return { db, handle, matchUser, mailEnabled: !!deliver };
}
module.exports = { createAuth, configuredAuth };

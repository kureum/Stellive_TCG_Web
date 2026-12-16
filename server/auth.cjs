"use strict";
const { DatabaseSync } = require("node:sqlite");
const { betterAuth } = require("better-auth");
const { getMigrations } = require("better-auth/db/migration");
const { fromNodeHeaders } = require("better-auth/node");
const { MatchError } = require("./matches.cjs");

function configuredAuth() {
  const {
    APP_ORIGIN: origin,
    BETTER_AUTH_SECRET: secret,
    PLAYER_DB: file,
    SMTP_URL,
    MAIL_FROM,
  } = process.env;
  if (!origin && !file && !secret) return;
  if (!SMTP_URL || !MAIL_FROM || !file) throw Error("Configure SMTP_URL, MAIL_FROM and PLAYER_DB");
  const transport = require("nodemailer").createTransport(SMTP_URL);
  return {
    origin,
    secret,
    file,
    deliver: ({ to, subject, url }) =>
      transport.sendMail({ from: MAIL_FROM, to, subject, text: subject + "\n" + url }),
  };
}

async function createAuth({ origin, secret, file, deliver }) {
  if (
    !secret ||
    secret.length < 32 ||
    new URL(origin).origin !== origin ||
    (!/^https:\/\//.test(origin) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
  )
    throw Error("Invalid APP_ORIGIN or BETTER_AUTH_SECRET");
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
  const { api } = betterAuth(options);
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
      limit("ip:" + req.socket.remoteAddress, 60);
      if (email) limit("email:" + email, 12);
      const [fn, args] = routes.get(action);
      const response = await fn({ ...args, headers, asResponse: true });
      if (!response.ok) throw new MatchError(400, "auth_failed");
      res.setHeader("Set-Cookie", response.headers.getSetCookie());
      return { ok: true };
    }
    const session = await api.getSession({ headers, query: { disableRefresh: true } });
    if (!session?.user.emailVerified) throw new MatchError(401, "login_required");
    limit("user:" + session.user.id, 600);
    return { user: session.user };
  }
  return { db, handle };
}
module.exports = { createAuth, configuredAuth };

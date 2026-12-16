"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { gmailOptions, mailDelivery } = require("../server/mail.cjs");

test("Gmail uses TLS and an app password, no password keeps signup disabled", () => {
  const GMAIL_ADDRESS = "example@gmail.com";
  assert.equal(mailDelivery({ GMAIL_ADDRESS }), undefined);
  const options = gmailOptions(GMAIL_ADDRESS, "abcd efgh ijkl mnop");
  assert.equal(options.host, "smtp.gmail.com");
  assert.equal(options.port, 465);
  assert.equal(options.secure, true);
  assert.equal(options.auth.user, GMAIL_ADDRESS);
  assert.equal(options.auth.pass, "abcdefghijklmnop");
  assert.throws(() => gmailOptions("bad address", "abcdefghijklmnop"));
  assert.throws(() => gmailOptions(GMAIL_ADDRESS, "invalid"));
  assert.throws(() =>
    mailDelivery({ SMTP_URL: "smtp://localhost", GMAIL_ADDRESS, GMAIL_APP_PASSWORD: "abcdefghijklmnop" }),
  );
});

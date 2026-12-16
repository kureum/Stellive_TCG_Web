"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { snapshot } = require("../server/backup.cjs");
test("daily backup includes WAL writes and retains seven verified snapshots", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tcg-backup-"));
  const file = path.join(dir, "player.sqlite");
  const db = new DatabaseSync(file);
  t.after(() => {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  db.exec("PRAGMA journal_mode=WAL;CREATE TABLE wallet(balance INTEGER)");
  for (let i = 1; i <= 8; i++) {
    db.prepare("INSERT INTO wallet VALUES(?)").run(i);
    await snapshot(file, dir, new Date(Date.UTC(2026, 0, i)));
  }
  assert.equal(fs.existsSync(path.join(dir, "2026-01-01.sqlite")), false);
  assert.equal(fs.readdirSync(dir).filter((f) => f.startsWith("2026-")).length, 7);
  const copy = new DatabaseSync(path.join(dir, "2026-01-08.sqlite"), { readOnly: true });
  assert.equal(copy.prepare("SELECT SUM(balance) AS balance FROM wallet").get().balance, 36);
  copy.close();
});

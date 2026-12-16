"use strict";
const { DatabaseSync, backup } = require("node:sqlite");
const { renameSync, readdirSync, unlinkSync } = require("node:fs");
const { join } = require("node:path");

// Retain the seven most recent successful UTC dates, including today's snapshot.
async function snapshot(file, dir, day = new Date()) {
  const destination = join(dir, day.toISOString().slice(0, 10) + ".sqlite");
  const temp = destination + ".new";
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    await backup(db, temp);
  } finally {
    db.close();
  }
  const copy = new DatabaseSync(temp);
  try {
    copy.exec("PRAGMA journal_mode=DELETE");
    if (copy.prepare("PRAGMA integrity_check").get().integrity_check !== "ok") throw Error("Invalid backup");
  } finally {
    copy.close();
  }
  renameSync(temp, destination);
  const files = readdirSync(dir)
    .filter((f) => /^\d{4}-\d\d-\d\d\.sqlite$/.test(f))
    .sort();
  for (const old of files.slice(0, -7)) unlinkSync(join(dir, old));
}
if (require.main === module) snapshot(process.argv[2], process.argv[3]);
module.exports = { snapshot };

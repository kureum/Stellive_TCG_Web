"use strict";
const { randomInt } = require("node:crypto");
const { MatchError } = require("./matches.cjs");
const starters = require("./starters.json");
const deckRules = require("../dist/deck-rules.js");
const memory = require("./memory.cjs");
const names = require("./nicknames.json");
const words = { ...names, nouns: Object.keys(names.fandoms) };
function createPlayers(db, cards, clock = Date.now) {
  db.exec(`
 CREATE TABLE IF NOT EXISTS profiles(
 uid TEXT PRIMARY KEY REFERENCES user(id), adjective TEXT NOT NULL,noun TEXT NOT NULL,
 balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0)) STRICT;
 CREATE TABLE IF NOT EXISTS inventory(
 uid TEXT REFERENCES profiles(uid),card TEXT,quantity INTEGER NOT NULL CHECK(quantity>=0),PRIMARY KEY(uid,card)) STRICT;
 CREATE TABLE IF NOT EXISTS presets(
 uid TEXT REFERENCES profiles(uid),slot INTEGER CHECK(slot BETWEEN 0 AND 4),name TEXT NOT NULL,ids TEXT NOT NULL CHECK(json_valid(ids)),PRIMARY KEY(uid,slot)) STRICT;
 CREATE TABLE IF NOT EXISTS games(
 uid TEXT PRIMARY KEY REFERENCES profiles(uid),state TEXT NOT NULL,expires INTEGER) STRICT;
 CREATE INDEX IF NOT EXISTS due_games ON games(expires);
 CREATE TABLE IF NOT EXISTS ledger(
 source TEXT PRIMARY KEY,uid TEXT NOT NULL REFERENCES profiles(uid),delta INTEGER NOT NULL,created INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS starter_grants(
 uid TEXT PRIMARY KEY REFERENCES profiles(uid) ON DELETE CASCADE,
 choice TEXT NOT NULL, created INTEGER NOT NULL) STRICT;
 CREATE TRIGGER IF NOT EXISTS delete_player_data BEFORE DELETE ON user BEGIN
   DELETE FROM games WHERE uid=OLD.id;
   DELETE FROM presets WHERE uid=OLD.id;
   DELETE FROM inventory WHERE uid=OLD.id;
   DELETE FROM ledger WHERE uid=OLD.id;
   DELETE FROM profiles WHERE uid=OLD.id;
 END;
 `);
  if (words.unique) db.exec("CREATE UNIQUE INDEX IF NOT EXISTS nickname ON profiles(adjective,noun)");
  else db.exec("DROP INDEX IF EXISTS nickname");
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  function profile(uid) {
    const p = get("SELECT adjective,noun,balance FROM profiles WHERE uid=?", uid);
    return { ...p, nickname: p.adjective + " " + p.noun };
  }
  function choose(uid) {
    if (get("SELECT 1 FROM profiles WHERE uid=?", uid)) return;
    const choices = words.adjectives
      .flatMap((a) => words.nouns.map((n) => [a, n]))
      .filter(
        (pair) => !words.unique || !get("SELECT 1 FROM profiles WHERE adjective=? AND noun=?", ...pair),
      );
    if (!choices.length) throw new MatchError(409, "names_exhausted");
    run("INSERT INTO profiles(uid,adjective,noun) VALUES(?,?,?)", uid, ...choices[randomInt(choices.length)]);
  }
  function current(uid) {
    const row = get("SELECT state FROM games WHERE uid=?", uid);
    return row && JSON.parse(row.state);
  }
  function save(uid, g) {
    run(
      "INSERT INTO games VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET state=excluded.state,expires=excluded.expires",
      uid,
      JSON.stringify(g),
      g.done ? null : g.deadline,
    );
  }
  // Internal commands only. The HTTP dispatcher exposes no arbitrary balance or inventory writes.
  function postCurrency(uid, source, delta, now) {
    if (!Number.isSafeInteger(delta)) throw new TypeError("Invalid delta");
    run("INSERT INTO ledger VALUES(?,?,?,?)", source, uid, delta, now);
    run("UPDATE profiles SET balance=balance+? WHERE uid=?", delta, uid);
  }
  function changeCard(uid, id, delta) {
    if (!cards.has(id) || !Number.isSafeInteger(delta)) throw new TypeError("Invalid inventory change");
    run("INSERT OR IGNORE INTO inventory VALUES(?,?,0)", uid, id);
    run("UPDATE inventory SET quantity=quantity+? WHERE uid=? AND card=?", delta, uid, id);
  }
  function play(uid, g, action, b, now) {
    if (!g || (b.id && g.id !== b.id) || (action !== "state" && b.id !== g.id))
      throw new MatchError(409, "session");
    if (!g.done) {
      memory.advance(g, action, b, now);
      if (g.done) {
        const { total } = memory.reward(g.matched.length / 2, g.config);
        postCurrency(uid, g.id, total, now);
      }
      if (action !== "state" || g.done) save(uid, g);
    }
    return { ...memory.view(g, now), balance: profile(uid).balance };
  }
  const inventory = uid => all("SELECT card,quantity FROM inventory WHERE uid=?", uid);
  const starter = uid => get("SELECT choice FROM starter_grants WHERE uid=?", uid)?.choice ?? null;
  const expand = choice => Object.entries(starters[choice]).flatMap(([id, n]) => Array(n).fill(id));
  function requireOwned(uid, ids) {
    if (!Array.isArray(ids) || ids.length > 50) throw new MatchError(400, "invalid_deck");
    if (deckRules.ownershipError(ids, inventory(uid))) throw new MatchError(403, "not_owned");
  }
  function request(user, action, b) {
    const uid = user.id;
    choose(uid);
    const now = clock();
    const presets = () =>
      all("SELECT slot,name,ids FROM presets WHERE uid=?", uid).map((p) => ({
        ...p,
        ids: JSON.parse(p.ids),
      }));
    if (action === "presets") {
      const choice = starter(uid);
      return { id: uid, presets: presets(), inventory: inventory(uid), starter: choice,
        starterIds: choice && expand(choice) };
    }
    if (action === "me") {
      const g = current(uid);
      const game = g && play(uid, g, "state", {}, now);
      return {
        admin: user.isAdmin
          ? {
              players: get("SELECT count(*) AS n FROM profiles WHERE uid<>?", uid).n,
              active: get("SELECT count(*) AS n FROM games WHERE expires>?", now).n,
            }
          : null,
        game,
        rules: memory.rules,
        id: uid,
        createdAt: user.createdAt,
        ...profile(uid),
        words,
        inventory: inventory(uid),
        starter: starter(uid),
        presets: presets(),
        history: all("SELECT delta,created FROM ledger WHERE uid=? ORDER BY created DESC LIMIT 20", uid),
      };
    }
    if (b.owner !== uid) throw new MatchError(403, "account_changed");
    if (action === "starter") {
      const choice = b.choice;
      if (typeof choice !== "string" || !Object.hasOwn(starters, choice))
        throw new MatchError(400, "unknown_starter");
      if (starter(uid)) throw new MatchError(409, "already_claimed");
      const ids = expand(choice);
      if (deckRules.inspect(ids, cards).error) throw new MatchError(500, "invalid_starter");
      run("INSERT INTO starter_grants VALUES(?,?,?)", uid, choice, now);
      for (const [id, count] of Object.entries(starters[choice])) changeCard(uid, id, count);
      const taken = new Set(presets().map(p => p.slot));
      const slot = [0,1,2,3,4].find(i => !taken.has(i)) ?? null;
      if (slot !== null) run("INSERT INTO presets VALUES(?,?,?,?)", uid, slot,
        cards.get(ids[0]).name + " 스타터", JSON.stringify(ids));
      return { ok: true, slot };
    }
    if (action === "start") {
      let g = current(uid);
      if (!g || g.done) {
        g = memory.prepare(cards);
        save(uid, g);
      }
      return play(uid, g, "state", {}, now);
    }
    if (["state", "flip", "ready"].includes(action)) return play(uid, current(uid), action, b, now);
    if (action === "nickname") {
      const { adjective, noun } = b;
      if (!words.adjectives.includes(adjective) || !words.nouns.includes(noun))
        throw new MatchError(400, "nickname");
      if (
        words.unique &&
        get("SELECT 1 FROM profiles WHERE adjective=? AND noun=? AND uid<>?", adjective, noun, uid)
      )
        throw new MatchError(409, "taken");
      run("UPDATE profiles SET adjective=?,noun=? WHERE uid=?", adjective, noun, uid);
      return profile(uid);
    }
    if (action === "preset") {
      const { slot, name, ids } = b;
      if (
        !Number.isInteger(slot) ||
        slot < 0 ||
        slot > 4 ||
        typeof name !== "string" ||
        !name.trim() ||
        name.length > 32 ||
        !Array.isArray(ids) ||
        ids.length > 50 ||
        ids.some((id) => !cards.has(id))
      )
        throw new MatchError(400, "preset");
      requireOwned(uid, ids);
      run(
        "INSERT INTO presets VALUES(?,?,?,?) ON CONFLICT(uid,slot) DO UPDATE SET name=excluded.name,ids=excluded.ids",
        uid,
        slot,
        name.trim(),
        JSON.stringify(ids),
      );
      return { ok: true };
    }
    throw new MatchError(404, "not_found");
  }
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const response = fn();
      db.exec("COMMIT");
      return response;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  function sweep() {
    const now = clock();
    for (const { uid } of all("SELECT uid FROM games WHERE expires<=? LIMIT 100", now)) {
      transaction(() => play(uid, current(uid), "state", {}, now));
    }
  }
  return {
    sweep, requireOwned,
    changeCard: (...args) => transaction(() => changeCard(...args)),
    changeCurrency: (uid, source, delta) => transaction(() => postCurrency(uid, source, delta, clock())),
    handle: (...args) => transaction(() => request(...args)),
  };
}
module.exports = { createPlayers };

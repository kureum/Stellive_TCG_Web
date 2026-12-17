"use strict";
const { randomInt, randomUUID } = require("node:crypto");
const { MatchError } = require("./matches.cjs");
const rules = {
  duration: 20000,
  preview: 10000,
  pairs: 12,
  pair: 30,
  bonuses: [
    [12, 140],
    [8, 80],
  ],
  hide: 340,
  minInterval: 65,
};
function reward(count, config = rules) {
  const base = count * config.pair;
  const bonus = config.bonuses.find(([min]) => count >= min)?.[1] ?? 0;
  return { base, bonus, total: base + bonus };
}
function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
function prepare(cards) {
  const ids = shuffle([...cards.keys()]).slice(0, rules.pairs);
  if (ids.length !== rules.pairs) throw Error("Insufficient cards");
  return {
    id: randomUUID(),
    board: shuffle([...ids, ...ids]),
    config: rules,
    version: 0,
    matched: [],
    open: [],
    deadline: null,
    unlock: 0,
    last: null,
  };
}
function advance(g, action, input, now) {
  if (g.done || (g.deadline !== null && now >= g.deadline)) {
    g.done = true;
    return;
  }
  if (action === "state") return;
  if (input.version !== g.version) throw new MatchError(409, "stale");
  if (action === "ready" && g.deadline === null) {
    g.deadline = now + (g.config.preview || 0) + g.config.duration;
  } else {
    const i = input.index;
    if (
      action !== "flip" ||
      g.deadline === null ||
      !Number.isInteger(i) ||
      i < 0 ||
      now < g.deadline - g.config.duration ||
      i >= g.board.length ||
      g.matched.includes(i)
    )
      throw new MatchError(400, "invalid_flip");
    if (now < g.unlock || (g.last !== null && now - g.last < g.config.minInterval))
      throw new MatchError(429, "slow_down");
    if (g.open.length === 2) g.open = [];
    if (g.open.includes(i)) throw new MatchError(400, "duplicate");
    g.last = now;
    g.open.push(i);
    if (g.open.length === 2) {
      if (g.board[i] === g.board[g.open[0]]) {
        g.matched.push(...g.open);
        g.open = [];
        g.done = g.matched.length === g.board.length;
      } else g.unlock = now + g.config.hide;
    }
  }
  g.version++;
}
function view(g, now) {
  const count = g.matched.length / 2;
  const preview = g.done ? 0 : Math.max(0, (g.deadline ?? 0) - g.config.duration - now);
  const open = g.open.length === 2 && now >= g.unlock ? [] : g.open;
  return {
    id: g.id,
    version: g.version,
    count,
    done: !!g.done,
    duration: g.config.duration,
    pairs: g.board.length / 2,
    preview,
    remaining: g.done ? 0 : g.deadline === null ? null : Math.max(0, g.deadline - now - preview),
    assets: [...new Set(g.board)].sort(),
    lock: g.done ? 0 : Math.max(0, g.unlock - now),
    faces: (preview ? g.board.map((_, i) => i) : [...g.matched, ...open]).map((index) => ({
      index,
      id: g.board[index],
      matched: g.matched.includes(index),
    })),
    ...reward(count, g.config),
  };
}
module.exports = { prepare, advance, view, reward, rules };

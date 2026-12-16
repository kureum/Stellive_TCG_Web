const test = require("node:test");
const assert = require("node:assert/strict");
const { prepare, advance, view, reward } = require("../server/memory.cjs");
const cards = new Map(Array.from({ length: 40 }, (_, i) => ["id" + i, i]));
test("exclusive reward tiers", () => {
  for (const [n, total] of [
    [0, 0],
    [5, 100],
    [9, 180],
    [10, 300],
    [14, 380],
    [15, 500],
  ])
    assert.equal(reward(n).total, total);
});
test("hidden board, preparation, mismatch lock, timeout", () => {
  const g = prepare(cards);
  assert.equal(g.board.length, 30);
  assert.equal(new Set(g.board).size, 15);
  for (const id of new Set(g.board)) assert.equal(g.board.filter((x) => x === id).length, 2);
  assert.deepEqual(view(g, 99999).faces, []);
  assert.equal(view(g, 99999).remaining, null);
  advance(g, "ready", { version: 0 }, 100000);
  const flip = (index, time) => advance(g, "flip", { index, version: g.version }, time);
  flip(0, 100100);
  assert.throws(() => flip(0, 100200));
  flip(
    g.board.findIndex((x) => x !== g.board[0]),
    100300,
  );
  assert.throws(() => flip(0, 100500));
  assert.equal(view(g, 100700).faces.length, 0);
  flip(0, 120000);
  assert.ok(g.done);
  assert.equal(g.matched.length, 0);
});

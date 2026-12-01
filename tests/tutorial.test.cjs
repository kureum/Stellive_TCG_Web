"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const test = require("node:test");
const BroadcastMatch = require("../dist/battle-engine.js");
const tutorial = require("../dist/battle-tutorial.js");

const catalog = JSON.parse(readFileSync(require.resolve("../dist/cards.js"), "utf8")
  .replace(/^const catalog = /, "").trim().replace(/;$/, ""));
const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));

test("the tutorial's fixed decks and rival actions support the full lesson", () => {
  const play = () => {
    const match = tutorial.matchFor(cards, BroadcastMatch);
    assert.equal(match.players.player.broadcasts.length, 9);
    assert.equal(match.players.player.main.length + match.players.player.hand.length, 40);
    assert.equal(new Set(match.players.player.main.slice(0, 4).map(({ id }) => id)).size, 4);
    const left = match.slot("player", 1, 2);
    const center = match.slot("player", 2, 2);
    const enemy = match.slot("enemy", 2, 2);
    const hand = (id) => match.players.player.hand.findIndex((card) => card.id === id);
    const pass = () => {
      assert.ok(match.finishAction("player"));
      if (match.actor === "enemy") assert.ok(tutorial.opponent(match));
    };
    const useAction = () => {
      assert.ok(match.completeAction());
      assert.ok(tutorial.opponent(match));
    };

    for (const slot of [center, left]) {
      assert.ok(match.install("player", slot, 0));
      assert.ok(tutorial.opponent(match));
    }
    assert.ok(match.appear("player", hand("CHTR-STR007"), left, true));
    useAction();
    assert.ok(enemy.guest.faceDown);
    pass();
    assert.equal(match.players.player.viewers, 10000);
    assert.ok(match.flip("player", left));
    useAction();
    assert.equal(match.players.player.viewers, 5000);
    pass();
    assert.ok(match.move("player", "player", left, "player", center));
    useAction();
    assert.ok(match.useEffect("player", center));
    useAction();
    assert.ok(match.useContent("player", hand("CNTS-STR012")));
    assert.ok(match.chooseContentCard("player", 2));
    assert.ok(match.chooseContentCard("player", 2));
    useAction();
    pass();
    assert.ok(match.useContent("player", hand("CNTS-STR015"), center));
    useAction();

    const firstCollab = match.collab("player", "player", center, "enemy", enemy);
    assert.ok(firstCollab.counter);
    assert.deepEqual(firstCollab.timeline.map(({ kind, index }) => [kind, index]), [["hit", 1], ["hit", 0]]);
    const damagedHp = match.hp(center);
    assert.ok(match.useCollabContent("player", hand("CNTS-STR008")));
    assert.equal(match.hp(center), damagedHp + 3);
    assert.deepEqual(firstCollab.timeline.at(-1), { kind: "effect", timing: "post", cardId: "CNTS-STR008", index: 0, stats: { hp: damagedHp + 3 } });
    match.closeCollab();
    useAction();
    pass();

    const finalCollab = match.collab("player", "player", center, "enemy", enemy);
    assert.ok(finalCollab.defeated[1]);
    assert.deepEqual(finalCollab.timeline.map(({ kind, index }) => [kind, index]), [["hit", 1], ["retire", 1]]);
    assert.ok(match.players.enemy.rest.some(({ id }) => id === "CHTR-PST007"));
    match.closeCollab();
    useAction();
    while (match.phase === "main" && match.turn < 30) pass();
    assert.equal(match.winner, "player");
    assert.ok(match.players.player.viewers >= 100000);
    return { turns: match.turn, log: match.log, viewers: match.players.player.viewers };
  };
  assert.deepEqual(play(), play());
});

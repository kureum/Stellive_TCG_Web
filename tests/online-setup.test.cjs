"use strict";

const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const assert = require("node:assert/strict");
const test = require("node:test");
const { createMatchServer } = require("../server/index.cjs");
const rules = require("../dist/deck-rules.js");

const catalog = JSON.parse(readFileSync(require.resolve("../dist/cards.js"), "utf8")
  .replace(/^const catalog = /, "").trim().replace(/;$/, ""));
function deck(id) {
  const idol = catalog.idols.find((card) => card.id === id);
  const repeat = (pool, count) => {
    const ids = pool.filter((card) => rules.compatible(card, idol)).map((card) => card.id);
    return [...ids, ...ids, ...ids].slice(0, count);
  };
  return [id, ...repeat(catalog.broadcasts, 9), ...repeat([...catalog.characters, ...catalog.contents], 40)];
}

test("two independent HTTP sessions share setup and turns without receiving each other's private state", async (t) => {
  const server = createMatchServer({ random: () => 0.999 }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const root = "/api/matches";
  async function call(path, { token, data, status = 200 } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (data) headers["Content-Type"] = "application/json";
    const response = await fetch(base + path, { method: data ? "POST" : "GET", headers, body: data && JSON.stringify(data) });
    assert.equal(response.status, status);
    return response.json();
  }
  assert.match(await (await fetch(base + "/online/")).text(), /온라인 대전 검수/);
  await call(root, { data: { deck: [] }, status: 400 });
  const a = await call(root, { data: { deck: deck("IDOL-STL04") }, status: 201 });
  assert.equal(a.state.phase, "waiting");
  const path = `${root}/${a.state.matchId}`;
  await call(path, { status: 401 });
  await call(path + "/join", { data: { deck: [] }, status: 400 });
  const b = await call(path + "/join", { data: { deck: deck("IDOL-STL10") } });
  await call(path + "/join", { data: { deck: deck("IDOL-STL10") }, status: 409 });
  assert.notEqual(a.token, b.token);
  const [left, right] = await Promise.all([a, b].map(({ token }) => call(path, { token })));
  assert.deepEqual(left.participants, right.participants);
  assert.notEqual(left.selfId, right.selfId);
  for (const [mine, other] of [[left, right], [right, left]]) {
    assert.equal(mine.private.hand.length, 5);
    assert.equal(new Set(mine.private.broadcasts.map((card) => card.instanceId)).size, 9);
    assert.equal(mine.private.broadcasts[0].cardId, other.private.broadcasts[0].cardId);
    assert.notEqual(mine.private.broadcasts[0].instanceId, other.private.broadcasts[0].instanceId);
    const wire = JSON.stringify(mine);
    for (const card of [...other.private.hand, ...other.private.broadcasts]) assert.ok(!wire.includes(card.instanceId));
    assert.ok(!wire.includes(a.token) && !wire.includes(b.token));
  }
  let current = left;
  let count = 0;
  while (current.phase === "setup" && count < 12) {
    const [actor, observer] = current.actorId === left.selfId ? [a, b] : [b, a];
    const versionBefore = current.version;
    const self = await call(path, { token: actor.token });
    const opponent = await call(path, { token: observer.token });
    const command = {
      requestId: randomUUID(), type: "installBroadcast", version: self.version,
      slotId: self.private.installationSlots[0], cardInstanceId: self.private.broadcasts[0].instanceId,
    };
    if (count === 0) {
      await call(path + "/actions", { token: observer.token, data: command, status: 409 });
      await call(path + "/actions", { token: actor.token, data: { ...command, cardInstanceId: opponent.private.broadcasts[0].instanceId }, status: 422 });
      const badSlot = self.participants.find((p) => p.id === self.selfId).slots.find((slot) => slot.x === 1 && slot.y === 1);
      await call(path + "/actions", { token: actor.token, data: { ...command, slotId: badSlot.id }, status: 422 });
      assert.equal((await call(path, { token: actor.token })).version, versionBefore);
    }
    const [applied, duplicate] = await Promise.all([command, command].map((data) =>
      call(path + "/actions", { token: actor.token, data })
    ));
    assert.equal(applied.appliedVersion, versionBefore + 1);
    assert.equal(duplicate.appliedVersion, applied.appliedVersion);
    await call(path + "/actions", { token: actor.token, data: { ...command, requestId: randomUUID() }, status: 409 });
    await call(path + "/actions", { token: actor.token, data: { ...command, cardInstanceId: randomUUID() }, status: 409 });
    current = await call(path, { token: observer.token });
    assert.equal(current.version, applied.state.version);
    assert.deepEqual(current.participants, applied.state.participants);
    assert.ok(current.participants.flatMap((p) => p.slots).some((slot) => slot.broadcast?.instanceId === command.cardInstanceId));
    count++;
  }
  assert.equal(count, 11);
  assert.equal(current.phase, "main");
  assert.equal((await call(path, { token: a.token })).version, current.version);
  const snapshot = (seat) => call(path, { token: seat.token });
  const submit = (seat, type, version, fields = {}, status = 200) =>
    call(path + "/actions", { token: seat.token, data: { requestId: randomUUID(), type, version, ...fields }, status });
  const lead = current.actorId === left.selfId ? a : b;
  const follower = lead === a ? b : a;
  const opening = await snapshot(lead);
  const { cardInstanceId, slotId } = opening.private.appearances.find((choice) => choice.faceDown);
  const slotIn = (state) => state.participants.flatMap((participant) => participant.slots).find((slot) => slot.id === slotId);
  await submit(follower, "appearFaceDown", opening.version, { cardInstanceId, slotId }, 409);
  await submit(lead, "appearFaceUp", opening.version, { cardInstanceId, slotId }, 422);
  const hidden = (await submit(lead, "appearFaceDown", opening.version, { cardInstanceId, slotId })).state;
  assert.equal(hidden.private.finishAction, "end");
  assert.equal(hidden.private.hand.length, 4);
  assert.deepEqual(hidden.private.faceDown[0].card.instanceId, cardInstanceId);
  const observer = await snapshot(follower);
  assert.deepEqual(observer.participants, hidden.participants);
  assert.deepEqual(slotIn(observer).character, { faceDown: true });
  assert.ok(!JSON.stringify(observer).includes(cardInstanceId));
  await submit(lead, "flipAppearance", hidden.version, { slotId }, 422);
  const afterEnd = (await submit(lead, "finishAction", hidden.version)).state;
  assert.equal(afterEnd.turn, 1);
  const afterPass = (await submit(follower, "finishAction", afterEnd.version)).state;
  assert.equal(afterPass.turn, 1);
  await submit(lead, "flipAppearance", afterPass.version, { slotId }, 422);
  const prep = (await submit(lead, "finishAction", afterPass.version)).state;
  const followerPrep = await snapshot(follower);
  assert.equal(prep.turn, 2);
  assert.equal(prep.private.hand.length, 5);
  assert.equal(followerPrep.private.hand.length, 6);
  assert.deepEqual(prep.participants, followerPrep.participants);
  assert.ok(prep.participants.every((participant) => participant.viewers > 0 && participant.deckCount === 34));
  assert.ok(prep.private.flipSlots.includes(slotId));
  const reveal = (await submit(lead, "flipAppearance", prep.version, { slotId })).state;
  const revealObserver = await snapshot(follower);
  assert.equal(slotIn(revealObserver).character.instanceId, cardInstanceId);
  assert.equal(slotIn(revealObserver).character.faceDown, false);
  assert.deepEqual(revealObserver.participants, reveal.participants);
  const leadState = (state) => state.participants.find((participant) => participant.id === prep.selfId);
  assert.equal(leadState(prep).viewers - leadState(reveal).viewers,
    catalog.characters.find((card) => card.id === slotIn(reveal).character.cardId).appearCost);
  await submit(lead, "finishAction", reveal.version);
  let playable = await snapshot(follower);
  // Some valid opening lists cannot pay until the next preparation phase.
  for (let i = 0; i < 4 && !playable.private.appearances.some((choice) => !choice.faceDown); i++) {
    const now = await snapshot(lead);
    const first = now.actorId === now.selfId ? lead : follower;
    await submit(first, "finishAction", now.version);
    const second = first === lead ? follower : lead;
    const next = await snapshot(second);
    await submit(second, "finishAction", next.version);
    playable = await snapshot(follower);
  }
  const front = playable.private.appearances.find((choice) => !choice.faceDown);
  assert.ok(front);
  const frontState = (await submit(follower, "appearFaceUp", playable.version, {
    slotId: front.slotId, cardInstanceId: front.cardInstanceId,
  })).state;
  const frontObserver = await snapshot(lead);
  assert.deepEqual(frontState.participants, frontObserver.participants);
  assert.ok(frontObserver.participants.flatMap((participant) => participant.slots)
    .some((slot) => slot.character?.instanceId === front.cardInstanceId && !slot.character.faceDown));

});

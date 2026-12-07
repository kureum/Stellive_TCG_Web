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

function openingDeck(id, preferred) {
  const ids = deck(id);
  for (const cardId of preferred) {
    const index = ids.indexOf(cardId, 10);
    if (index !== -1) ids.splice(index, 1);
    else ids.pop();
  }
  ids.splice(10, 0, ...preferred);
  return ids;
}

async function connect(t, now) {
  const server = createMatchServer({ random: () => 0.999, now }).listen(0, "127.0.0.1");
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
  return { base, root, call };
}

test("two independent HTTP sessions share setup and turns without receiving each other's private state", async (t) => {
  const { base, root, call } = await connect(t);
  for (const [route, marker] of [
    ["/", /Unofficial Stellive TCG Fan Game/],
    ["/lobby/", /id="create-room"/],
    ["/battle/", /id="broadcast-setup"/],
    ["/deck/", /덱 편집/],
    ["/battle-online.js", /projectOnlineBattle/],
    ["/battle-presentation.js", /battlePresentation/],
    ["/online-match.js", /\/api\/matches/],
  ]) {
    const page = await fetch(base + route);
    assert.equal(page.status, 200, route);
    assert.match(await page.text(), marker, route);
  }
  assert.equal((await fetch(base + "/assets/menu-arena.webp")).headers.get("content-type"), "image/webp");
  assert.equal((await fetch(base + "/server/matches.cjs")).status, 404);
  assert.deepEqual(await call("/healthz"), { status: "ok" });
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
  assert.equal(hidden.private.finishAction, null);
  assert.equal(hidden.actorId, follower.state.selfId);
  assert.equal(hidden.private.hand.length, 4);
  assert.deepEqual(hidden.private.faceDown[0].card.instanceId, cardInstanceId);
  const observer = await snapshot(follower);
  assert.deepEqual(observer.participants, hidden.participants);
  assert.deepEqual(observer.history, hidden.history);
  assert.match(observer.history[0].text, /^플레이어 [12] 뒷면 출연$/);
  assert.equal(observer.history[0].cardId, null);
  assert.equal(observer.private.detailReasons.slots[slotId], undefined);
  assert.deepEqual(slotIn(observer).character, { faceDown: true });
  assert.ok(!JSON.stringify(observer).includes(cardInstanceId));
  await submit(lead, "flipAppearance", hidden.version, { slotId }, 409);
  const afterEnd = hidden;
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
  assert.equal(reveal.actorId, follower.state.selfId);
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

test("movement and collab stay authoritative across follow-up, replay, reconnect and victory", async (t) => {
  const { root, call } = await connect(t);
  const a = await call(root, { data: { deck: openingDeck("IDOL-STL04", ["CHTR-PST002", "CNTS-STR008"]) }, status: 201 });
  const path = root + "/" + a.state.matchId;
  const b = await call(path + "/join", { data: { deck: openingDeck("IDOL-STL10", ["CHTR-PST005", "CNTS-STR008"]) } });
  const seats = { [a.state.selfId]: a, [b.state.selfId]: b };
  const get = (seat) => call(path, { token: seat.token });
  let state = b.state;
  const act = async (seat, type, fields = {}, status = 200, requestId = randomUUID(), version = state.version) => {
    const result = await call(path + "/actions", { token: seat.token, data: { requestId, version, type, ...fields }, status });
    if (status === 200) state = result.state;
    return result;
  };
  while (state.phase === "setup") {
    const seat = seats[state.actorId];
    const own = await get(seat);
    await act(seat, "installBroadcast", {
      cardInstanceId: own.private.broadcasts[0].instanceId, slotId: own.private.installationSlots[0],
    });
  }
  const participant = (snapshot, seat) => snapshot.participants.find((entry) => entry.id === seat.state.selfId);
  const slot = (seat, x, y) => participant(state, seat).slots.find((entry) => entry.x === x && entry.y === y).id;
  const centerA = slot(a, 2, 2), leftA = slot(a, 1, 2), centerB = slot(b, 2, 2);
  const finish = () => act(seats[state.actorId], "finishAction");
  while (state.turn < 3) await finish();

  async function appear(seat, cardId, slotId) {
    const own = await get(seat);
    const picked = own.private.hand.find((card) => card.cardId === cardId);
    assert.ok(picked);
    await act(seat, "appearFaceUp", { cardInstanceId: picked.instanceId, slotId });
    return picked.instanceId;
  }
  const attacker = await appear(b, "CHTR-PST005", centerB);
  const defender = await appear(a, "CHTR-PST002", leftA);
  while (state.turn < 4) await finish();
  await finish();
  await act(b, "move", { sourceSlotId: leftA, slotId: centerA }, 409);
  await act(a, "move", { sourceSlotId: centerB, slotId: centerA }, 422);
  await act(a, "move", { sourceSlotId: leftA, slotId: centerA });
  const moved = await get(b);
  assert.deepEqual(moved.lastMove, state.lastMove);
  assert.equal(participant(moved, a).slots.find((entry) => entry.id === centerA).character.instanceId, defender);
  assert.equal(state.actorId, b.state.selfId);
  await act(b, "collab", { sourceSlotId: centerB, slotId: centerA });
  assert.equal(state.lastCollab.sourceSlotId, centerB);
  assert.equal(state.lastCollab.slotId, centerA);
  assert.equal(state.lastCollab.cards[0].instanceId, attacker);
  assert.equal(state.lastCollab.cards[1].instanceId, defender);
  assert.equal(state.lastCollab.counter, true);
  assert.deepEqual(state.lastCollab.after, [1, 1]);
  assert.deepEqual(state.lastCollab.timeline.map(({ kind, index }) => [kind, index]), [["hit", 1], ["hit", 0]]);
  const waiting = await get(a);
  assert.deepEqual(waiting.lastCollab, state.lastCollab);
  assert.equal(waiting.selectionPlayerId, b.state.selfId);
  assert.deepEqual(waiting.private.collabChoices, []);
  assert.equal(waiting.private.finishAction, null);
  const chosen = state.private.collabChoices[0];
  assert.ok(chosen);
  assert.ok(!JSON.stringify(waiting).includes(chosen.instanceId));
  await act(a, "useCollabContent", { cardInstanceId: chosen.instanceId }, 409);
  await act(b, "finishAction", {}, 409);
  const costBefore = participant(state, b).viewers;
  const requestId = randomUUID();
  const version = state.version;
  const used = await act(b, "useCollabContent", { cardInstanceId: chosen.instanceId }, 200, requestId, version);
  const replay = await act(b, "useCollabContent", { cardInstanceId: chosen.instanceId }, 200, requestId, version);
  assert.equal(replay.appliedVersion, used.appliedVersion);
  const history = used.state.history;
  assert.deepEqual(replay.state.history, history);
  assert.deepEqual((await get(a)).history, history);
  assert.deepEqual(history.find(({ cardId }) => cardId === chosen.cardId), {
    text: "사용 → 체력 1 → 2", cardId: chosen.cardId, turn: used.state.turn,
  });
  assert.equal(participant(replay.state, b).viewers, costBefore - 5000);
  assert.equal(participant(replay.state, b).rest.filter((card) => card.instanceId === chosen.instanceId).length, 1);
  assert.equal((await get(b)).version, used.appliedVersion);
  assert.equal(state.selectionPlayerId, a.state.selfId);
  await act(a, "skipCollabContent");
  assert.equal(state.selectionPlayerId, null);
  assert.equal(state.actorId, a.state.selfId);

  for (let i = 0; i < 120 && state.phase !== "finished"; i++) await finish();
  assert.equal(state.phase, "finished");
  assert.ok(participant(state, b).viewers >= 100000 || participant(state, a).viewers >= 100000);
  const final = await get(a);
  assert.equal(final.winnerId, state.winnerId);
  assert.deepEqual(final.participants, state.participants);
  await act(seats[state.actorId], "finishAction", {}, 409);
});

test("disconnect pauses setup, reconnect restores it and the grace deadline settles the match once", async (t) => {
  let time = 0;
  const { root, call } = await connect(t, () => time);
  const a = await call(root, { data: { deck: deck("IDOL-STL04") }, status: 201 });
  const path = `${root}/${a.state.matchId}`;
  const b = await call(path + "/join", { data: { deck: deck("IDOL-STL10") } });
  const get = (seat) => call(path, { token: seat.token });
  time = 7_999;
  const before = await get(b);
  const install = {
    requestId: randomUUID(), version: before.version, type: "installBroadcast",
    slotId: before.private.installationSlots[0], cardInstanceId: before.private.broadcasts[0].instanceId,
  };
  time = 8_000;
  const paused = await get(b);
  assert.deepEqual(paused.disconnected, [{ playerId: a.state.selfId, deadline: 68_000 }]);
  assert.deepEqual(paused.private.installationSlots, []);
  const rejected = await call(path + "/actions", {
    token: b.token, data: { ...install, version: paused.version }, status: 409,
  });
  assert.equal(rejected.error, "match_paused");
  time = 67_999;
  await get(b);
  const resumed = await get(a);
  assert.deepEqual(resumed.disconnected, []);
  const restored = await get(b);
  assert.equal(restored.actorId, before.actorId);
  assert.deepEqual(restored.private.installationSlots, before.private.installationSlots);
  const played = await call(path + "/actions", { token: b.token, data: { ...install, version: restored.version } });
  assert.equal(played.state.actorId, a.state.selfId);
  time = 75_999;
  assert.equal((await get(b)).disconnected[0].deadline, 135_999);
  time = 135_998;
  assert.equal((await get(b)).phase, "setup");
  time = 135_999;
  const late = await get(a);
  assert.equal(late.phase, "finished");
  assert.equal(late.endReason, "disconnect");
  assert.equal(late.winnerId, b.state.selfId);
  assert.equal((await get(b)).version, late.version);
});

test("surrender works outside one's turn and returns one shared final result", async (t) => {
  const { root, call } = await connect(t);
  const a = await call(root, { data: { deck: deck("IDOL-STL04") }, status: 201 });
  const path = `${root}/${a.state.matchId}`;
  const b = await call(path + "/join", { data: { deck: deck("IDOL-STL10") } });
  assert.equal(b.state.actorId, b.state.selfId);
  const data = { requestId: randomUUID(), version: b.state.version, type: "surrender" };
  const result = await call(path + "/actions", { token: a.token, data });
  assert.equal(result.state.phase, "finished");
  assert.equal(result.state.endReason, "surrender");
  assert.equal(result.state.winnerId, b.state.selfId);
  assert.deepEqual(result.state.private.installationSlots, []);
  const replay = await call(path + "/actions", { token: a.token, data });
  assert.equal(replay.appliedVersion, result.appliedVersion);
  const opponent = await call(path, { token: b.token });
  assert.equal(opponent.winnerId, result.state.winnerId);
  await call(path + "/actions", {
    token: b.token, data: { ...data, version: opponent.version, requestId: randomUUID() }, status: 409,
  });
});

test("online card effects preserve choice privacy and apply lasting cards and active effects on the server", async (t) => {
  const { root, call } = await connect(t);
  const a = await call(root, { data: { deck: deck("IDOL-STL04") }, status: 201 });
  const path = root + "/" + a.state.matchId;
  const b = await call(path + "/join", { data: { deck: openingDeck("IDOL-STL10",
    ["CNTS-STR012", "CNTS-STR015", "CNTS-STR016", "CHTR-STR010"]) } });
  const seats = { [a.state.selfId]: a, [b.state.selfId]: b };
  const get = (seat) => call(path, { token: seat.token });
  let state = b.state;
  async function act(seat, type, fields = {}, status = 200, version = state.version) {
    const result = await call(path + "/actions", { token: seat.token,
      data: { requestId: randomUUID(), version, type, ...fields }, status });
    if (status === 200) state = result.state;
    return result;
  }
  const finish = () => act(seats[state.actorId], "finishAction");
  const owner = () => state.participants.find(({ id }) => id === b.state.selfId);
  const inHand = (id) => state.private.hand.find(({ cardId }) => cardId === id).instanceId;
  while (state.phase === "setup") {
    const seat = seats[state.actorId];
    const { private: own } = await get(seat);
    await act(seat, "installBroadcast", {
      cardInstanceId: own.broadcasts[0].instanceId, slotId: own.installationSlots[0],
    });
  }
  while (state.turn < 2 || state.actorId !== b.state.selfId) await finish();
  state = await get(b);
  const draw = inHand("CNTS-STR012");
  assert.ok(state.private.contentActions.some(({ cardInstanceId, slotId }) => cardInstanceId === draw && slotId === null));
  const before = owner().viewers;
  const version = state.version;
  await act(b, "useContent", { cardInstanceId: draw });
  assert.equal(owner().viewers, before - 3000);
  assert.equal(state.private.contentChoice.remaining, 2);
  const observer = await get(a);
  assert.equal(observer.contentSelectionPlayerId, b.state.selfId);
  assert.equal(observer.private.contentChoice, null);
  assert.deepEqual(observer.private.contentActions, []);
  const pick = () => state.private.contentChoice.cards.find(({ cardId }) =>
    !["CNTS-STR015", "CNTS-STR016", "CHTR-STR010"].includes(cardId)).instanceId;
  assert.ok(!JSON.stringify(observer).includes(pick()));
  await act(a, "chooseContentCard", { cardInstanceId: pick() }, 409);
  await act(b, "finishAction", {}, 409);
  await act(b, "finishContentChoice", {}, 422);
  await act(b, "chooseContentCard", { cardInstanceId: pick() }, 409, version);
  state = await get(b);
  await act(b, "chooseContentCard", { cardInstanceId: pick() });
  assert.equal(state.private.contentChoice.remaining, 1);
  await act(b, "chooseContentCard", { cardInstanceId: pick() });
  assert.equal(state.private.contentChoice, null);
  assert.equal(owner().rest.length, 3);

  async function ready(viewers) {
    await finish();
    while (state.actorId !== b.state.selfId || owner().viewers < viewers) await finish();
    state = await get(b);
  }
  await ready(8000);
  const lasting = inHand("CNTS-STR015");
  const target = state.private.contentActions.find(({ cardInstanceId }) => cardInstanceId === lasting).slotId;
  const rivalSlot = state.participants.find(({ id }) => id === a.state.selfId).slots[0].id;
  await act(b, "useContent", { cardInstanceId: lasting, slotId: rivalSlot }, 422);
  await act(b, "useContent", { cardInstanceId: lasting, slotId: target });
  assert.equal(owner().slots.find(({ id }) => id === target).content.instanceId, lasting);
  assert.ok(!owner().rest.some(({ instanceId }) => instanceId === lasting));
  assert.deepEqual((await get(a)).participants, state.participants);
  await ready(6000);
  const guest = inHand("CHTR-STR010");
  await act(b, "appearFaceUp", { cardInstanceId: guest, slotId: target });
  assert.equal(owner().slots.find(({ id }) => id === target).character.hp, 4);
  await ready(10000);
  assert.ok(state.private.effectActions.some(({ sourceSlotId, slotId }) => sourceSlotId === null && slotId === target));
  const healingCost = owner().viewers;
  await act(b, "useEffect", { sourceSlotId: rivalSlot, slotId: target }, 400);
  await act(b, "useEffect", { slotId: rivalSlot }, 422);
  await act(b, "useEffect", { slotId: target });
  assert.equal(owner().viewers, healingCost - 10000);
  assert.deepEqual((await get(a)).participants, state.participants);
  await ready(6000);
  await act(b, "useContent", { cardInstanceId: inHand("CNTS-STR016") });
  assert.equal(state.private.contentChoice.kind, "return");
  assert.ok(!state.private.contentChoice.cards.some(({ cardId }) => cardId === "CNTS-STR016"));
  assert.equal((await get(a)).private.contentChoice, null);
  await act(b, "chooseContentCard", { cardInstanceId: state.private.contentChoice.cards[0].instanceId });
  assert.equal(owner().rest.length, 3);
  await act(b, "finishContentChoice");
  assert.equal(state.contentSelectionPlayerId, null);
  assert.equal(state.private.finishAction, null);
  assert.equal(state.actorId, a.state.selfId);
});

test("forced flip keeps the hidden identity private until the defender resolves it", async (t) => {
  let clock = 0;
  const { root, call } = await connect(t, () => clock);
  const a = await call(root, { data: { deck: openingDeck("IDOL-STL04", ["CNTS-STR007", "CNTS-STR007"]) }, status: 201 });
  const path = root + "/" + a.state.matchId;
  const b = await call(path + "/join", { data: { deck: openingDeck("IDOL-STL10", ["CHTR-PST005", "CHTR-STR010"]) } });
  const seats = { [a.state.selfId]: a, [b.state.selfId]: b };
  const get = (seat) => call(path, { token: seat.token });
  let state = b.state;
  async function act(seat, type, fields = {}, status = 200, requestId = randomUUID(), version = state.version) {
    const result = await call(path + "/actions", { token: seat.token, data: { requestId, version, type, ...fields }, status });
    if (status === 200) state = result.state;
    return result;
  }
  while (state.phase === "setup") {
    const seat = seats[state.actorId];
    const { private: own } = await get(seat);
    await act(seat, "installBroadcast", {
      cardInstanceId: own.broadcasts[0].instanceId, slotId: own.installationSlots[0],
    });
  }
  const finish = () => act(seats[state.actorId], "finishAction");
  for (let i = 0; i < 12 && state.turn < 4; i++) await finish();
  assert.equal(state.turn, 4);
  for (const [cardId, response] of [["CHTR-PST005", "acceptReaction"], ["CHTR-STR010", "declineReaction"]]) {
    state = await get(b);
    const hidden = state.private.hand.find((card) => card.cardId === cardId);
    const { slotId } = state.private.appearances.find((choice) => choice.cardInstanceId === hidden.instanceId && choice.faceDown);
    await act(b, "appearFaceDown", { cardInstanceId: hidden.instanceId, slotId });
    assert.equal(state.actorId, a.state.selfId);
    state = await get(a);
    const content = state.private.hand.find((card) => card.cardId === "CNTS-STR007");
    assert.ok(state.private.contentActions.some((action) => action.cardInstanceId === content.instanceId && action.slotId === slotId));
    const before = state.participants.find(({ id }) => id === b.state.selfId).viewers;
    await act(a, "useContent", { cardInstanceId: content.instanceId, slotId });
    assert.equal(state.actorId, a.state.selfId);
    assert.equal(state.contentSelectionPlayerId, b.state.selfId);
    assert.equal(state.private.contentChoice, null);
    assert.ok(!JSON.stringify(state).includes(hidden.instanceId));
    await act(a, "acceptReaction", {}, 409);
    await act(a, "finishAction", {}, 409);
    state = await get(b);
    assert.equal(state.private.contentChoice.card.instanceId, hidden.instanceId);
    if (response === "acceptReaction") {
      clock = 8000;
      state = await get(a);
      assert.equal(state.disconnected[0].playerId, b.state.selfId);
      state = await get(b);
      assert.equal(state.private.contentChoice.card.instanceId, hidden.instanceId);
    }
    const requestId = randomUUID();
    const baseVersion = state.version;
    const result = await act(b, response, {}, 200, requestId, baseVersion);
    const replay = await act(b, response, {}, 200, requestId, baseVersion);
    assert.equal(replay.appliedVersion, result.appliedVersion);
    const rival = state.participants.find(({ id }) => id === b.state.selfId);
    const slot = rival.slots.find(({ id }) => id === slotId);
    assert.equal(state.contentSelectionPlayerId, response === "acceptReaction" ? null : b.state.selfId);
    if (response === "acceptReaction") {
      assert.equal(slot.character.instanceId, hidden.instanceId);
      assert.equal(rival.viewers, before - 10000);
      assert.equal(state.lastReaction.outcome, "appeared");
    } else {
      assert.equal(slot.character, null);
      assert.equal(rival.rest.filter((card) => card.instanceId === hidden.instanceId).length, 1);
      assert.equal(state.lastReaction.outcome, "rest");
    }
    const observed = await get(a);
    assert.deepEqual(observed.lastReaction, state.lastReaction);
    assert.deepEqual(observed.participants, state.participants);
    if (response !== "acceptReaction") {
      assert.equal(observed.private.contentChoice, null);
      assert.equal(state.private.contentChoice.kind, "search");
      await act(a, "chooseContentCard", { cardInstanceId: state.private.contentChoice.cards[0].instanceId }, 409);
      await act(b, "chooseContentCard", { cardInstanceId: state.private.contentChoice.cards[0].instanceId });
    }
    assert.equal(state.actorId, b.state.selfId);
    while (state.turn < 6 && response === "acceptReaction") await finish();
  }
});

test("forced hand reveal chooses once and keeps payment tied to a valid defender slot", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const rin = rules.inspect(deck("IDOL-STL10"), cards).groups;
  const tabi = rules.inspect(deck("IDOL-STL04"), cards).groups;
  for (const [id, viewers, accept, outcome, hasSlot = true] of [
    ["CNTS-STR007", 12000, false, "revealed"],
    ["CHTR-PST002", 11999, false, "rest"],
    ["CHTR-PST002", 12000, true, "appeared"],
    ["CHTR-PST002", 12000, false, "rest", false],

  ]) {
    const match = new BroadcastMatch(rin, tabi, () => 0);
    const chosen = cards.get(id);
    const target = match.players.enemy.slots[0];
    if (hasSlot) target.broadcast = tabi.Broadcast[0];
    match.phase = "main";
    match.players.player.hand = [cards.get("CNTS-STR011")];
    match.players.player.viewers = 13000;
    match.players.enemy.hand = [chosen, tabi.Main[0]];
    match.players.enemy.viewers = viewers;
    assert.equal(match.useContent("player", 0), true);
    const pending = match.contentChoice;
    if (pending) {
      assert.equal(match.finishAction("player"), false);
      assert.equal(match.resolveReaction("player", accept, target), false);
      assert.equal(match.resolveReaction("enemy", true, match.players.player.slots[0]), false);
      assert.equal(match.resolveReaction("enemy", false), false);
      assert.equal(match.contentChoice, pending);
      assert.equal(match.players.enemy.viewers, viewers);
      assert.equal(match.resolveReaction("enemy", accept, accept ? target : undefined), true);
    }
    assert.equal(match.lastReaction.card, chosen);
    assert.equal(match.lastReaction.outcome, outcome);
    assert.equal(match.players.enemy.viewers, viewers - (accept ? 12000 : 0));
    assert.equal(target.guest?.card, accept ? chosen : undefined);
    assert.equal(match.players.enemy.rest.includes(chosen), outcome === "rest");
    assert.equal(match.players.enemy.hand.includes(chosen), outcome === "revealed");
  }
});

test("Tabi's adjacent active effect applies to all eligible face-up neighbors", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const tabi = rules.inspect(deck("IDOL-STL04"), cards).groups;
  const match = new BroadcastMatch(tabi, tabi, () => 0);
  match.phase = "main";
  const occupy = (x, y, card, faceDown = false) => {
    const slot = match.slot("player", x, y);
    slot.broadcast = cards.get("BRST-STL001");
    slot.guest = { card: cards.get(card), side: "player", faceDown };
    return slot;
  };
  const source = occupy(2, 2, "CHTR-PST002");
  const left = occupy(1, 2, "CHTR-STR004");
  const right = occupy(3, 2, "CHTR-STR004");
  const hidden = occupy(2, 1, "CHTR-STR004", true);
  const distant = occupy(1, 1, "CHTR-STR004");
  match.players.player.viewers = 3999;
  assert.equal(match.useEffect("player", source), false);
  match.players.player.viewers = 8000;
  assert.deepEqual(match.effectTargets("player", source), [left, right]);
  assert.equal(match.useEffect("player", source), true);
  assert.equal(match.players.player.viewers, 4000);
  for (const slot of [left, right]) {
    assert.equal(match.hp(slot), 1);
    assert.equal(slot.guest.tensionDelta, 2);
  }
  for (const slot of [hidden, distant]) assert.equal(match.hp(slot), 3);
  match.usedAction = false;
  assert.equal(match.useEffect("player", source), false);
});


test("forced flip targets the opposing controller even on the activator's broadcast", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const deckGroups = rules.inspect(deck("IDOL-STL04"), cards).groups;
  const match = new BroadcastMatch(deckGroups, deckGroups, () => 0);
  match.phase = "main";
  const ownSlot = match.slot("player", 2, 2);
  ownSlot.broadcast = deckGroups.Broadcast[0];
  const character = cards.get("CHTR-PST002");
  ownSlot.guest = { card: character, side: "player", faceDown: true };
  match.players.player.hand = [cards.get("CNTS-STR007")];
  match.players.player.viewers = 6000;
  match.players.enemy.viewers = 12000;
  assert.equal(match.useContent("player", 0, ownSlot), false);
  ownSlot.guest.side = "enemy";
  assert.equal(match.useContent("player", 0, ownSlot), true);
  assert.equal(match.contentChoice.side, "enemy");
  assert.equal(match.resolveReaction("enemy", true), true);
  assert.equal(ownSlot.guest.side, "enemy");
  assert.equal(ownSlot.guest.faceDown, false);
  assert.equal(match.players.enemy.viewers, 0);
});

test("adjacent opponent tension effects cross the front rows and expire when the turn advances", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const tabi = rules.inspect(deck("IDOL-STL04"), cards).groups;
  const rin = rules.inspect(deck("IDOL-STL10"), cards).groups;
  const match = new BroadcastMatch(tabi, rin, () => 0);
  const [source, opponent, far] = [match.slot("player", 1, 2), match.slot("enemy", 3, 2), match.slot("enemy", 1, 2)];
  source.broadcast = tabi.Broadcast[0];
  for (const slot of [opponent, far]) {
    slot.broadcast = rin.Broadcast[0];
    slot.guest = { card: cards.get("CHTR-PST004"), side: "enemy", faceDown: false };
  }
  match.phase = "main";
  match.players.player.viewers = 5000;
  match.players.player.hand = [cards.get("CHTR-STR004")];
  assert.equal(match.appear("player", 0, source), true);
  assert.equal(match.tension(opponent), 5);
  assert.equal(match.tension(far), 7);
  assert.equal(match.completeAction(), true);
  assert.equal(match.finishAction("enemy"), true);
  assert.equal(match.finishAction("player"), true);
  assert.equal(match.tension(opponent), 7);

  source.guest.card = cards.get("CHTR-STR007");
  match.players.player.viewers = 5000;
  assert.deepEqual(match.effectTargets("player", source), [opponent]);
  assert.equal(match.useEffect("player", source), true);
  assert.equal(match.players.player.viewers, 0);
  assert.equal(match.tension(opponent), 6);
  assert.equal(match.tension(far), 7);
});

test("negative effect inversion applies only to the activating side's tagged sources this turn", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const tabi = rules.inspect(deck("IDOL-STL04"), cards).groups;
  const match = new BroadcastMatch(tabi, tabi, () => 0);
  match.phase = "main";
  match.players.player.hand = [cards.get("CNTS-STR001")];
  match.players.player.viewers = 24000;
  assert.equal(match.useContent("player", 0), true);
  assert.equal(match.players.player.viewers, 14000);
  const tagged = cards.get("CHTR-PST004");
  const slot = match.slot("player", 2, 2);
  slot.broadcast = cards.get("BRST-STL001");
  slot.guest = { card: tagged, side: "player" };
  assert.equal(match.effectAmount("enemy", tagged, -2), -2);
  assert.equal(match.effectAmount("player", cards.get("CHTR-STR004"), -2), -2);
  assert.equal(match.effectAmount("player", tagged, 2), 2);
  match.retire(slot);
  assert.equal(match.players.player.viewers, 24000);
  match.turn++;
  assert.equal(match.effectAmount("player", tagged, -2), -2);
});

test("collab retirement permanently reduces the surviving opponent's tension", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const rin = rules.inspect(deck("IDOL-STL10"), cards).groups;
  for (const retireAttacker of [true, false]) {
    const match = new BroadcastMatch(rin, rin, () => 0);
    match.phase = "main";
    match.turn = 2;
    const attacker = match.slot("player", 2, 2);
    const defender = match.slot("enemy", 2, 2);
    const retiring = retireAttacker ? attacker : defender;
    const surviving = retireAttacker ? defender : attacker;
    for (const [slot, side] of [[attacker, "player"], [defender, "enemy"]]) {
      slot.broadcast = cards.get("BRST-STL001");
      slot.guest = {
        card: cards.get(slot === retiring ? "CHTR-PST006" : "CHTR-PST004"),
        side, appeared: 1, faceDown: false,
      };
    }
    const originalTension = match.tension(surviving);
    const result = match.collab("player", "player", attacker, "enemy", defender);
    assert.deepEqual(result.defeated, [retireAttacker, !retireAttacker]);
    const survivor = match.slot("enemy", 2, 2);
    assert.equal(match.tension(survivor), originalTension - 2);
    match.turn++;
    assert.equal(match.tension(survivor), originalTension - 2);
  }
});

test("forced incoming collab uses the selected opponent as attacker without spending their movement on survival", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const tabi = rules.inspect(deck("IDOL-STL04"), cards).groups;
  const match = new BroadcastMatch(tabi, tabi, () => 0);
  match.phase = "main";
  const source = match.slot("player", 1, 1);
  const rival = match.slot("enemy", 1, 1);
  const hidden = match.slot("enemy", 2, 1);
  for (const [slot, side] of [[source, "player"], [rival, "enemy"], [hidden, "enemy"]]) {
    slot.broadcast = cards.get("BRST-STL001");
    slot.guest = { card: cards.get("CHTR-STR009"), side, faceDown: slot === hidden };
  }
  match.players.player.viewers = 20000;
  assert.deepEqual(match.characterPublicTargets("player", source), [rival]);
  assert.equal(match.useEffect("player", source, hidden), false);
  assert.equal(match.useEffect("player", source), true);
  assert.deepEqual(match.afterCollab.participants, [rival.guest, source.guest]);
  assert.equal(rival.guest.moved, undefined);
  assert.equal(match.players.player.viewers, 10000);
});

test("Explorer Tabi chooses a second adjacent action before handing off the turn", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const tabi = rules.inspect(deck("IDOL-STL04"), cards).groups;
  const match = new BroadcastMatch(tabi, tabi, () => 0);
  match.phase = "main";
  const from = match.slot("player", 1, 1);
  const via = match.slot("player", 1, 2);
  const to = match.slot("enemy", 3, 2);
  from.broadcast = via.broadcast = to.broadcast = cards.get("BRST-STL001");
  const guest = { card: cards.get("CHTR-STR001"), side: "player", appeared: 0 };
  from.guest = guest;
  assert.equal(match.canMove("player", "player", from, "enemy", to), false);
  assert.equal(match.move("player", "player", from, "player", via), true);
  assert.equal(match.extraMove, via);
  assert.equal(match.completeAction(), false);
  assert.equal(match.actionReady("player"), false);
  assert.equal(match.move("player", "player", via, "enemy", to), true);
  assert.equal(to.guest, guest);
  assert.equal(match.extraMove, null);
  assert.equal(match.completeAction(), true);
  assert.equal(match.actor, "enemy");
});

test("Stel server suppresses pre-collab play and Our Tales settles before action handoff", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const rin = rules.inspect(deck("IDOL-STL10"), cards).groups;
  for (const blocked of [false, true]) {
    const match = new BroadcastMatch(rin, rin, () => 0);
    match.phase = "main";
    const attacker = match.slot("player", 2, 2);
    const defender = match.slot("enemy", 2, 2);
    for (const [slot, side] of [[attacker, "player"], [defender, "enemy"]]) {
      slot.guest = { card: cards.get("CHTR-PST005"), side, appeared: 0 };
      slot.broadcast = cards.get(blocked && slot === defender ? "BRST-STL003" : "BRST-STL001");
    }
    const player = match.players.player;
    player.viewers = 4000;
    player.hand = [cards.get("CNTS-STR014")];
    player.rest = Array(5).fill(cards.get("CHTR-STR001"));
    const result = match.collab("player", "player", attacker, "enemy", defender);
    if (blocked) {
      assert.ok(result);
      assert.equal(match.contentChoice, null);
      assert.equal(player.hand.length, 1);
    } else {
      assert.equal(result, null);
      assert.equal(match.completeAction(), false);
      assert.equal(match.chooseContentCard("enemy", 0), false);
      assert.equal(match.chooseContentCard("player", 0), true);
      assert.equal(match.afterCollab.tension[0], 6);
      assert.deepEqual(match.afterCollab.timeline.map(({ kind, timing }) => [kind, timing ?? null]), [
        ["effect", "pre"], ["hit", null], ["retire", null], ["effect", "post"], ["retire", null],
      ]);
      assert.deepEqual(match.afterCollab.timeline[0].stats, { hp: 6, tension: 6 });
      assert.equal(player.viewers, 6000);
      assert.equal(attacker.guest, null);
      assert.equal(defender.guest, null);
      assert.equal(player.rest.length, 7);
      match.closeCollab();
      assert.equal(match.completeAction(), true);
    }
  }
});

test("Maid Rin pays per card and controls the private bottom-deck order", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const rin = rules.inspect(deck("IDOL-STL10"), cards).groups;
  const match = new BroadcastMatch(rin, rin, () => 0);
  const player = match.players.player;
  const [first, second, third] = [1, 2, 3].map((instanceId) => ({ ...cards.get("CNTS-STR012"), instanceId, hashtags: ["#린", "#말버릇"] }));
  const other = cards.get("CHTR-STR001");
  player.main = [first, other, second, third];
  player.hand = [];
  player.viewers = 2000;
  match.startPeek("player", { reveal: 3, extraCostPer: 1000, allTags: ["#린", "#말버릇"] }, "Content");
  assert.deepEqual(match.contentCandidates("enemy"), []);
  assert.equal(match.chooseContentCard("player", 0), true);
  assert.equal(match.finishContentChoice("player"), true);
  assert.equal(match.chooseContentCard("player", 1), true);
  assert.equal(match.chooseContentCard("player", 0), true);
  assert.deepEqual(player.main, [third, second, other]);
  assert.deepEqual(player.hand, [first]);
  assert.equal(player.viewers, 1000);
});

test("installed HP absorbs damage and removing the bonus retires only characters relying on it", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const group = rules.inspect(deck("IDOL-STL10"), cards).groups;
  const match = new BroadcastMatch(group, group, () => 0);
  const slot = match.slot("player", 1, 1);
  slot.broadcast = cards.get("BRST-STL001");
  const buff = cards.get("CNTS-STR015");
  const rin = { ...cards.get("CHTR-STR009"), hpMax: 1 };
  slot.content = { card: buff, side: "player" };
  slot.guest = { side: "player", card: rin };
  assert.equal(match.maxHp(slot), 2);
  assert.equal(match.hp(slot), 2);
  match.setHp(slot, match.hp(slot) - 1);
  assert.equal(match.hp(slot), 1);
  match.retireAtZero(slot);
  assert.ok(slot.guest);
  match.removeContent(slot);
  assert.equal(slot.guest, null);
  slot.guest = { side: "player", card: rin, hp: 1 };
  slot.content = { card: buff, side: "player" };
  match.removeContent(slot);
  assert.equal(match.maxHp(slot), 1);
  assert.equal(match.hp(slot), 1);
});

test("Mora lock blocks starting a collab and Our Tales pays even when retirement is delayed", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const group = rules.inspect(deck("IDOL-STL10"), cards).groups;
  for (const heal of [false, true]) {
    const match = new BroadcastMatch(group, group, () => 0);
    match.phase = "main";
    const from = match.slot("player", 2, 2);
    const to = match.slot("enemy", 2, 2);
    for (const [slot, side] of [[from, "player"], [to, "enemy"]]) {
      slot.broadcast = cards.get("BRST-STL001");
      slot.guest = { side, card: cards.get("CHTR-STR001") };
    }
    to.guest.card = { ...to.guest.card, hpMax: 10 };
    to.content = { card: cards.get("CNTS-STR003"), side: "enemy" };
    to.broadcastLockUntil = match.turn;
    assert.equal(match.canParticipateInCollab(to, from), false);
    assert.equal(match.canParticipateInCollab(from, to), true);
    const participant = to.guest;
    match.resolveCollab("player", from, to, false, [{ participant, bonus: 1 }]);
    assert.equal(match.players.enemy.viewers, 5000);
    assert.equal(match.hp(to), 0);
    if (heal) match.heal(to, 1);
    match.closeCollab();
    match.completeAction();
    match.finishAction(match.actor);
    match.finishAction(match.actor);
    assert.equal(Boolean(to.guest), heal);
    if (heal) assert.equal(match.hp(to), 1);
  }
});

test("Bunny peek shuffles the entire deck and local duplicate picks remain separate", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const group = rules.inspect(deck("IDOL-STL10"), cards).groups;
  const match = new BroadcastMatch(group, group, () => 0);
  const player = match.players.player;
  const bunny = cards.get("CHTR-PST003");
  const duplicate = { ...cards.get("CNTS-STR012"), hashtags: ["#린", "#말버릇"] };
  const tail = cards.get("CHTR-STR001");
  player.main = [duplicate, tail, duplicate];
  player.viewers = 2000;
  match.startPeek("player", { reveal: 3, allTags: ["#린", "#말버릇"], extraCostPer: 1000 }, "Content");
  assert.ok(match.chooseContentCard("player", 0));
  assert.deepEqual(match.contentCandidates("player"), [duplicate]);
  assert.ok(match.chooseContentCard("player", 0));
  assert.equal(player.viewers, 0);
  for (const take of [false, true]) {
    player.main = [bunny, duplicate, tail];
    match.startPeek("player", { reveal: 2, tag: "#뿡댕이" }, "Character", true);
    if (take) assert.ok(match.chooseContentCard("player", 0));
    else assert.ok(match.finishContentChoice("player"));
    assert.equal(match.contentChoice, null);
    assert.deepEqual(player.main, take ? [tail, duplicate] : [duplicate, tail, bunny]);
  }
});

test("collab eligibility checks both participants and Chat Ban only filters direct collab effects", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const group = rules.inspect(deck("IDOL-STL10"), cards).groups;
  const match = new BroadcastMatch(group, group, () => 0);
  match.phase = "main";
  const rin = match.slot("player", 2, 2);
  const rival = match.slot("enemy", 2, 2);
  const direct = { timing: "PreCollab", ref: "test.direct" };
  const rest = { timing: "Rest", ref: "test.rest" };
  rin.broadcast = rival.broadcast = cards.get("BRST-STL001");
  rin.guest = { side: "player", card: cards.get("CHTR-STR009"), appeared: 0 };
  rival.guest = { side: "enemy", card: { ...cards.get("CHTR-STR001"), effects: [direct, rest] }, appeared: 0 };
  match.players.player.viewers = 40000;
  assert.equal(match.canCollab("player", "player", rin, "enemy", rival), true);
  rival.guest.attackForbiddenUntil = match.turn;
  assert.equal(match.canCollab("player", "player", rin, "enemy", rival), false);
  assert.equal(match.canParticipateInCollab(rival, rin), false);
  assert.deepEqual(match.characterPublicTargets("player", rin), []);
  assert.equal(match.compassTargets("enemy", rival, "#타비").includes(rin), false);
  assert.deepEqual(match.fieldCharacterEffects(rival, "PreCollab"), [direct]);
  rival.guest.collabSilencedTurn = match.turn;
  assert.deepEqual(match.fieldCharacterEffects(rival, "PreCollab"), []);
  assert.deepEqual(match.fieldCharacterEffects(rival, "Rest"), [rest]);
  match.turn++;
  assert.deepEqual(match.fieldCharacterEffects(rival, "PreCollab"), [direct]);
  assert.equal(match.canParticipateInCollab(rival, rin), true);
});

test("Gao affects the broadcast owner while Bunny inversion includes the adjacent passive", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const group = rules.inspect(deck("IDOL-STL04"), cards).groups;
  const match = new BroadcastMatch(group, group, () => 0);
  const source = match.slot("player", 1, 1);
  const target = match.slot("player", 2, 1);
  source.broadcast = target.broadcast = cards.get("BRST-STL001");
  source.guest = { side: "enemy", card: cards.get("CHTR-STR006") };
  const actorViewers = match.prepGain("enemy");
  const ownerViewers = match.prepGain("player");
  source.guest.card = cards.get("CHTR-PST001");
  assert.equal(match.prepGain("enemy"), actorViewers);
  assert.equal(match.prepGain("player"), ownerViewers + 1000);
  target.guest = { side: "player", card: cards.get("CHTR-STR001") };
  const base = target.guest.card.tension;
  assert.equal(match.tension(target), base - 1);
  match.players.enemy.negativeInvert = { tag: "#뿡댕이", turn: match.turn };
  assert.equal(match.tension(target), base + 1);
});

test("Maid My Way transfers control on the caster's broadcast and restores it at turn end", async (t) => {
  const { root, call } = await connect(t);
  const a = await call(root, { data: { deck: openingDeck("IDOL-STL10", ["CNTS-STR017"]) }, status: 201 });
  const path = root + "/" + a.state.matchId;
  const b = await call(path + "/join", { data: { deck: openingDeck("IDOL-STL10", ["CHTR-PST005"]) } });
  const seats = { [a.state.selfId]: a, [b.state.selfId]: b };
  const get = (seat) => call(path, { token: seat.token });
  let state = b.state;
  async function act(seat, type, fields = {}, status = 200) {
    const result = await call(path + "/actions", { token: seat.token, data: { requestId: randomUUID(), version: state.version, type, ...fields }, status });
    if (status === 200) state = result.state;
  }
  while (state.phase === "setup") {
    const seat = seats[state.actorId];
    const { private: own } = await get(seat);
    await act(seat, "installBroadcast", { cardInstanceId: own.broadcasts[0].instanceId, slotId: own.installationSlots[0] });
  }
  const pass = () => act(seats[state.actorId], "finishAction");
  while (state.turn < 4) await pass();
  const participant = (snapshot, seat) => snapshot.participants.find(({ id }) => id === seat.state.selfId);
  const center = (snapshot, seat) => participant(snapshot, seat).slots.find(({ x, y }) => x === 2 && y === 2);
  state = await get(b);
  const character = state.private.hand.find(({ cardId }) => cardId === "CHTR-PST005");
  const rivalSlot = center(state, b).id;
  const ownSlot = center(state, a).id;
  await act(b, "appearFaceUp", { cardInstanceId: character.instanceId, slotId: rivalSlot });
  state = await get(a);
  const cardInstanceId = state.private.hand.find(({ cardId }) => cardId === "CNTS-STR017").instanceId;
  assert.ok(!state.private.contentActions.some((action) => action.cardInstanceId === cardInstanceId));
  await act(a, "useContent", { cardInstanceId, slotId: rivalSlot }, 422);
  while (state.turn < 5) await pass();
  await act(b, "move", { sourceSlotId: rivalSlot, slotId: ownSlot });
  state = await get(a);
  const viewers = participant(state, a).viewers;
  const before = center(state, a).character;
  assert.deepEqual(state.private.contentActions.filter((action) => action.cardInstanceId === cardInstanceId), [{ cardInstanceId, slotId: ownSlot }]);
  await act(a, "useContent", { cardInstanceId, slotId: ownSlot });
  for (const seat of [a, b]) {
    const snapshot = await get(seat);
    assert.deepEqual(center(snapshot, a).character, { ...before, controllerId: a.state.selfId });
    assert.equal(participant(snapshot, a).viewers, viewers - 8000);
    assert.ok(participant(snapshot, a).rest.some((card) => card.instanceId === cardInstanceId));
  }
  while (state.turn < 6) await pass();
  assert.deepEqual(center(await get(a), a).character, before);
  assert.deepEqual(center(await get(b), a).character, before);
});

test("A character retired under temporary control returns to its owner's rest zone", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const decks = rules.inspect(deck("IDOL-STL10"), cards).groups;
  const match = new BroadcastMatch(decks, decks, () => 0);
  match.phase = "main";
  match.players.player.viewers = 8000;
  match.players.player.hand = [cards.get("CNTS-STR017")];
  const target = match.slot("player", 2, 2);
  target.broadcast = cards.get("BRST-STL001");
  const character = cards.get("CHTR-PST005");
  target.guest = { card: character, side: "enemy", faceDown: true };
  assert.equal(match.useContent("player", 0, target), true);
  assert.equal(target.guest.side, "player");
  assert.equal(target.guest.faceDown, true);
  match.retire(target);
  assert.ok(match.players.enemy.rest.includes(character));
  assert.ok(!match.players.player.rest.includes(character));
});

test("Kumorin gives its caster the one randomly revealed card, with no other hand identities", async (t) => {
  const { root, call } = await connect(t);
  const a = await call(root, { data: { deck: openingDeck("IDOL-STL10", ["CNTS-STR011"]) }, status: 201 });
  const path = root + "/" + a.state.matchId;
  const b = await call(path + "/join", { data: { deck: deck("IDOL-STL04") } });
  const seats = { [a.state.selfId]: a, [b.state.selfId]: b };
  const get = (seat) => call(path, { token: seat.token });
  let state = b.state;
  async function act(seat, type, fields = {}) {
    const result = await call(path + "/actions", { token: seat.token, data: { requestId: randomUUID(), version: state.version, type, ...fields } });
    state = result.state;
  }
  while (state.phase === "setup") {
    const seat = seats[state.actorId];
    const { private: own } = await get(seat);
    await act(seat, "installBroadcast", { cardInstanceId: own.broadcasts[0].instanceId, slotId: own.installationSlots[0] });
  }
  while (state.turn < 4 || state.actorId !== a.state.selfId) await act(seats[state.actorId], "finishAction");
  const rivalHand = (await get(b)).private.hand;
  const selected = rivalHand.at(-1);
  state = await get(a);
  const kumorin = state.private.hand.find(({ cardId }) => cardId === "CNTS-STR011");
  await act(a, "useContent", { cardInstanceId: kumorin.instanceId });
  const reveal = state.handReveal;
  assert.deepEqual(reveal, { version: state.version, playerId: a.state.selfId, cardId: selected.cardId });
  assert.equal((await get(b)).handReveal, null);
  assert.ok(rivalHand.every(({ instanceId }) => !JSON.stringify(state.private).includes(instanceId)));
  if (state.contentSelectionPlayerId) {
    const defender = await get(b);
    await act(b, "acceptReaction", { slotId: defender.private.contentChoice.slots[0].id });
    assert.deepEqual((await get(a)).handReveal, reveal);
  }
});

test("Rico defends with Villain Alert and only the retired attacker can see search options", async () => {
  const { createMatchStore } = require("../server/matches.cjs");
  const fixtureIds = new Set(["BRST-STL008", "BRST-STL010", "CNTS-STR012", "CNTS-STR015"]);
  const fixtureCards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) =>
    [card.id, fixtureIds.has(card.id) ? { ...card, charm: ["Free"] } : card]));
  const store = createMatchStore(fixtureCards, () => 0.999);
  const ricoDeck = (lead) => {
    const idol = fixtureCards.get("IDOL-STL09");
    const pool = [...fixtureCards.values()].filter((card) =>
      ["Character", "Content"].includes(card.kind) && rules.compatible(card, idol));
    const preferred = [lead, "CNTS-STR018"];
    const main = [...preferred, ...pool.flatMap((card) =>
      Array(preferred.includes(card.id) ? 2 : 3).fill(card.id))].slice(0, 40);
    return [idol.id, ...["BRST-STL001", "BRST-STL008", "BRST-STL010"].flatMap((id) => Array(3).fill(id)), ...main];
  };
  const a = store.create(ricoDeck("CHTR-STR004"));
  const path = a.state.matchId;
  const b = store.join(path, ricoDeck("CHTR-STR011"));
  const seats = { [a.state.selfId]: a, [b.state.selfId]: b };
  const get = (seat) => store.state(path, seat.token);
  let state = b.state;
  const act = (seat, type, fields = {}, status = 200) => {
    const submit = () => store.act(path, seat.token, { requestId: randomUUID(), version: state.version, type, ...fields });
    if (status === 200) state = submit().state;
    else assert.throws(submit, { status });
  };
  while (state.phase === "setup") {
    const seat = seats[state.actorId];
    const own = (await get(seat)).private;
    const broadcast = own.broadcasts.find(({ cardId }) => cardId === "BRST-STL001") ?? own.broadcasts[0];
    await act(seat, "installBroadcast", { cardInstanceId: broadcast.instanceId, slotId: own.installationSlots[0] });
  }
  assert.deepEqual(state.participants.map(({ slots }) => slots.filter(({ broadcast }) => broadcast).length), [4, 4]);
  const center = (seat) => state.participants.find(({ id }) => id === seat.state.selfId).slots.find(({ x, y }) => x === 2 && y === 2).id;
  const finish = () => act(seats[state.actorId], "finishAction");
  const appear = async (seat, id) => {
    const { instanceId } = (await get(seat)).private.hand.find(({ cardId }) => cardId === id);
    await act(seat, "appearFaceUp", { cardInstanceId: instanceId, slotId: center(seat) });
    return instanceId;
  };
  while (state.turn < 4) await finish();
  const attacker = await appear(b, "CHTR-STR011");
  await appear(a, "CHTR-STR004");
  while (state.turn < 5) await finish();
  await act(b, "collab", { sourceSlotId: center(b), slotId: center(a) });
  assert.equal(state.contentSelectionPlayerId, a.state.selfId);
  assert.equal(state.contentSelectionKind, "preCollab");
  assert.equal(state.private.contentChoice, null);
  const defender = await get(a);
  const alert = defender.private.contentChoice.cards.find(({ cardId }) => cardId === "CNTS-STR018");
  assert.ok(alert);
  const defenderViewers = (snapshot) => snapshot.participants.find(({ id }) => id === a.state.selfId).viewers;
  const beforeCost = defenderViewers(defender);
  await act(b, "chooseContentCard", { cardInstanceId: alert.instanceId }, 409);
  await act(a, "chooseContentCard", { cardInstanceId: alert.instanceId });
  assert.equal(defenderViewers(state), beforeCost - 20000);
  assert.deepEqual(state.lastCollab.timeline.map(({ kind }) => kind), ["effect", "retire"]);
  assert.equal(state.lastCollab.timeline[0].cardId, "CNTS-STR018");
  assert.equal(state.contentSelectionPlayerId, b.state.selfId);
  assert.equal(state.private.contentChoice, null);
  const search = (await get(b)).private.contentChoice;
  const retired = search.cards.findIndex(({ instanceId }) => instanceId === attacker);
  assert.equal(search.sources[retired], "rest");
  await act(b, "chooseContentCard", { cardInstanceId: attacker });
  assert.ok(state.private.hand.some(({ instanceId }) => instanceId === attacker));
  assert.equal(state.contentSelectionPlayerId, null);
  assert.equal(state.actorId, a.state.selfId);
});

test("Rico searches one card with both tags per turn and can choose a deck copy", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const group = { Idol: [cards.get("IDOL-STL09")], Main: [], Broadcast: [] };
  const match = new BroadcastMatch(group, group);
  const rico = cards.get("CHTR-STR011");
  const player = match.players.player;
  const slot = match.slot("player", 2, 2);
  slot.broadcast = cards.get("BRST-STL001");
  const retire = () => {
    slot.guest = { card: rico, side: "player" };
    match.retire(slot);
    match.nextSearch();
  };
  player.main = [rico, { ...rico, hashtags: ["#리코"] }];
  retire();
  assert.deepEqual(match.contentChoice.sources, ["main", "rest"]);
  assert.equal(match.chooseContentCard("enemy", 0), false);
  assert.equal(match.chooseContentCard("player", 0), true);
  assert.equal(player.main.length, 1);
  assert.equal(player.rest.length, 1);
  retire();
  assert.equal(match.contentChoice, null);
  match.turn++;
  retire();
  assert.deepEqual(match.contentChoice.sources, ["rest", "rest", "rest"]);
});

test("online Explorer Tabi keeps its action and selectable second step across snapshots", async (t) => {
  const { root, call } = await connect(t);
  const a = await call(root, { data: { deck: openingDeck("IDOL-STL04", ["CHTR-STR001"]) }, status: 201 });
  const path = root + "/" + a.state.matchId;
  const b = await call(path + "/join", { data: { deck: deck("IDOL-STL10") } });
  const seats = { [a.state.selfId]: a, [b.state.selfId]: b };
  const get = (seat) => call(path, { token: seat.token });
  let state = b.state;
  const act = async (seat, type, fields = {}) => {
    state = (await call(path + "/actions", { token: seat.token,
      data: { requestId: randomUUID(), version: state.version, type, ...fields } })).state;
  };
  while (state.phase === "setup") {
    const seat = seats[state.actorId];
    const own = (await get(seat)).private;
    const broadcast = own.broadcasts.find(({ cardId }) => cardId === "BRST-STL001") ?? own.broadcasts[0];
    await act(seat, "installBroadcast", { cardInstanceId: broadcast.instanceId, slotId: own.installationSlots[0] });
  }
  const own = state.participants.find(({ id }) => id === a.state.selfId);
  const [left, center, right] = [1, 2, 3].map((x) => own.slots.find((slot) => slot.x === x && slot.y === 2).id);
  const finish = () => act(seats[state.actorId], "finishAction");
  while (state.turn < 4 || state.actorId !== a.state.selfId) await finish();
  const picked = (await get(a)).private.hand.find(({ cardId }) => cardId === "CHTR-STR001");
  await act(a, "appearFaceUp", { cardInstanceId: picked.instanceId, slotId: left });
  while (state.turn < 5 || state.actorId !== a.state.selfId) await finish();
  await act(a, "move", { sourceSlotId: left, slotId: center });
  assert.equal(state.actorId, a.state.selfId);
  const resumed = await get(a);
  assert.equal(resumed.private.extraMoveSlotId, center);
  assert.ok(resumed.private.movement.some(({ sourceSlotId, slotId }) => sourceSlotId === center && slotId === right));
  assert.equal((await get(b)).private.extraMoveSlotId, null);
  await act(a, "move", { sourceSlotId: center, slotId: right });
  assert.equal(state.actorId, b.state.selfId);
  assert.equal(state.private.extraMoveSlotId, null);
});

test("retiring Bunny Martyr exposes its viewer bonus in or outside collab", () => {
  const BroadcastMatch = require("../dist/battle-engine.js");
  const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
  const group = rules.inspect(deck("IDOL-STL04"), cards).groups;
  const match = new BroadcastMatch(group, group);
  const slot = match.slot("player", 2, 2);
  slot.broadcast = cards.get("BRST-STL001");
  const bunny = cards.get("CHTR-PST003");
  slot.guest = { side: "player", card: bunny };
  match.retire(slot);
  assert.deepEqual(match.restViewerEffects, [{ side: "player", cardId: bunny.id, viewerDelta: 5000, id: 1 }]);
  const timeline = [];
  slot.guest = { side: "player", card: bunny };
  match.retire(slot, timeline, 0);
  assert.equal(match.players.player.viewers, 10000);
  assert.deepEqual(timeline, [{ side: "player", cardId: bunny.id, viewerDelta: 5000, index: 0, kind: "effect", timing: "rest" }]);
});

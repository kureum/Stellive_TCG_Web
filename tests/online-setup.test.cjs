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

test("two independent HTTP sessions share setup without receiving each other's private state", async (t) => {
  const server = createMatchServer().listen(0, "127.0.0.1");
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
  assert.match(await (await fetch(base + "/online/")).text(), /온라인 방송 설치 검수/);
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
});

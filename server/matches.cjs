"use strict";

const { randomBytes, randomInt, randomUUID } = require("node:crypto");
const BroadcastMatch = require("../dist/battle-engine.js");
const deckRules = require("../dist/deck-rules.js");

class MatchError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

function createMatchStore(cards) {
  const rooms = new Map();
  const fail = (status, code) => { throw new MatchError(status, code); };
  const newSeat = (side, ids) => {
    if (!Array.isArray(ids) || ids.length !== 50) fail(400, "invalid_deck");
    const { groups, error } = deckRules.inspect(ids, cards);
    if (error) fail(400, "invalid_deck");
    const id = randomUUID();
    const deck = Object.fromEntries(Object.entries(groups).map(([group, list]) => [
      group, list.map((card) => ({ ...card, instanceId: randomUUID(), ownerId: id })),
    ]));
    return { id, side, deck, token: randomBytes(32).toString("base64url"), requests: new Map() };
  };
  const roomFor = (id) => rooms.get(id) ?? fail(404, "match_not_found");
  function authenticate(room, token) {
    return room.seats.find((seat) => token && seat.token === token) ?? fail(401, "invalid_session");
  }
  const cardView = (card) => card && { cardId: card.id, instanceId: card.instanceId, ownerId: card.ownerId };
  const slotId = (seat, slot) => `${seat.id}:${slot.x}:${slot.y}`;

  function snapshot(room, seat) {
    const match = room.match;
    const own = match?.players[seat.side];
    const participants = room.seats.map((other) => {
      const state = match?.players[other.side];
      return {
        id: other.id,
        idol: cardView(other.deck.Idol[0]),
        viewers: state?.viewers ?? 0,
        handCount: state?.hand.length ?? 0,
        deckCount: state?.main.length ?? 0,
        broadcastDeckCount: state?.broadcasts.length ?? other.deck.Broadcast.length,
        slots: state?.slots.map((slot) => ({
          id: slotId(other, slot), x: slot.x, y: slot.y, broadcast: cardView(slot.broadcast),
        })) ?? [],
      };
    });
    return {
      matchId: room.id, version: room.version, selfId: seat.id,
      phase: match?.phase ?? "waiting", turn: match?.turn ?? null,
      actorId: match ? room.seats.find((other) => other.side === match.actor).id : null,
      participants,
      private: {
        hand: own?.hand.map(cardView) ?? [],
        broadcasts: own?.broadcasts.map(cardView) ?? [],
        installationSlots: own?.slots.filter((slot) => match.canInstall(seat.side, slot)).map((slot) => slotId(seat, slot)) ?? [],
      },
    };
  }

  function create(ids) {
    const seat = newSeat("player", ids);
    const room = { id: randomBytes(9).toString("base64url"), version: 0, seats: [seat], match: null };
    rooms.set(room.id, room);
    return { token: seat.token, state: snapshot(room, seat) };
  }
  function join(id, ids) {
    const room = roomFor(id);
    if (room.seats.length !== 1) fail(409, "match_full");
    const seat = newSeat("enemy", ids);
    room.match = new BroadcastMatch(room.seats[0].deck, seat.deck, () => randomInt(2 ** 32) / 2 ** 32);
    room.seats.push(seat);
    room.version++;
    return { token: seat.token, state: snapshot(room, seat) };
  }
  function state(id, token) {
    const room = roomFor(id);
    return snapshot(room, authenticate(room, token));
  }
  function act(id, token, command) {
    const room = roomFor(id);
    const seat = authenticate(room, token);
    const { requestId, version, type, cardInstanceId, slotId: targetId } = command ?? {};
    if (typeof requestId !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(requestId) ||
        !Number.isSafeInteger(version) || version < 0 || type !== "installBroadcast" ||
        typeof cardInstanceId !== "string" || typeof targetId !== "string") fail(400, "invalid_command");
    const signature = JSON.stringify([version, type, cardInstanceId, targetId]);
    const replay = seat.requests.get(requestId);
    if (replay) {
      if (replay.signature !== signature) fail(409, "request_id_reused");
      return { appliedVersion: replay.version, state: snapshot(room, seat) };
    }
    if (version !== room.version) fail(409, "stale_version");
    const match = room.match;
    if (!match || match.phase !== "setup" || match.actor !== seat.side) fail(409, "action_not_allowed");
    const own = match.players[seat.side];
    const slot = own.slots.find((candidate) => slotId(seat, candidate) === targetId);
    const index = own.broadcasts.findIndex((card) => card.instanceId === cardInstanceId);
    if (!slot || index < 0 || !match.install(seat.side, slot, index)) fail(422, "illegal_installation");
    room.version++;
    seat.requests.set(requestId, { signature, version: room.version });
    return { appliedVersion: room.version, state: snapshot(room, seat) };
  }
  return { create, join, state, act };
}

module.exports = { createMatchStore, MatchError };

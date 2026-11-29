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

function createMatchStore(cards, random = () => randomInt(2 ** 32) / 2 ** 32) {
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
          character: !slot.guest ? null : slot.guest.faceDown ? { faceDown: true } : {
            ...cardView(slot.guest.card), faceDown: false, hp: match.hp(slot), tension: match.tension(slot),
          },
        })) ?? [],
      };
    });
    return {
      matchId: room.id, version: room.version, selfId: seat.id,
      phase: match?.phase ?? "waiting", turn: match?.turn ?? null,
      actorId: match ? room.seats.find((other) => other.side === match.actor).id : null,
      winnerId: match?.winner ? room.seats.find((other) => other.side === match.winner).id : null,
      participants,
      private: {
        hand: own?.hand.map(cardView) ?? [],
        faceDown: own?.slots.filter((slot) => slot.guest?.faceDown).map((slot) => ({
          slotId: slotId(seat, slot), card: cardView(slot.guest.card),
        })) ?? [],
        finishAction: match?.phase === "main" && match.actor === seat.side && !match.afterCollab && !match.contentChoice
          ? (match.usedAction ? "end" : "pass") : null,
        appearances: own?.hand.flatMap((card, index) => own.slots.flatMap((slot) =>
          [false, true].filter((faceDown) => !match.appearError(seat.side, index, slot, faceDown)).map((faceDown) => ({
            cardInstanceId: card.instanceId, slotId: slotId(seat, slot), faceDown,
          }))
        )) ?? [],
        flipSlots: own?.slots.filter((slot) => !match.flipError(seat.side, slot)).map((slot) => slotId(seat, slot)) ?? [],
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
    room.match = new BroadcastMatch(room.seats[0].deck, seat.deck, random);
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
    const usesCard = ["installBroadcast", "appearFaceUp", "appearFaceDown"].includes(type);
    const usesSlot = usesCard || type === "flipAppearance";
    if (typeof requestId !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(requestId) ||
        !Number.isSafeInteger(version) || version < 0 ||
        (!usesSlot && type !== "finishAction") || (usesCard ? typeof cardInstanceId !== "string" : cardInstanceId !== undefined) ||
        (usesSlot ? typeof targetId !== "string" : targetId !== undefined)) fail(400, "invalid_command");
    const signature = JSON.stringify([version, type, cardInstanceId, targetId]);
    const replay = seat.requests.get(requestId);
    if (replay) {
      if (replay.signature !== signature) fail(409, "request_id_reused");
      return { appliedVersion: replay.version, state: snapshot(room, seat) };
    }
    if (version !== room.version) fail(409, "stale_version");
    const match = room.match;
    const phase = type === "installBroadcast" ? "setup" : "main";
    if (!match || match.phase !== phase || match.actor !== seat.side) fail(409, "action_not_allowed");
    const own = match.players[seat.side];
    const slot = own.slots.find((candidate) => slotId(seat, candidate) === targetId);
    if (type === "installBroadcast") {
      const index = own.broadcasts.findIndex((card) => card.instanceId === cardInstanceId);
      if (!slot || index < 0 || !match.install(seat.side, slot, index)) fail(422, "illegal_installation");
    } else if (type === "finishAction") {
      if (!match.finishAction(seat.side)) fail(422, "illegal_action");
    } else if (type === "flipAppearance") {
      if (!slot || !match.flip(seat.side, slot)) fail(422, "illegal_appearance");
    } else {
      const index = own.hand.findIndex((card) => card.instanceId === cardInstanceId);
      if (!slot || index < 0 || !match.appear(seat.side, index, slot, type === "appearFaceDown")) {
        fail(422, "illegal_appearance");
      }
    }
    room.version++;
    seat.requests.set(requestId, { signature, version: room.version });
    return { appliedVersion: room.version, state: snapshot(room, seat) };
  }
  return { create, join, state, act };
}

module.exports = { createMatchStore, MatchError };

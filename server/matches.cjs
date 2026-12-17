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

const HEARTBEAT_TIMEOUT_MS = 8_000;
const RECONNECT_GRACE_MS = 60_000;

function createMatchStore(cards, random = () => randomInt(2 ** 32) / 2 ** 32, now = Date.now) {
  const rooms = new Map();
  const cardIdByName = new Map([...cards.values()].map(({ id, name }) => [name, id]));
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
  function authenticate(room, token, uid) {
    return room.seats.find((seat) => token && seat.token === token && seat.uid === uid) ?? fail(401, "invalid_session");
  }
  const cardView = (card) => card && { cardId: card.id, instanceId: card.instanceId, ownerId: card.ownerId };
  const slotId = (seat, slot) => `${seat.id}:${slot.x}:${slot.y}`;

  function board(room) {
    return room.seats.flatMap((seat) => room.match.players[seat.side].slots.map((slot) => ({
      id: slotId(seat, slot), side: seat.side, slot,
    })));
  }

  function followupCards(match, side) {
    return match.players[side].hand.filter((_, index) => match.collabContent(side, index));
  }

  function advanceCollab(room) {
    const match = room.match;
    while (room.followup.length) {
      if (followupCards(match, room.followup[0]).length) return;
      room.followup.shift();
    }
    match.closeCollab();
  }

  function active(room) {
    return room.match && !room.result && room.match.phase !== "finished";
  }

  function finish(room, winnerId, reason) {
    room.result = { winnerId, reason };
    room.followup = [];
    room.disconnected = [];
  }

  function updatePresence(room, returningSeat) {
    if (!active(room)) return;
    const time = now();
    const missed = room.seats.map((seat) => ({
      playerId: seat.id, deadline: seat.lastSeen + HEARTBEAT_TIMEOUT_MS + RECONNECT_GRACE_MS,
    })).filter(({ deadline }) => time >= deadline - RECONNECT_GRACE_MS);
    const expired = missed.filter(({ deadline }) => time >= deadline).sort((a, b) => a.deadline - b.deadline);
    if (expired.length) {
      const loser = expired[0];
      const tied = expired[1]?.deadline === loser.deadline;
      finish(room, tied ? null : room.seats.find((seat) => seat.id !== loser.playerId).id, "disconnect");
      room.version++;
      return;
    }
    if (returningSeat) returningSeat.lastSeen = time;
    const disconnected = missed.filter(({ playerId }) => playerId !== returningSeat?.id);
    if (JSON.stringify(disconnected) !== JSON.stringify(room.disconnected)) {
      room.disconnected = disconnected;
      room.version++;
    }
  }

  function sweep() {
    for (const room of rooms.values()) updatePresence(room);
  }

  function snapshot(room, seat) {
    const match = room.match;
    const own = match?.players[seat.side];
    const playable = active(room) && room.disconnected.length === 0;
    const slots = playable && match.actionReady(seat.side) ? board(room) : [];
    const movementSlots = playable && match.extraMove && match.actor === seat.side ? board(room) : slots;
    const choice = active(room) ? match.contentChoice : null;
    let ownChoice = null;
    if (playable && choice?.side === seat.side) {
      ownChoice = { kind: choice.kind, remaining: choice.remaining, cards: match.contentCandidates(seat.side).map(cardView) };
      if (choice.kind === "compassMove") ownChoice.sourceSlotId = board(room).find(({ slot }) => slot === choice.source)?.id;
      if (choice.sources) ownChoice.sources = choice.sources;
      ownChoice.slots = match.choiceSlots(seat.side).map((slot) => {
        const { id, side } = board(room).find((position) => position.slot === slot);
        return { id, x: slot.x, y: slot.y, own: side === seat.side };
      });
      if (choice.kind === "peek") {
        ownChoice.revealed = choice.revealed.map(cardView);
        ownChoice.cost = choice.cost;
        ownChoice.shuffleRemainder = choice.shuffleRemainder;
      }
      if (choice.kind === "forcedFlip" || choice.kind === "forcedSummon") {
        ownChoice.cost = choice.cost;
        ownChoice.card = cardView(choice.card ?? choice.slot.guest.card);
        ownChoice.slots = choice.slots?.map((slot) => ({ id: slotId(seat, slot), x: slot.x, y: slot.y })) ?? [];
      }
    }
    const selectionSide = room.followup?.[0];
    const participantId = (side) => room.seats.find((other) => other.side === side)?.id;
    const participants = room.seats.map((other) => {
      const state = match?.players[other.side];
      return {
        id: other.id,
        idol: cardView(other.deck.Idol[0]),
        viewers: state?.viewers ?? 0,
        handCount: state?.hand.length ?? 0,
        deckCount: state?.main.length ?? 0,
        broadcastDeckCount: state?.broadcasts.length ?? other.deck.Broadcast.length,
        rest: state?.rest.map(cardView) ?? [],
        slots: state?.slots.map((slot) => ({
          id: slotId(other, slot), x: slot.x, y: slot.y, broadcastLocked: match.broadcastLocked(slot), broadcast: cardView(slot.broadcast),
          character: !slot.guest ? null : slot.guest.faceDown ? { faceDown: true } : {
            ...cardView(slot.guest.card), faceDown: false, hp: match.hp(slot), maxHp: match.maxHp(slot), tension: match.tension(slot),
            controllerId: participantId(slot.guest.side), collabSilenced: match.collabSilenced(slot),
          },
          content: slot.content ? { ...cardView(slot.content.card), controllerId: participantId(slot.content.side) } : null,
        })) ?? [],
      };
    });
    return {
      matchId: room.id, version: room.version, selfId: seat.id,
      phase: room.result ? "finished" : (match?.phase ?? "waiting"), turn: match?.turn ?? null,
      actorId: match ? room.seats.find((other) => other.side === match.actor).id : null,
      winnerId: room.result ? room.result.winnerId : (match?.winner ? room.seats.find((other) => other.side === match.winner).id : null),
      endReason: room.result?.reason ?? (match?.phase === "finished" ? "viewers" : null),
      disconnected: room.disconnected,
      serverTime: now(),
      participants, lastMove: room.lastMove ?? null, lastCollab: room.lastCollab ?? null,
      selectionPlayerId: room.seats.find((candidate) => candidate.side === selectionSide)?.id ?? null,
      lastReaction: room.lastReaction ?? null,
      restViewerEffects: match?.restViewerEffects.map(({ side, ...event }) => ({ ...event, playerId: participantId(side) })) ?? [],
      handReveal: room.handReveal?.playerId === seat.id ? room.handReveal : null,
      publicReveal: room.publicReveal ? { ...room.publicReveal, pending: Boolean(choice?.publicReveal) } : null,
      history: room.history ?? [],
      contentSelectionKind: choice?.kind ?? null,
      contentSelectionPlayerId: choice ? participantId(choice.side) : null,
      private: {
        contentChoice: ownChoice,
        detailReasons: playable ? {
          lastFaceDownTurn: own.lastFaceDownTurn,
          idol: match.effectError(seat.side, null, null),
          hand: own.hand.map((card, index) => card.kind === "Content" ? match.contentError(seat.side, index) : null),
          slots: Object.fromEntries(board(room).filter(({ slot }) => slot.guest?.side === seat.side).map(({ id, slot }) => [id, {
            effect: slot.guest.faceDown ? match.flipError(seat.side, slot) :
              slot.guest.activeUsedTurn === match.turn ? "이번 턴에 효과를 이미 사용했습니다." : match.effectError(seat.side, slot),
            movement: slot.guest.faceDown ? "" : match.movementReason(seat.side, slot),
          }])),
        } : null,
        contentActions: slots.length ? own.hand.flatMap((card, index) => {
          if (card.kind !== "Content") return [];
          const targeted = card.contentType === "Lasting" || ["content.takeControlOnOwnBroadcast", "content.forceOpponentFlipOrSack", "content.silenceCharacterCollabThisTurn", "content.moveOwnCharToEmptyOrBattleIfTagged"].includes(card.effects?.[0]?.ref);
          const targets = targeted ? slots : [null];
          return targets.flatMap((target) => match.contentError(seat.side, index, target?.slot)
            ? [] : [{ cardInstanceId: card.instanceId, slotId: target?.id ?? null }]);
        }) : [],
        characterEffects: slots.filter(({ slot }) => match.canUseCharacterEffect(seat.side, slot)).map(({ id }) => id),
        characterTargets: slots.flatMap(({ id, slot }) => match.characterPublicTargets(seat.side, slot)
          .map((target) => ({ sourceSlotId: id, slotId: slots.find((entry) => entry.slot === target).id }))),
        effectActions: (slots.length && !match.effectError(seat.side, null, null) ? [{ sourceSlotId: null, slotId: null }] : []).concat(slots.flatMap((target) => match.effectError(seat.side, null, target.slot)
          ? [] : [{ sourceSlotId: null, slotId: target.id }])),
        hand: own?.hand.map(cardView) ?? [],
        movement: movementSlots.filter(({ slot }) => slot.guest?.side === seat.side).flatMap((from) => movementSlots.flatMap((to) => {
          if (match.canMove(seat.side, from.side, from.slot, to.side, to.slot)) {
            return { sourceSlotId: from.id, slotId: to.id, type: "move" };
          }
          if (match.canCollab(seat.side, from.side, from.slot, to.side, to.slot)) {
            return { sourceSlotId: from.id, slotId: to.id, type: "collab" };
          }
          return [];
        })),
        collabChoices: playable && selectionSide === seat.side ? followupCards(match, seat.side).map(cardView) : [],

        faceDown: match ? board(room).filter(({ slot }) => slot.guest?.faceDown && slot.guest.side === seat.side).map(({ id, slot }) => ({
          slotId: id, card: cardView(slot.guest.card),
        })) : [],
        extraMoveSlotId: playable && match.actor === seat.side
          ? movementSlots.find(({ slot }) => slot === match.extraMove)?.id ?? null : null,
        finishAction: playable && match.phase === "main" && match.actor === seat.side && !match.afterCollab && !match.contentChoice
          ? (match.usedAction ? "end" : "pass") : null,
        appearances: playable ? own.hand.flatMap((card, index) => own.slots.flatMap((slot) =>
          [false, true].filter((faceDown) => !match.appearError(seat.side, index, slot, faceDown)).map((faceDown) => ({
            cardInstanceId: card.instanceId, slotId: slotId(seat, slot), faceDown,
          }))
        )) : [],
        flipSlots: playable ? own.slots.filter((slot) => !match.flipError(seat.side, slot)).map((slot) => slotId(seat, slot)) : [],
        broadcasts: own?.broadcasts.map(cardView) ?? [],
        installationSlots: playable ? own.slots.filter((slot) => match.canInstall(seat.side, slot)).map((slot) => slotId(seat, slot)) : [],
      },
    };
  }

  function create(ids, uid) {
    const seat = newSeat("player", ids);
    seat.uid = uid;
    const room = { id: randomBytes(9).toString("base64url"), version: 0, seats: [seat], match: null, disconnected: [] };
    rooms.set(room.id, room);
    return { token: seat.token, state: snapshot(room, seat) };
  }
  function join(id, ids, uid) {
    const room = roomFor(id);
    if (room.seats.length !== 1) fail(409, "match_full");
    const seat = newSeat("enemy", ids);
    seat.uid = uid;
    room.match = new BroadcastMatch(room.seats[0].deck, seat.deck, random);
    room.seats.push(seat);
    const time = now();
    for (const participant of room.seats) participant.lastSeen = time;
    room.version++;
    return { token: seat.token, state: snapshot(room, seat) };
  }
  function state(id, token, uid) {
    const room = roomFor(id);
    const seat = authenticate(room, token, uid);
    updatePresence(room, seat);
    return snapshot(room, seat);
  }
  function act(id, token, command, uid) {
    const room = roomFor(id);
    const seat = authenticate(room, token, uid);
    updatePresence(room, seat);
    const { requestId, version, type, cardInstanceId, slotId: targetId, sourceSlotId } = command ?? {};
    const usesCard = ["installBroadcast", "appearFaceUp", "appearFaceDown", "useCollabContent", "useContent", "chooseContentCard"].includes(type);
    const movement = type === "move" || type === "collab";
    const usesSource = movement || type === "useCharacterEffect";
    const usesSlot = ["installBroadcast", "appearFaceUp", "appearFaceDown", "flipAppearance"].includes(type) || movement || type === "chooseEffectSlot";
    const surrender = type === "surrender";
    const followup = type === "useCollabContent" || type === "skipCollabContent";
    const reaction = type === "acceptReaction" || type === "declineReaction";
    const contentSelection = type === "chooseContentCard" || type === "finishContentChoice" || type === "chooseEffectSlot" || reaction;
    const optionalID = (value) => value === undefined || typeof value === "string";
    if (typeof requestId !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(requestId) ||
        !Number.isSafeInteger(version) || version < 0 ||
        (!usesSlot && !usesSource && !followup && !contentSelection && !surrender && type !== "finishAction" && type !== "useContent" && type !== "useEffect") ||
        (usesCard ? typeof cardInstanceId !== "string" : cardInstanceId !== undefined) ||
        (usesSlot ? typeof targetId !== "string" : !optionalID(targetId) || (targetId !== undefined && type !== "useContent" && type !== "acceptReaction" && type !== "useCharacterEffect" && type !== "useEffect")) ||
        (usesSource ? typeof sourceSlotId !== "string" : sourceSlotId !== undefined)) {
      fail(400, "invalid_command");
    }
    const signature = JSON.stringify([version, type, cardInstanceId, targetId, sourceSlotId]);
    const replay = seat.requests.get(requestId);
    if (replay) {
      if (replay.signature !== signature) fail(409, "request_id_reused");
      return { appliedVersion: replay.version, state: snapshot(room, seat) };
    }
    if (version !== room.version) fail(409, "stale_version");
    if (!active(room)) fail(409, "action_not_allowed");
    if (surrender) {
      finish(room, room.seats.find((other) => other !== seat).id, "surrender");
      room.history = [{ text: "플레이어 " + (room.seats.indexOf(seat) + 1) + " 항복", turn: room.match.turn }, ...(room.history ?? [])].slice(0, 100);
    } else {
      if (room.disconnected.length) fail(409, "match_paused");
      const match = room.match;
      const oldLogLength = match.log.length;
      const oldReaction = room.lastReaction;
      const faceDown = type === "appearFaceDown";
      const effectCard = type === "useContent" ? match.players[seat.side].hand.find((card) => card.instanceId === cardInstanceId)
        : type === "useCharacterEffect" ? board(room).find(({ id }) => id === sourceSlotId)?.slot.guest?.card
        : type === "useEffect" ? match.players[seat.side].idol : null;
      const beforeStats = effectCard ? publicCharacterStats(match) : null;
      const oldCollab = room.lastCollab;
      const oldTimelineLength = oldCollab?.timeline.length ?? 0;
      const oldViewerEffect = match.restViewerEffects.at(-1)?.id ?? 0;
      play(room, seat, { type, targetId, sourceSlotId, cardInstanceId, followup, movement, contentSelection });
      match.completeAction();
      recordHistory(room, match.log.length - oldLogLength, oldCollab, oldTimelineLength, oldViewerEffect, {
        faceDown: faceDown ? room.seats.indexOf(seat) + 1 : null, oldReaction, beforeStats, effectCard,
      });
    }
    room.version++;
    seat.requests.set(requestId, { signature, version: room.version });
    return { appliedVersion: room.version, state: snapshot(room, seat) };
  }

  function publicCharacterStats(match) {
    return new Map(match.allSlots().flatMap((slot) => slot.guest?.faceDown === false
      ? [[slot.guest, { hp: match.hp(slot), tension: match.tension(slot) }]] : []));
  }

  function statChanges(before, after) {
    return [["hp", "체력"], ["tension", "텐션"]].flatMap(([key, name]) =>
      Number.isFinite(after?.[key]) && before[key] !== after[key]
        ? [name + " " + before[key] + " → " + after[key]] : []);
  }

  function recordHistory(room, logCount, oldCollab, oldTimelineLength, oldViewerEffect, { faceDown, oldReaction, beforeStats, effectCard }) {
    const match = room.match;
    const entries = [];
    const add = (text, cardId = null) => entries.push({ text, cardId, turn: match.turn });
    const signed = (delta) => (delta < 0 ? "−" : "+") + Math.abs(delta).toLocaleString("ko-KR");
    // Publish only engine messages whose wording and card identities describe public actions.
    const publicCard = /^‘([^’]+)’ (?:앞면 출연|플립 출연|이동 ·|· \d+장 드로우\.$|설치\.$|사용\.$|효과 ·|휴식 존에서 출연|손패에서 휴식 존으로 이동|휴식 존에서 덱으로 복귀)/;
    if (faceDown) add("플레이어 " + faceDown + " 뒷면 출연");
    for (const message of match.log.slice(0, logCount).reverse()) {
      const name = message.match(publicCard)?.[1] ?? message.match(/방송 슬롯 .*에 ‘([^’]+)’ 설치\.$/)?.[1];
      if (name) {
        add(message.replace(/^(?:내|상대) 방송 슬롯/, "방송 슬롯"), cardIdByName.get(name));
      } else if (/^\d+턴 준비 단계|^방송 설치가 끝났습니다/.test(message)) {
        add(message);
      } else if (/^(?:내|상대) 패스/.test(message)) {
        const side = message.startsWith("내 ") ? "player" : "enemy";
        add(message.replace(/^(?:내|상대)/, "플레이어 " + (room.seats.findIndex((other) => other.side === side) + 1)));
      }
    }
    for (const event of match.restViewerEffects.filter(({ id }) => id > oldViewerEffect)) {
      add("퇴장 → 시청자 " + signed(event.viewerDelta), event.cardId);
    }
    const reaction = room.lastReaction;
    if (reaction && reaction !== oldReaction && reaction.outcome !== "revealed") {
      add(reaction.outcome === "appeared" ? "앞면 출연" : "휴식 존으로 이동", reaction.cardId);
    }
    const collab = room.lastCollab;
    if (effectCard && collab === oldCollab) {
      for (const [guest, stats] of publicCharacterStats(match)) {
        const before = beforeStats.get(guest);
        const changes = before ? statChanges(before, stats) : [];
        if (changes.length) add("사용 → " + guest.card.name + " " + changes.join(" · "), effectCard.id);
      }
    }
    if (collab && (collab !== oldCollab || collab.timeline.length > oldTimelineLength)) {
      const stats = collab.initial.map((entry) => ({ ...entry }));
      collab.timeline.forEach((event, index) => {
        const before = stats[event.index];
        const changes = statChanges(before, event.stats);
        Object.assign(before, event.stats);
        if (collab === oldCollab && index < oldTimelineLength) return;
        if (Number.isFinite(event.viewerDelta)) add("퇴장 → 시청자 " + signed(event.viewerDelta), event.cardId);
        else if (event.kind === "retire") add("퇴장", collab.cards[event.index].cardId);
        else if (event.kind === "hit") add((event.index === 1 ? "선공 공격" : "반격") + (changes.length ? " · " + changes.join(" · ") : ""), collab.cards[event.index].cardId);
        else if (event.kind === "effect") add(({ pre: "합방 전 발동", post: "사용", rest: "퇴장 효과" }[event.timing] ?? "효과 발동") +
          (changes.length ? " → " + changes.join(" · ") : ""), event.cardId);
      });
    }
    if (match.winner) {
      add("플레이어 " + (room.seats.findIndex((seat) => seat.side === match.winner) + 1) + " 승리 · 시청자 100,000명 달성");
    }
    room.history = [...entries.reverse(), ...(room.history ?? [])].slice(0, 100);
  }

  function publishCollab(room, result, sourceSlotId, slotId) {
    room.lastCollab = {
      version: room.version + 1, sourceSlotId, slotId, cards: result.cards.map(cardView),
      before: result.before, tension: result.tension, after: result.after,
      defeated: result.defeated, counter: result.counter, initial: result.initial, timeline: result.timeline,
    };
    room.followup = result.participants.filter((_, index) => !result.defeated[index]).map((guest) => guest.side);
    advanceCollab(room);
  }

  function play(room, seat, { type, targetId, sourceSlotId, cardInstanceId, followup, movement, contentSelection }) {
    const match = room.match;
    const phase = type === "installBroadcast" ? "setup" : "main";
    const authorized = followup ? room.followup?.[0] === seat.side
      : contentSelection ? match.contentChoice?.side === seat.side
      : match.actor === seat.side && !match.afterCollab && !match.contentChoice;
    if (match.phase !== phase || !authorized) {
      fail(409, "action_not_allowed");
    }
    const previousCollab = match.afterCollab;
    const previousReaction = match.lastReaction;
    const previousHandReveal = match.handReveal;
    const previousReveal = match.publicReveal;
    const own = match.players[seat.side];
    const slot = own.slots.find((candidate) => slotId(seat, candidate) === targetId);
    if (movement) {
      const slots = board(room);
      const from = slots.find((candidate) => candidate.id === sourceSlotId);
      const to = slots.find((candidate) => candidate.id === targetId);
      if (!from || !to) fail(422, "illegal_movement");
      if (type === "move") {
        if (!match.move(seat.side, from.side, from.slot, to.side, to.slot)) fail(422, "illegal_movement");
        room.lastMove = { version: room.version + 1, sourceSlotId, slotId: targetId };
      } else {
        const result = match.collab(seat.side, from.side, from.slot, to.side, to.slot);
        if (!result && match.contentChoice?.kind !== "preCollab") fail(422, "illegal_collab");
      }
    } else if (followup) {
      if (type === "useCollabContent") {
        const index = own.hand.findIndex((card) => card.instanceId === cardInstanceId);
        if (index < 0 || !match.useCollabContent(seat.side, index)) fail(422, "illegal_collab_content");
      } else {
        room.followup.shift();
      }
      if (match.afterCollab === previousCollab) advanceCollab(room);
      else room.followup = [];
    } else if (type === "useContent") {
      const index = own.hand.findIndex((card) => card.instanceId === cardInstanceId);
      const card = own.hand[index];
      const ref = card?.effects?.[0]?.ref;
      const anyPlatform = ["content.takeControlOnOwnBroadcast", "content.forceOpponentFlipOrSack", "content.lockBroadcastIdNoMoveNoKOUntilNextEnd", "content.silenceCharacterCollabThisTurn", "content.moveOwnCharToEmptyOrBattleIfTagged"].includes(ref);
      const target = anyPlatform ? board(room).find(({ id }) => id === targetId)?.slot : slot;
      const needsSlot = anyPlatform || card?.contentType === "Lasting";
      if (needsSlot ? !target : targetId !== undefined) fail(422, "illegal_content_target");
      if (!match.useContent(seat.side, index, target)) fail(422, "illegal_content");
    } else if (type === "chooseEffectSlot") {
      const positions = board(room);
      const selected = positions.find(({ id }) => id === targetId);
      const source = match.contentChoice.source;
      if (!selected || !match.chooseEffectSlot(seat.side, selected.slot)) fail(422, "illegal_effect_target");
      if (!match.afterCollab && !match.contentChoice && source) room.lastMove = { version: room.version + 1, sourceSlotId: positions.find(({ slot }) => slot === source).id, slotId: targetId };
    } else if (type === "chooseContentCard") {
      const index = match.contentCandidates(seat.side).findIndex((card) => card.instanceId === cardInstanceId);
      if (!match.chooseContentCard(seat.side, index)) fail(422, "illegal_content_choice");
    } else if (type === "finishContentChoice") {
      if (!match.finishContentChoice(seat.side)) fail(422, "illegal_content_choice");
    } else if (type === "acceptReaction" || type === "declineReaction") {
      const accept = type === "acceptReaction";
      const needsSlot = accept && match.contentChoice.kind === "forcedSummon";
      if ((needsSlot ? !slot : targetId !== undefined) || !match.resolveReaction(seat.side, accept, slot)) {
        fail(422, "illegal_reaction");
      }
    } else if (type === "useCharacterEffect") {
      const positions = board(room);
      const source = positions.find(({ id }) => id === sourceSlotId)?.slot;
      const target = positions.find(({ id }) => id === targetId)?.slot;
      const refs = source?.guest?.card.effects?.map(({ ref }) => ref) ?? [];
      const forced = refs.includes("character.active.forceBattleTargetAnywhere");
      const requiresTarget = refs.includes("character.active.modifyTaggedOnBoard");
      const candidates = forced ? match.characterPublicTargets(seat.side, source) : [];
      const selected = target ?? (targetId === undefined && candidates.length === 1 ? candidates[0] : null);
      if (!source || (forced || requiresTarget ? !selected : targetId !== undefined) ||
          !match.useEffect(seat.side, source, selected)) fail(422, "illegal_effect");

    } else if (type === "useEffect") {
      const target = board(room).find(({ id }) => id === targetId)?.slot;
      if ((targetId !== undefined && !target) || !match.useEffect(seat.side, null, target)) fail(422, "illegal_effect");
    } else if (type === "installBroadcast") {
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
    if (match.afterCollab && match.afterCollab !== previousCollab) {
      const positions = board(room);
      const [from, to] = match.afterCollab.slots.map((slot) => positions.find((position) => position.slot === slot).id);
      publishCollab(room, match.afterCollab, from, to);
    }
    if (match.publicReveal !== previousReveal) {
      room.publicReveal = { version: room.version + 1, cards: match.publicReveal.cards.map(({ id }) => id),
        playerId: seat.id };
    }
    if (match.handReveal !== previousHandReveal) {
      room.handReveal = { version: room.version + 1, playerId: seat.id, cardId: match.handReveal.cardId };
    }
    if (match.lastReaction !== previousReaction) {
      const { card, kind, outcome } = match.lastReaction;
      room.lastReaction = { version: room.version + 1, cardId: card.id, kind, outcome };
    }
    if (match.phase === "finished") room.disconnected = [];
  }
  return { create, join, state, act, sweep };
}

module.exports = { createMatchStore, MatchError };

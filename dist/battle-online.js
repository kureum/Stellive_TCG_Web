"use strict";

// Adapt only the recipient's snapshot to the existing battle renderer.
function projectOnlineBattle(state, cards) {
  const sideOf = (id) => id === state.selfId ? "player" : "enemy";
  const resolveCard = (view) => view ? cards.get(view.cardId) : null;
  const ownFaceDown = new Map(state.private.faceDown.map(({ slotId, card }) => [slotId, card]));
  const players = {};
  const positions = new Map();
  for (const participant of state.participants) {
    const side = sideOf(participant.id);
    const own = side === "player";
    players[side] = {
      idol: resolveCard(participant.idol),
      viewers: participant.viewers,
      hand: own ? state.private.hand.map(resolveCard) : { length: participant.handCount },
      broadcasts: own ? state.private.broadcasts.map(resolveCard) : { length: participant.broadcastDeckCount },
      main: { length: participant.deckCount },
      rest: participant.rest.map(resolveCard),
      slots: participant.slots.map(({ id, x, y, broadcast, character, content, broadcastLocked }) => {
        const hidden = ownFaceDown.get(id);
        const slot = {
          id, x, y, broadcastLocked, broadcast: resolveCard(broadcast),
          guest: character && {
            side: character.faceDown ? (hidden ? "player" : "enemy") : sideOf(character.controllerId),
            faceDown: character.faceDown, card: resolveCard(hidden ?? character),
            collabSilenced: character.collabSilenced, hp: character.hp, maxHp: character.maxHp, tension: character.tension,
          },
          content: content && { card: resolveCard(content), side: sideOf(content.controllerId) },
        };
        positions.set(id, { side, slot });
        return slot;
      }),
    };
  }

  const available = state.private;
  const denied = "현재 행동권에서 사용할 수 없습니다.";
  const movement = (type, from, to) => available.movement.some((choice) =>
    choice.type === type && choice.sourceSlotId === from?.id && choice.slotId === to?.id);
  return {
    extraMove: positions.get(available.extraMoveSlotId)?.slot ?? null,
    players, positions, phase: state.phase, turn: state.turn, actor: sideOf(state.actorId),
    log: [],
    usedAction: available.finishAction === "end",
    afterCollab: Boolean(state.selectionPlayerId),
    slot: (side, x, y) => players[side].slots.find((slot) => slot.x === x && slot.y === y),
    collabSilenced: (slot) => Boolean(slot.guest?.collabSilenced),
    broadcastLocked: (slot) => slot.broadcastLocked,
    hp: (slot) => slot.guest.hp,
    maxHp: (slot) => slot.guest.maxHp,
    tension: (slot) => slot.guest.tension,
    canInstall: (side, slot) => side === "player" && available.installationSlots.includes(slot?.id),
    actionReady: (side) => side === "player" && available.finishAction === "pass",
    allSlots: () => [...positions.values()].map(({ slot }) => slot),
    contentError: (side, index, slot) => side === "player" && available.contentActions.some((option) =>
      option.cardInstanceId === available.hand[index]?.instanceId && option.slotId === (slot?.id ?? null)) ? "" : denied,
    characterPublicTargets: (side, source) => side === "player" ? available.characterTargets
      .filter((option) => option.sourceSlotId === source.id).map((option) => positions.get(option.slotId).slot) : [],
    effectError: (side, source, slot) => side === "player" && (source ? available.characterTargets : available.effectActions).some((option) =>
      option.sourceSlotId === (source?.id ?? null) && option.slotId === (slot?.id ?? null)) ? "" : denied,
    contentChoice: available.contentChoice,
    choiceSlots: (side) => side === "player" ? (available.contentChoice?.slots ?? [])
      .map(({ id }) => positions.get(id)?.slot).filter(Boolean) : [],
    contentCandidates: (side) => side === "player" ? (available.contentChoice?.cards.map(resolveCard) ?? []) : [],
    appearError: (side, index, slot, faceDown = false) => side === "player" && available.appearances.some((choice) =>
      choice.cardInstanceId === available.hand[index]?.instanceId && choice.slotId === slot?.id && choice.faceDown === faceDown)
      ? "" : denied,
    flipError: (side, slot) => side === "player" && available.flipSlots.includes(slot?.id) ? "" : denied,
    canMove: (side, _fromSide, from, _toSide, to) => side === "player" && movement("move", from, to),
    canCollab: (side, _fromSide, from, _toSide, to) => side === "player" && movement("collab", from, to),
    collabContent: (side, index) => side === "player" && available.collabChoices.some(
      ({ instanceId }) => instanceId === available.hand[index]?.instanceId) ? { card: players.player.hand[index] } : null,
  };
}

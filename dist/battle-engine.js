"use strict";

class BroadcastMatch {
  constructor(player, enemy, random = Math.random) {
    this.random = random;
    this.players = { player: this.createSide(player), enemy: this.createSide(enemy) };
    this.first = random() < 0.5 ? "player" : "enemy";
    this.actor = this.first;
    this.phase = "setup";
    this.turn = 1;
    this.passes = 0;
    this.usedAction = false;
    this.extraMove = null;
    this.restViewerEffects = [];
    this.restViewerEffectId = 0;
    this.winner = null;
    this.afterCollab = null;
    this.contentChoice = null;
    this.lastReaction = null;
    this.handReveal = null;
    this.publicReveal = null;
    this.tiebreak = false;
    this.log = ["양쪽이 시작 손패를 5장씩 뽑았습니다. 방송 카드를 설치하세요."];
  }

  createSide(deck) {
    const main = [...deck.Main];
    this.shuffle(main);
    return {
      idol: deck.Idol[0], main, hand: main.splice(0, 5), broadcasts: [...deck.Broadcast],
      rest: [], viewers: 0, lastFaceDownTurn: 0,
      slots: [1, 2, 3].flatMap((x) => [1, 2].map((y) => ({ x, y, broadcast: null, guest: null }))),
    };
  }

  shuffle(main) {
    for (let index = main.length - 1; index > 0; index--) {
      const other = Math.floor(this.random() * (index + 1));
      [main[index], main[other]] = [main[other], main[index]];
    }
  }

  opponent(side) { return side === "player" ? "enemy" : "player"; }
  name(side) { return side === "player" ? "내" : "상대"; }
  slot(side, x, y) { return this.players[side].slots.find((slot) => slot.x === x && slot.y === y); }
  adjacent(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1; }
  adjacentOnBoard(source, target) {
    const platform = Object.values(this.players).find(({ slots }) => slots.includes(source));
    if (!target || !platform) return false;
    return platform.slots.includes(target) ? this.adjacent(source, target)
      : source.y === 2 && target.y === 2 && source.x + target.x === 4;
  }

  limit(side) { return Math.max(0, Math.min(6, this.players[side].idol.maxBroadcastSlots)); }
  installed(side) { return this.players[side].slots.filter((slot) => slot.broadcast).length; }

  canInstall(side, slot) {
    if (this.phase !== "setup" || this.actor !== side || !this.players[side].slots.includes(slot) ||
        slot.broadcast || this.installed(side) >= this.limit(side)) return false;
    const installed = this.players[side].slots.filter((candidate) => candidate.broadcast);
    return installed.length === 0
      ? slot.x === 2 && slot.y === 2
      : installed.some((neighbor) => this.adjacent(slot, neighbor));
  }

  install(side, slot, index) {
    const broadcasts = this.players[side].broadcasts;
    if (!this.canInstall(side, slot) || !Number.isInteger(index) || !broadcasts[index]) return false;
    [slot.broadcast] = broadcasts.splice(index, 1);
    this.log.unshift(`${this.name(side)} 방송 슬롯 (${slot.x}, ${slot.y})에 ‘${slot.broadcast.name}’ 설치.`);
    const other = this.opponent(side);
    if (this.installed(other) < this.limit(other)) {
      this.actor = other;
    } else if (this.installed(side) === this.limit(side)) {
      this.actor = this.first;
      this.phase = "main";
      this.log.unshift("방송 설치가 끝났습니다. 본게임을 시작합니다.");
    }
    return true;
  }

  effect(card, ref) { return card?.effects?.find((effect) => effect.ref === ref)?.params ?? {}; }

  appearError(side, index, slot, faceDown = false) {
    const player = this.players[side];
    const card = player.hand[index];
    if (this.phase !== "main" || this.actor !== side || this.usedAction) return "현재 행동권으로 출연할 수 없습니다.";
    if (card?.kind !== "Character") return "캐릭터 카드만 출연할 수 있습니다.";
    if (!player.slots.includes(slot) || !slot.broadcast || slot.guest) return "내 방송이 설치된 빈 슬롯을 선택하세요.";
    if (faceDown) {
      if (player.lastFaceDownTurn === this.turn) return "이번 턴에는 이미 뒷면 출연했습니다.";
      if (card.appearCost >= 10000) return "출연 코스트가 10,000 미만인 캐릭터만 뒷면 출연할 수 있습니다.";
      if (this.effect(slot.broadcast, "broadcast.always.noFaceDownSummonAndDisablePreCollabEffects").forbidFaceDownSummon) {
        return "이 방송 슬롯에서는 뒷면 출연할 수 없습니다.";
      }
      return "";
    }
    if (card.effects?.some((effect) => effect.timing === "OnAppear" &&
        !["character.onAppear.adjacentOppCollabTensionDeltaThisTurn", "character.fetchCardsToHandByTags", "character.onAppear.callFromRestByTagToEmptyPlatforms"].includes(effect.ref))) return "이 카드의 출연 효과는 웹 이식 중입니다.";
    if (player.viewers < card.appearCost) return "출연에 필요한 시청자가 부족합니다.";
    return "";
  }

  appear(side, index, slot, faceDown = false) {
    if (this.appearError(side, index, slot, faceDown)) return false;
    const player = this.players[side];
    const [card] = player.hand.splice(index, 1);
    slot.guest = { card, side, appeared: this.turn, moved: 0, lockedUntil: 0, faceDown };
    this.usedAction = true;
    if (faceDown) {
      player.lastFaceDownTurn = this.turn;
      const name = side === "player" ? `‘${card.name}’` : "상대 캐릭터";
      this.log.unshift(`${name} 뒷면 출연 · 방송 슬롯 (${slot.x}, ${slot.y})`);
    } else {
      player.viewers -= card.appearCost;
      this.applyAdjacentAppearanceEffect(slot);
      this.log.unshift(`‘${card.name}’ 앞면 출연 · 시청자 −${card.appearCost.toLocaleString("ko-KR")}`);
    }
    return true;
  }

  flipError(side, slot) {
    const player = this.players[side];
    if (this.phase !== "main" || this.actor !== side || this.usedAction) return "현재 행동권으로 플립 출연할 수 없습니다.";
    if (!player.slots.includes(slot) || slot.guest?.side !== side || !slot.guest.faceDown) {
      return "내 뒷면 캐릭터만 플립 출연할 수 있습니다.";
    }
    if (slot.guest.appeared >= this.turn) return "뒷면 출연한 턴에는 플립 출연할 수 없습니다.";
    if (player.viewers < slot.guest.card.appearCost) return "플립 출연에 필요한 시청자가 부족합니다.";
    return "";
  }

  flip(side, slot) {
    if (this.flipError(side, slot)) return false;
    const guest = slot.guest;
    this.players[side].viewers -= guest.card.appearCost;
    guest.faceDown = false;
    guest.appeared = this.turn;
    this.applyAdjacentAppearanceEffect(slot);
    this.usedAction = true;
    this.log.unshift(`‘${guest.card.name}’ 플립 출연 · 시청자 −${guest.card.appearCost.toLocaleString("ko-KR")}`);
    return true;
  }

  tryEnemyAppearance() {
    if (this.phase !== "main" || this.actor !== "enemy") return false;
    const { slots, hand } = this.players.enemy;
    const flipSlot = slots.find((slot) => !this.flipError("enemy", slot));
    if (flipSlot) return this.flip("enemy", flipSlot);
    for (const faceDown of [false, true]) {
      for (const slot of slots) {
        if (!slot.broadcast || slot.guest) continue;
        const index = hand.findIndex((_, index) => !this.appearError("enemy", index, slot, faceDown));
        if (index !== -1) return this.appear("enemy", index, slot, faceDown);
      }
    }
    return false;
  }

  canMove(side, fromSide, from, toSide, to) {
    return this.players[fromSide]?.slots.includes(from) && this.players[toSide]?.slots.includes(to) &&
      this.canStartFrom(side, from) && !this.broadcastLocked(from) &&
      Boolean(to.broadcast && !to.guest && this.adjacentOnBoard(from, to));
  }

  move(side, fromSide, from, toSide, to) {
    if (!this.canMove(side, fromSide, from, toSide, to)) return false;
    const secondStep = this.extraMove === from;
    this.extraMove = null;
    const guest = from.guest;
    this.moveGuest(side, from, to);
    this.usedAction = true;
    this.log.unshift(`‘${guest.card.name}’ 이동 · ${this.name(toSide)} 방송 슬롯 (${to.x}, ${to.y})`);
    this.resolveVictory();
    if (this.phase === "main" && to.guest === guest && !secondStep && !this.broadcastLocked(to) && !(guest.lockedUntil >= this.turn) &&
        guest.card.effects?.some(({ ref }) => ref === "character.passive.doubleStepMoveNoJump")) {
      this.extraMove = to;
      const hasFollowup = Object.entries(this.players).some(([key, player]) => player.slots.some((slot) =>
        this.canMove(side, toSide, to, key, slot) || this.canCollab(side, toSide, to, key, slot)));
      if (!hasFollowup) this.extraMove = null;
    }
    return true;
  }

  moveGuest(side, from, to) {
    const guest = from.guest;
    const hp = this.hp(from);
    const bonusOnly = this.rawHp(from) <= 0;
    const oldBonus = this.hpBonus(from);
    from.guest = null;
    to.guest = guest;
    const newBonus = this.hpBonus(to);
    const nextHp = bonusOnly ? hp + newBonus - oldBonus : hp + Math.max(0, newBonus - oldBonus);
    this.setHp(to, nextHp);
    guest.moved = this.turn;
    if (this.effect(to.broadcast, "broadcast.always.disableIdolActiveAndLockMoveOnEnter").lockMoveOnEnterUntilNextTurn) {
      guest.lockedUntil = this.turn + 1;
    }
    const bonus = this.effect(from.broadcast, "broadcast.always.gainViewersWhenOccupantLeaves").amount ?? 0;
    this.players[side].viewers += bonus;
    this.retireAtZero(to);
  }

  compassTargets(side, source, tag) {
    if (!this.allSlots().includes(source) || source.guest?.side !== side || source.guest.faceDown ||
        this.broadcastLocked(source)) return [];
    return this.allSlots().filter((slot) => slot !== source && slot.broadcast && (!slot.guest ||
      (slot.guest.side !== side && this.tagged(source.guest.card, tag) && this.canParticipateInCollab(source, slot))));
  }

  allSlots() { return Object.values(this.players).flatMap((player) => player.slots); }
  actionReady(side) {
    return this.phase === "main" && this.actor === side && !this.usedAction && !this.afterCollab && !this.contentChoice;
  }
  tagged(card, tag) { return Boolean(tag && card.hashtags?.includes(tag)); }
  lasting(location, guest) {
    const effect = this.effect(location.content?.card, "content.lasting.buffTagTensionAndHp");
    return this.tagged(guest.card, effect.tag) ? effect : {};
  }
  rawMaxHp(slot) {
    return Math.max(1, slot.guest.card.hpMax + (slot.guest.hpMaxDelta ?? 0) +
      (this.effect(slot.broadcast, "broadcast.always.prepViewersAndOccupantHpDelta").hpMaxDelta ?? 0));
  }
  rawHp(slot) { return Math.min(this.rawMaxHp(slot), slot.guest.hp ?? this.rawMaxHp(slot)); }
  hpBonus(slot) {
    return this.lasting(slot, slot.guest).hp ?? 0;
  }

  maxHp(slot) { return this.rawMaxHp(slot) + this.hpBonus(slot); }
  hp(slot) { return Math.max(0, this.rawHp(slot) + this.hpBonus(slot)); }

  setHp(slot, hp) {
    slot.guest.hp = Math.max(0, Math.min(this.maxHp(slot), hp)) - this.hpBonus(slot);
  }

  retireAtZero(slot) {
    if (slot.guest && this.hp(slot) === 0 && !this.broadcastLocked(slot)) this.retire(slot);
  }

  removeContent(slot) {
    const hp = slot.guest ? this.hp(slot) : 0;
    const bonusOnly = slot.guest && this.rawHp(slot) <= 0;
    this.players[slot.content.side].rest.push(slot.content.card);
    slot.content = null;
    delete slot.broadcastLockUntil;
    if (slot.guest && !bonusOnly) this.setHp(slot, hp);
    this.retireAtZero(slot);
  }

  tension(slot, location = slot) {
    const { card, side } = slot.guest;
    let total = card.tension + (slot.guest.tensionDelta ?? 0) + this.turnTensionDelta(slot) + (this.lasting(location, slot.guest).tension ?? 0);
    const platform = Object.values(this.players).find((player) => player.slots.includes(slot));
    for (const neighbor of platform.slots) {
      if (!this.adjacent(slot, neighbor) || !neighbor.guest || neighbor.guest.faceDown || this.hp(neighbor) <= 0) continue;
      const effect = this.effect(neighbor.guest.card, "character.passive.adjacentCollabTensionDeltaForTag");
      if (this.tagged(card, effect.tag)) total += this.effectAmount(neighbor.guest.side, neighbor.guest.card, effect.amount);
    }
    const passive = this.players[side].idol.passive?.find((effect) => effect.ref === "idol.passive.collabTensionByCurrentHpForTag");
    if (this.players[side].slots.includes(location) && this.tagged(card, passive?.params.tag)) total += this.hp(slot);
    return Math.max(0, total);
  }

  movementReason(side, slot) {
    if (!this.actionReady(side) && this.extraMove !== slot) return "내 행동권에 이동하거나 합방할 수 있어요.";
    const guest = slot.guest;
    if (this.broadcastLocked(slot) || guest.lockedUntil >= this.turn) return "효과로 이동과 합방이 제한되어 있어요.";
    if (guest.moved === this.turn && this.extraMove !== slot) return "이번 턴에 이미 이동하거나 합방했어요.";
    if (!this.canStartFrom(side, slot)) return "출연한 턴에는 이동하거나 합방할 수 없어요.";
    return "이동하거나 합방할 수 있는 방송이 없어요.";
  }

  canStartFrom(side, slot) {
    const guest = slot?.guest;
    if (this.extraMove) return this.phase === "main" && !this.contentChoice && !this.afterCollab && this.actor === side && this.extraMove === slot &&
      guest?.side === side && !guest.faceDown && !this.broadcastLocked(slot) && !(guest.lockedUntil >= this.turn);
    if (!this.actionReady(side) || guest?.side !== side || guest.faceDown ||
        guest.moved === this.turn || guest.lockedUntil >= this.turn) return false;
    const passive = this.players[side].idol.passive?.find((effect) => effect.ref === "idol.passive.allowActionOnAppearByTag");
    return guest.appeared !== this.turn || this.tagged(guest.card, passive?.params.tag);
  }

  canCollab(side, fromSide, from, toSide, to) {
    if (!this.canStartFrom(side, from) || !this.players[fromSide]?.slots.includes(from) ||
        !this.players[toSide]?.slots.includes(to) || !to.broadcast || !to.guest ||
        to.guest.side === side || !this.canParticipateInCollab(from, to)) return false;
    return fromSide === toSide ? this.adjacent(from, to) : from.y === 2 && to.y === 2 && from.x + to.x === 4;
  }

  effectAmount(side, card, amount) {
    const invert = this.players[side].negativeInvert;
    return amount < 0 && invert?.turn === this.turn && this.tagged(card, invert.tag) ? -amount : amount;
  }

  retire(slot, timeline, index) {
    const { card, side } = slot.guest;
    const effects = this.fieldCharacterEffects(slot, "Rest");
    const player = this.players[side];
    this.players[slot.guest.controlReturn?.side ?? side].rest.push(card);
    slot.guest = null;
    const gain = this.effect(card, "character.rest.gainViewers").amount ?? 0;
    const loss = -Math.abs(this.effect(card, "character.rest.loseViewers").amount ?? 0);
    const leave = this.effect(slot.broadcast, "broadcast.always.gainViewersWhenOccupantLeaves").amount ?? 0;
    const withoutRestEffect = Math.max(0, player.viewers + leave);
    player.viewers = Math.max(0, player.viewers + gain + this.effectAmount(side, card, loss) + leave);
    const viewerDelta = player.viewers - withoutRestEffect;
    if (viewerDelta) {
      const event = { cardId: card.id, side, viewerDelta };
      if (timeline) timeline.push({ ...event, kind: "effect", timing: "rest", index });
      else {
        this.restViewerEffects.push({ ...event, id: ++this.restViewerEffectId });
        if (this.restViewerEffects.length > 12) this.restViewerEffects.shift();
      }
    }
    const fetch = effects.find(({ ref }) => ref === "character.fetchCardsToHandByTags");
    if (fetch) this.queueDeckSearch(side, fetch.params.allTags, fetch.params.kind);
    const rico = effects.some(({ ref }) => ref === "character.rest.fetchRicoMusicFromDeckOrRest");
    if (rico && player.ricoMusicSearchTurn !== this.turn) {
      player.ricoMusicSearchTurn = this.turn;
      this.queueDeckSearch(side, ["#리코", "#음악"], undefined, true);
    }

  }

  collabSilenced(slot) {
    return slot?.guest?.collabSilencedTurn === this.turn;
  }

  fieldCharacterEffects(slot, timing) {
    if (["PreCollab", "PostCollab"].includes(timing) && this.collabSilenced(slot)) return [];
    return slot?.guest?.card.effects?.filter((effect) => effect.timing === timing) ?? [];
  }

  broadcastLocked(slot) {
    return (slot?.broadcastLockUntil ?? 0) >= this.turn;
  }

  canParticipateInCollab(from, to) {
    return Boolean(from?.guest && to?.guest && !this.broadcastLocked(from) &&
      [from, to].every((slot) => !(slot.guest.attackForbiddenUntil >= this.turn)));
  }

  canStayAtZero(slot) {
    const { card, side } = slot.guest;
    const passive = this.players[side].idol.passive?.find((effect) => effect.ref === "idol.passive.collabNoKOByTag");
    return this.tagged(card, passive?.params.tag);
  }

  collab(side, fromSide, from, toSide, to) {
    if (!this.canCollab(side, fromSide, from, toSide, to)) return null;
    this.extraMove = null;
    return this.beginCollab(side, from, to);
  }

  beginCollab(side, from, to, forced = false, opening) {
    if (!this.canParticipateInCollab(from, to)) return null;
    this.usedAction = true;
    const pre = { kind: "preCollab", actor: side, from, to, forced, spends: [], opening,
      sides: [from.guest.side, to.guest.side] };
    const disabled = [from, to].some((slot) => this.effect(slot.broadcast,
      "broadcast.always.noFaceDownSummonAndDisablePreCollabEffects").disablePreCollabEffects);
    if (!disabled && !to.guest.faceDown && from.guest.side !== to.guest.side) return this.advancePreCollab(pre);
    return this.resolveCollab(side, from, to, forced, [], opening);
  }

  advancePreCollab(choice) {
    while (choice.sides.length) {
      choice.side = choice.sides.shift();
      this.contentChoice = choice;
      if (this.contentCandidates(choice.side).length) return null;
    }
    this.contentChoice = null;
    return this.resolveCollab(choice.actor, choice.from, choice.to, choice.forced, choice.spends, choice.opening);
  }

  cancelCollabWithDestruction(choice, card) {
    const { from, to, actor, opening } = choice;
    const participants = [from.guest, to.guest];
    const stats = [this.collabStats(from, to), this.collabStats(to)];
    const timeline = opening ? [opening.event] : [];
    for (const spend of choice.spends) {
      timeline.push({ kind: "effect", timing: "pre", cardId: spend.cardId, index: Number(spend.participant === to.guest) });
    }
    timeline.push({ kind: "effect", timing: "pre", cardId: card.id, index: 0, stats: { hp: 0 } },
      { kind: "retire", index: 0 });
    this.retire(from, timeline, 0);
    this.contentChoice = null;
    this.afterCollab = {
      side: actor, participants, cards: participants.map((guest) => guest.card), slots: [from, to],
      initial: opening?.initial ?? stats, before: stats.map(({ hp }) => hp), tension: stats.map(({ tension }) => tension),
      after: [0, stats[1].hp], timeline, defeated: [true, false], counter: false, cancelled: true,
    };
    this.log.unshift(`‘${card.name}’ · 합방 신청 캐릭터가 퇴장했습니다.`);
  }

  collabStats(slot, location = slot) {
    return { hp: this.hp(slot), tension: this.tension(slot, location) };
  }

  resolveCollab(side, from, to, forced = false, spends = [], opening) {
    const guest = from.guest;
    const host = to.guest;
    const initial = opening?.initial ?? [this.collabStats(from, to), this.collabStats(to)];
    const timeline = opening ? [opening.event] : [];
    for (const { participant, bonus, cardId } of spends) {
      const index = participant === guest ? 0 : 1;
      const slot = index === 0 ? from : to;
      const hp = this.hp(slot);
      participant.hpMaxDelta = (participant.hpMaxDelta ?? 0) + bonus;
      participant.tensionDelta = (participant.tensionDelta ?? 0) + bonus;
      this.setHp(slot, hp + bonus);
      timeline.push({ kind: "effect", timing: "pre", cardId: cardId ?? "CNTS-STR014", index, stats: this.collabStats(slot, to) });
    }
    const hidden = host.faceDown;
    host.faceDown = false;
    const result = { side, participants: [guest, host], cards: [guest.card, host.card],
      before: [this.hp(from), this.hp(to)], tension: [this.tension(from, to), this.tension(to)],
      counter: false, defeated: [false, false], initial, timeline };
    this.setHp(to, this.hp(to) - result.tension[0] * (hidden ? 2 : 1));
    result.defeated[1] = this.hp(to) <= 0 && !this.broadcastLocked(to) && !this.canStayAtZero(to);
    timeline.push({ kind: "hit", index: 1, stats: { hp: this.hp(to) } });
    if (result.defeated[1]) timeline.push({ kind: "retire", index: 1 });
    result.counter = !hidden && !result.defeated[1];
    if (result.counter) {
      this.setHp(from, this.hp(from) - result.tension[1]);
      result.defeated[0] = this.hp(from) <= 0 && !this.canStayAtZero(from);
      timeline.push({ kind: "hit", index: 0, stats: { hp: this.hp(from) } });
      if (result.defeated[0]) timeline.push({ kind: "retire", index: 0 });
    }
    result.after = [this.hp(from), this.hp(to)];
    if (result.defeated[1]) this.retire(to, timeline, 1);
    if (result.defeated[0]) this.retire(from, timeline, 0);
    if (!result.defeated[0]) {
      if (!forced || result.defeated[1]) guest.moved = this.turn;
      if (result.defeated[1] && !this.broadcastLocked(from)) {
        this.moveGuest(guest.side, from, to);
        if (!to.guest) {
          result.defeated[0] = true;
          result.after[0] = 0;
          timeline.push({ kind: "retire", index: 0, stats: { hp: 0 } });
        }
      }
    }
    if (result.defeated[0] !== result.defeated[1]) {
      const defeated = result.defeated[0] ? guest : host;
      const survivor = result.defeated[0] ? host : guest;
      const amount = this.effect(defeated.card, "character.rest.reduceOpponentCollabTensionOnCollab").amount ?? 0;
      if (amount > 0) {
        const previous = survivor.card.tension + (survivor.tensionDelta ?? 0);
        const next = Math.max(0, previous - amount);
        survivor.tensionDelta = next - survivor.card.tension;
        const slot = this.allSlots().find((position) => position.guest === survivor);
        if (slot) timeline.push({ kind: "effect", timing: "rest", cardId: defeated.card.id,
          index: survivor === guest ? 0 : 1, stats: { tension: this.tension(slot) } });
        this.log.unshift(`‘${defeated.card.name}’ 휴식 효과 · ‘${survivor.card.name}’ 합방 텐션 ${previous - next} 감소.`);
      }
    }
    for (const { participant } of spends) {
      const slot = this.allSlots().find((position) => position.guest === participant);
      if (!slot) continue;
      this.players[participant.side].viewers += this.hp(slot) * 1000;
      this.setHp(slot, 0);
      this.retireAtZero(slot);
      result.defeated[participant === guest ? 0 : 1] = !slot.guest;
      const index = participant === guest ? 0 : 1;
      result.after[index] = 0;
      timeline.push({ kind: "effect", timing: "post", cardId: "CNTS-STR014", index, stats: { hp: 0 } });
      if (!slot.guest) timeline.push({ kind: "retire", index });
    }
    result.slots = [from, to];
    this.usedAction = true;
    this.afterCollab = result;
    this.log.unshift(`‘${guest.card.name}’ · ‘${host.card.name}’ 합방 종료.`);
    return result;
  }

  collabContent(side, index) {
    const result = this.afterCollab;
    const player = this.players[side];
    const card = player.hand[index];
    if (!result || result.cancelled || card?.contentType !== "Collab" || player.viewers < card.cost) return null;
    const ref = card.effects?.find((effect) => effect.timing === "PostCollab")?.ref;
    if (ref === "content.postCollabTabiBoostAndRebattle") {
      const [own, rival] = [true, false].map((same) => this.allSlots().find(({ guest }) =>
        guest && result.participants.includes(guest) && (guest.side === side) === same));
      const params = this.effect(card, ref);
      if (!this.canParticipateInCollab(own, rival) || this.hp(own) <= 0 || this.hp(rival) <= 0 || !this.tagged(own.guest.card, params.tabiTag)) return null;
      const sources = this.allSlots().filter(({ guest }) => guest && !guest.faceDown && this.tagged(guest.card, params.bunnyTag));
      const hp = sources.reduce((sum, slot) => sum + this.hp(slot), 0);
      const tension = sources.reduce((sum, slot) => sum + this.tension(slot), 0);
      return hp || tension ? { card, rebattle: [own, rival], hp, tension } : null;
    }
    const heal = ref === "content.postCollabHealOwnParticipant";
    if (!heal && ref !== "content.forbidOpponentAttackUntilNextTurn") return null;
    const participant = result.participants.find((guest) => (guest.side === side) === heal);
    const slot = this.allSlots().find((slot) => slot.guest === participant);
    if (!slot) return null;
    if (heal && this.hp(slot) >= this.maxHp(slot)) return null;
    return { card, slot, heal };
  }

  useCollabContent(side, index) {
    const use = this.collabContent(side, index);
    if (!use) return false;
    const player = this.players[side];
    player.viewers -= use.card.cost;
    player.rest.push(...player.hand.splice(index, 1));
    if (use.rebattle) {
      const [own, rival] = use.rebattle;
      const initial = [this.collabStats(own, rival), this.collabStats(rival)];
      const hp = this.hp(own);
      own.guest.hpMaxDelta = (own.guest.hpMaxDelta ?? 0) + use.hp;
      this.setHp(own, hp + use.hp);
      own.guest.tensionDelta = (own.guest.tensionDelta ?? 0) + use.tension;
      this.afterCollab = null;
      this.beginCollab(this.actor, own, rival, true, { initial,
        event: { kind: "effect", timing: "post", cardId: use.card.id, index: 0, stats: this.collabStats(own, rival) } });
    } else if (use.heal) {
      this.heal(use.slot, this.effect(use.card, "content.postCollabHealOwnParticipant").amount);
      this.afterCollab.timeline.push({ kind: "effect", timing: "post", cardId: use.card.id,
        index: this.afterCollab.participants.indexOf(use.slot.guest), stats: { hp: this.hp(use.slot) } });
    } else {
      use.slot.guest.attackForbiddenUntil = this.turn + 1;
      this.afterCollab.timeline.push({ kind: "effect", timing: "post", cardId: use.card.id,
        index: this.afterCollab.participants.indexOf(use.slot.guest) });
    }
    this.log.unshift(`‘${use.card.name}’ 합방 후 발동.`);
    return true;
  }

  closeCollab() {
    this.afterCollab = null;
    this.resolveVictory();
  }

  heal(slot, amount) {
    const bonus = this.effect(slot.broadcast, "broadcast.always.prepViewersAndHealBonus").healBonus ?? 0;
    this.setHp(slot, this.hp(slot) + amount + bonus);
  }

  contentError(side, index, slot) {
    const player = this.players[side];
    const card = player.hand[index];
    if (!this.actionReady(side)) return "현재 행동권으로 콘텐츠를 사용할 수 없습니다.";
    if (card?.kind !== "Content") return "콘텐츠 카드를 선택하세요.";
    if (card.contentType === "Collab") return "이 콘텐츠는 지정된 합방 타이밍에 사용합니다.";
    if (player.viewers < card.cost) return "콘텐츠에 필요한 시청자가 부족합니다.";
    const ref = card.effects?.[0]?.ref;
    if (ref === "content.moveOwnCharToEmptyOrBattleIfTagged") {
      return this.compassTargets(side, slot, this.effect(card, ref).tag).length ? "" : "이동할 내 앞면 캐릭터를 선택하세요.";
    }
    if (ref === "content.lockBroadcastIdNoMoveNoKOUntilNextEnd") {
      const tag = this.effect(card, ref).requireTag;
      return this.allSlots().includes(slot) && slot.broadcast && !slot.content &&
        slot.guest && !slot.guest.faceDown && this.tagged(slot.guest.card, tag)
        ? "" : "설치형 콘텐츠가 없는 앞면 #타비 방송을 선택하세요.";
    }
    if (ref === "content.lasting.buffTagTensionAndHp") {
      return player.slots.includes(slot) && slot.broadcast && !slot.content ? "" : "콘텐츠가 없는 내 방송 슬롯을 선택하세요.";
    }
    if (ref === "content.redrawIfBehindAndUniverseOnly") {
      return this.tagged(player.idol, "#유니버스") && player.viewers < this.players[this.opponent(side)].viewers &&
        player.hand.length > 1 ? "" : "#유니버스 아이돌이 상대보다 시청자가 적고 되돌릴 손패가 있을 때만 사용할 수 있습니다.";
    }
    if (ref === "content.removeAllLastingContentsOnBoard") {
      return this.allSlots().some((slot) => slot.content) ? "" : "설치된 지속형 콘텐츠가 없습니다.";
    }
    if (ref === "content.silenceCharacterCollabThisTurn") {
      return this.allSlots().includes(slot) && slot.guest && !slot.guest.faceDown ? "" : "앞면 캐릭터를 선택하세요.";
    }
    if (ref === "content.takeControlOnOwnBroadcast") {
      return player.slots.includes(slot) && slot.broadcast && slot.guest?.side === this.opponent(side)
        ? "" : "내 방송에 출연 중인 상대 캐릭터를 선택하세요.";
    }
    if (ref === "content.forceOpponentFlipOrSack") {
      const opponent = this.opponent(side);
      return this.allSlots().includes(slot) && slot.guest?.side === opponent && slot.guest.faceDown
        ? "" : "상대가 컨트롤하는 뒷면 캐릭터를 선택하세요.";
    }
    if (ref === "content.forceOpponentSummonOrSackFromHand") {
      return this.players[this.opponent(side)].hand.length ? "" : "상대 손패가 비어 있습니다.";
    }
    if (ref === "content.peekTopAndTakeTaggedCharacterOrBottom") return player.main.length ? "" : "확인할 덱 카드가 없습니다.";
    if (ref === "content.drawThenDiscard" || ref === "content.invertNegativeAmountForTagThisTurn") return "";
    if (ref === "content.returnUpToNFromRestToDeck") {
      return player.rest.length ? "" : "휴식 존에 덱으로 되돌릴 카드가 없습니다.";
    }
    return "이 콘텐츠 효과는 웹 이식 중입니다.";
  }

  useContent(side, index, slot) {
    if (this.contentError(side, index, slot)) return false;
    const player = this.players[side];
    const [card] = player.hand.splice(index, 1);
    player.viewers -= card.cost;
    const ref = card.effects[0].ref;
    const previousRestCount = player.rest.length;
    if (ref === "content.lockBroadcastIdNoMoveNoKOUntilNextEnd") {
      slot.broadcastLockUntil = this.turn + 1;
      slot.content = { card, side };
    } else if (card.contentType === "Lasting") {
      slot.content = { card, side };
    } else {
      player.rest.push(card);
      if (ref === "content.moveOwnCharToEmptyOrBattleIfTagged") {
        this.contentChoice = { side, kind: "compassMove", source: slot, tag: this.effect(card, ref).tag };
      } else if (ref === "content.peekTopAndTakeTaggedCharacterOrBottom") {
        this.startPeek(side, card.effects[0].params, "Character", true);
      } else if (ref === "content.invertNegativeAmountForTagThisTurn") {
        player.negativeInvert = { tag: card.effects[0].params.tag, turn: this.turn };
      } else if (ref === "content.silenceCharacterCollabThisTurn") {
        slot.guest.collabSilencedTurn = this.turn;
        this.log.unshift(`‘${slot.guest.card.name}’ · 이번 턴 합방 전후 효과 제한.`);
      } else if (ref === "content.takeControlOnOwnBroadcast") {
        const guest = slot.guest;
        const duration = this.effect(card, ref).durationTurns ?? 1;
        guest.controlReturn = { side: guest.controlReturn?.side ?? guest.side, turn: this.turn + duration - 1 };
        guest.side = side;
        this.log.unshift(`${guest.faceDown ? "뒷면 캐릭터" : "‘" + guest.card.name + "’"}의 컨트롤을 얻었습니다.`);
      } else if (ref === "content.forceOpponentFlipOrSack") {
        const opponent = this.opponent(side);
        const cost = slot.guest.card.appearCost * 2;
        this.contentChoice = { side: opponent, kind: "forcedFlip", slot, cost };
        if (this.players[opponent].viewers < cost) this.resolveReaction(opponent, false);
      } else if (ref === "content.forceOpponentSummonOrSackFromHand") {
        const opponent = this.opponent(side);
        const rival = this.players[opponent];
        const selected = rival.hand[Math.floor(this.random() * rival.hand.length)];
        this.handReveal = { side, cardId: selected.id };
        this.lastReaction = { kind: "forcedSummon", card: selected, outcome: "revealed" };
        if (selected.kind === "Character") {
          const slots = rival.slots.filter((candidate) => candidate.broadcast && !candidate.guest);
          const cost = selected.appearCost * 2;
          this.contentChoice = { side: opponent, kind: "forcedSummon", card: selected, cost, slots };
          if (!slots.length || rival.viewers < cost) this.resolveReaction(opponent, false);
        }
      } else if (ref === "content.redrawIfBehindAndUniverseOnly") {
        const count = player.hand.length;
        player.main.push(...player.hand.splice(0));
        this.shuffle(player.main);
        player.hand.push(...player.main.splice(0, count));
      } else if (ref === "content.drawThenDiscard") {
        const { draw, discard } = card.effects[0].params;
        const drawn = player.main.splice(0, draw);
        player.hand.push(...drawn);
        const remaining = Math.min(discard, player.hand.length);
        if (remaining) this.contentChoice = { side, kind: "discard", remaining };
        this.log.unshift(`‘${card.name}’ · ${drawn.length}장 드로우.`);
      } else if (ref === "content.returnUpToNFromRestToDeck") {
        const remaining = Math.min(card.effects[0].params.max, previousRestCount);
        this.contentChoice = { side, kind: "return", remaining, eligible: previousRestCount };
        if (previousRestCount === 1) this.chooseContentCard(side, 0);
      } else if (ref === "content.removeAllLastingContentsOnBoard") {
        for (const installed of this.allSlots()) {
          if (!installed.content) continue;
          this.removeContent(installed);
        }
      }
    }
    this.usedAction = true;
    this.log.unshift(`‘${card.name}’ ${card.contentType === "Lasting" ? "설치" : "사용"}.`);
    return true;
  }

  startPeek(side, params, kind, publicReveal = false) {
    const revealed = this.players[side].main.slice(0, params.reveal);
    const cost = params.extraCostPer ?? 0;
    const tags = params.allTags ?? [params.tag];
    const eligible = revealed.filter((card) => card.kind === kind && tags.every((tag) => this.tagged(card, tag)));
    if (publicReveal) this.publicReveal = { side, cards: revealed };
    this.contentChoice = { side, kind: "peek", revealed, eligible, cost, publicReveal,
      remaining: publicReveal ? 1 : eligible.length, reorder: !publicReveal || !eligible.length,
      shuffleRemainder: publicReveal && eligible.length > 0 };
  }

  finishPeek(side) {
    const choice = this.contentChoice;
    if (choice.shuffleRemainder) {
      this.shuffle(this.players[side].main);
      this.contentChoice = null;
    } else if (choice.reorder && choice.revealed.length > 1) {
      this.contentChoice = { kind: "peekOrder", side, pending: choice.revealed.slice() };
    } else {
      this.players[side].main.push(...this.players[side].main.splice(0, choice.revealed.length));
      this.contentChoice = null;
    }
    return true;
  }

  queueDeckSearch(side, tags, kind, includeRest = false) {
    (this.pendingSearches ??= []).push({ side, tags, kind, includeRest });
  }

  nextSearch() {
    while (!this.contentChoice && this.pendingSearches?.length) {
      const { side, tags, kind, includeRest } = this.pendingSearches.shift();
      this.startDeckSearch(side, tags, kind, includeRest);
    }
  }

  emptyBroadcasts(side) {
    return this.players[side].slots.filter((slot) => slot.broadcast && !slot.guest);
  }

  restSummonCards(side, tag, donate) {
    const player = this.players[side];
    return player.rest.filter((card) => card.kind === "Character" && this.tagged(card, tag) &&
      (!donate || player.viewers >= Math.floor(card.appearCost / 2)));
  }

  startRestSummon(side, tag, remaining, donate = false) {
    if (this.emptyBroadcasts(side).length && this.restSummonCards(side, tag, donate).length) {
      this.contentChoice = { side, kind: "summonRest", tag, remaining, donate };
    }
  }

  choiceSlots(side) {
    const choice = this.contentChoice;
    if (choice?.side !== side) return [];
    if (choice.kind === "forcedSummon") return choice.slots;
    if (choice.kind === "summonRestSlot") return this.emptyBroadcasts(side);
    if (choice.kind === "tabiSearchMode" && this.players[side].main.some((card) => this.tagged(card, "#뿡댕이"))) return this.players[side].slots.filter((slot) =>
      slot.guest?.side === side && !slot.guest.faceDown && !this.broadcastLocked(slot) && this.tagged(slot.guest.card, "#뿡댕이"));
    if (choice.kind === "compassMove") return this.compassTargets(side, choice.source, choice.tag);
    return [];
  }

  chooseEffectSlot(side, slot) {
    if (this.contentChoice?.kind === "forcedSummon" || !this.choiceSlots(side).includes(slot)) return false;
    const choice = this.contentChoice;
    const player = this.players[side];
    this.contentChoice = null;
    if (choice.kind === "tabiSearchMode") {
      this.retire(slot);
      this.startDeckSearch(side, ["#타비"]);
      if (this.contentChoice) this.contentChoice.nextTag = "#뿡댕이";
      else this.startDeckSearch(side, ["#뿡댕이"]);
    } else if (choice.kind === "compassMove") {
      if (slot.guest) this.beginCollab(side, choice.source, slot, true);
      else {
        const previousMove = choice.source.guest.moved;
        this.moveGuest(side, choice.source, slot);
        if (slot.guest) slot.guest.moved = previousMove;
        this.resolveVictory();
      }
    } else {
      const card = choice.card;
      player.rest.splice(player.rest.indexOf(card), 1);
      slot.guest = { card, side, appeared: this.turn, moved: 0, faceDown: false };
      if (choice.donate) {
        const amount = Math.floor(card.appearCost / 2);
        player.viewers -= amount;
        this.players[this.opponent(side)].viewers += amount;
      }
      this.applyAdjacentAppearanceEffect(slot);
      if (!this.contentChoice && choice.remaining > 1) this.startRestSummon(side, choice.tag, choice.remaining - 1);
      this.log.unshift(`‘${card.name}’ 휴식 존에서 출연.`);
    }
    return true;
  }

  startDeckSearch(side, tags, kind, includeRest = false) {
    const player = this.players[side];
    const zones = includeRest ? ["main", "rest"] : ["main"];
    const matches = zones.flatMap((zone) => player[zone].filter((card) =>
      (!kind || card.kind === kind) && tags.every((tag) => this.tagged(card, tag))).map((card) => ({ card, zone })));
    this.contentChoice = matches.length ? { side, kind: "search", remaining: 1,
      eligible: matches.map(({ card }) => card), sources: includeRest ? matches.map(({ zone }) => zone) : null } : null;
  }

  contentCandidates(side) {
    const choice = this.contentChoice;
    if (!choice || choice.side !== side) return [];
    if (choice.kind === "peek") return this.players[side].viewers >= choice.cost ? choice.eligible : [];
    if (choice.kind === "peekOrder") return choice.pending;
    if (choice.kind === "search") return choice.eligible;
    if (choice.kind === "preCollab") {
      const player = this.players[side];
      const hasCliche = this.tagged(player.idol, "#클리셰") &&
        player.rest.filter(({ kind }) => kind === "Character").length >= 5;
      return player.hand.filter((card) => player.viewers >= card.cost && card.effects?.some(({ ref }) =>
        (ref === "content.collabClicheSpendBuffRefund" && hasCliche) ||
        (ref === "content.preCollab.destroyAttacker" && choice.to.guest.side === side)));
    }
    if (choice.kind === "summonRest") return this.restSummonCards(side, choice.tag, choice.donate);
    if (!["discard", "return"].includes(choice.kind)) return [];
    const player = this.players[side];
    return choice.kind === "discard" ? player.hand : player.rest.slice(0, choice.eligible);
  }

  chooseContentCard(side, index) {
    const choice = this.contentChoice;
    if (!choice || choice.side !== side || !Number.isInteger(index) || !this.contentCandidates(side)[index]) return false;
    if (choice.kind === "preCollab") {
      const player = this.players[side];
      const card = this.contentCandidates(side)[index];
      if (card.effects.some(({ ref }) => ref === "content.preCollab.destroyAttacker")) {
        player.viewers -= card.cost;
        player.rest.push(...player.hand.splice(player.hand.indexOf(card), 1));
        this.cancelCollabWithDestruction(choice, card);
        return true;
      }
      const participant = [choice.from.guest, choice.to.guest].find((guest) => guest.side === side);
      choice.spends.push({ participant, cardId: card.id, bonus: Math.floor(player.viewers / 1000) });
      player.viewers = 0;
      player.rest.push(...player.hand.splice(player.hand.indexOf(card), 1));
      this.log.unshift(`‘${card.name}’ 합방 전 발동.`);
      this.advancePreCollab(choice);
      return true;
    }
    if (choice.kind === "summonRest") {
      this.contentChoice = { ...choice, kind: "summonRestSlot", card: this.contentCandidates(side)[index] };
      return true;
    }
    const player = this.players[side];
    if (choice.kind === "peek") {
      const card = this.contentCandidates(side)[index];
      player.hand.push(...player.main.splice(player.main.indexOf(card), 1));
      player.viewers -= choice.cost;
      choice.revealed = choice.revealed.slice();
      choice.revealed.splice(choice.revealed.indexOf(card), 1);
      choice.eligible.splice(index, 1);
      if (--choice.remaining === 0 || !this.contentCandidates(side).length) this.finishPeek(side);
      return true;
    }
    if (choice.kind === "peekOrder") {
      const [card] = choice.pending.splice(index, 1);
      player.main.push(...player.main.splice(player.main.indexOf(card), 1));
      if (!choice.pending.length) this.contentChoice = null;
      return true;
    }
    if (choice.kind === "search") {
      const card = choice.eligible[index];
      const zone = player[choice.sources?.[index] ?? "main"];
      player.hand.push(...zone.splice(zone.indexOf(card), 1));
      this.contentChoice = null;
      if (choice.nextTag) this.startDeckSearch(side, [choice.nextTag]);
      return true;
    }
    if (choice.kind === "discard") {
      const [card] = player.hand.splice(index, 1);
      player.rest.push(card);
      this.log.unshift(`‘${card.name}’ 손패에서 휴식 존으로 이동.`);
    } else {
      const [card] = player.rest.splice(index, 1);
      player.main.push(card);
      this.shuffle(player.main);
      choice.eligible--;
      this.log.unshift(`‘${card.name}’ 휴식 존에서 덱으로 복귀.`);
    }
    choice.remaining--;
    if (choice.kind === "discard" && choice.searchTag && choice.remaining === 0) {
      player.viewers -= choice.activationCost;
      this.startDeckSearch(side, [choice.searchTag], "Content");
      return true;
    }
    if (choice.remaining === 0 || !this.contentCandidates(side).length) this.contentChoice = null;
    else if (choice.kind === "return" && choice.eligible === 1) this.chooseContentCard(side, 0);
    return true;
  }

  resolveReaction(side, accept, slot) {
    const choice = this.contentChoice;
    if (!choice || choice.side !== side || !["forcedFlip", "forcedSummon"].includes(choice.kind)) return false;
    const player = this.players[side];
    const flip = choice.kind === "forcedFlip";
    const canPay = player.viewers >= choice.cost;
    if (accept && (!canPay || (!flip && !choice.slots.includes(slot)))) return false;
    if (!accept && !flip && canPay && choice.slots.length) return false;
    const card = flip ? choice.slot.guest.card : choice.card;
    if (flip) {
      if (accept) {
        player.viewers -= choice.cost;
        Object.assign(choice.slot.guest, { faceDown: false, appeared: this.turn, moved: 0 });
      } else {
        this.retire(choice.slot);
      }
    } else {
      player.hand.splice(player.hand.indexOf(card), 1);
      if (accept) {
        player.viewers -= choice.cost;
        const locked = this.effect(slot.broadcast, "broadcast.always.disableIdolActiveAndLockMoveOnEnter").lockMoveOnEnterUntilNextTurn;
        slot.guest = { card, side, appeared: this.turn, moved: 0, lockedUntil: locked ? this.turn + 1 : 0, faceDown: false };
      } else {
        player.rest.push(card);
      }
    }
    this.contentChoice = null;
    this.lastReaction = { kind: choice.kind, card, outcome: accept ? "appeared" : "rest" };
    this.resolveVictory();
    return true;
  }

  finishContentChoice(side) {
    if (this.contentChoice?.side !== side) return false;
    if (this.contentChoice.kind === "peek") {
      return this.finishPeek(side);
    }
    if (this.contentChoice.kind === "preCollab") {
      this.advancePreCollab(this.contentChoice);
      return true;
    }
    if (this.contentChoice.kind === "tabiSearchMode") {
      this.startDeckSearch(side, ["#타비"]);
      return true;
    }
    if (!["return", "summonRest", "summonRestSlot"].includes(this.contentChoice.kind)) return false;
    this.contentChoice = null;
    return true;
  }

  turnTensionDelta(slot) {
    return slot.guest.turnTension?.turn === this.turn ? slot.guest.turnTension.delta : 0;
  }

  changeTensionThisTurn(slot, amount) {
    const guest = slot.guest;
    const base = guest.card.tension + (guest.tensionDelta ?? 0);
    const delta = Math.max(-base, this.turnTensionDelta(slot) + amount);
    guest.turnTension = { turn: this.turn, delta };
  }

  applyAdjacentAppearanceEffect(source) {
    const effect = this.effect(source.guest.card, "character.onAppear.adjacentOppCollabTensionDeltaThisTurn");
    const fetch = this.fieldCharacterEffects(source, "OnAppear").find(({ ref }) => ref === "character.fetchCardsToHandByTags");
    if (fetch) this.startDeckSearch(source.guest.side, fetch.params.allTags, fetch.params.kind);
    const summon = this.effect(source.guest.card, "character.onAppear.callFromRestByTagToEmptyPlatforms");
    if (summon.tag) this.startRestSummon(source.guest.side, summon.tag, summon.maxCount);
    if (!effect.amount) return;
    for (const slot of this.allSlots()) {
      if (slot.guest && !slot.guest.faceDown && slot.guest.side !== source.guest.side && this.adjacentOnBoard(source, slot)) {
        this.changeTensionThisTurn(slot, this.effectAmount(source.guest.side, source.guest.card, effect.amount));
      }
    }
  }

  effectError(side, source, target) {
    if (!this.actionReady(side)) return "현재 행동권으로 효과를 사용할 수 없습니다.";
    const player = this.players[side];
    if (source === null) {

      if (player.idolUsedTurn === this.turn) return "이번 턴에 아이돌 효과를 이미 사용했습니다.";
      if (this.allSlots().some((slot) => slot.guest?.side === side && this.effect(slot.broadcast,
          "broadcast.always.disableIdolActiveAndLockMoveOnEnter").disableIdolActiveForOccupantOwner)) {
        return "방송 효과로 아이돌 효과를 사용할 수 없습니다.";
      }
      if (player.viewers < player.idol.activeCost) return "효과에 필요한 시청자가 부족합니다.";
      if (player.idol.id === "IDOL-STL09") return !target && this.emptyBroadcasts(side).length &&
        this.restSummonCards(side, "#리코", true).length ? "" : "출연 가능한 #리코 캐릭터와 빈 방송이 필요합니다.";
      if (player.idol.id === "IDOL-STL04") return !target && player.main.some((card) => this.tagged(card, "#타비"))
        ? "" : "덱에서 가져올 #타비 카드가 없습니다.";
      if (target?.guest?.side !== side || target.guest.faceDown) return "회복할 내 앞면 캐릭터를 선택하세요.";
      return "";
    }
    if (!source.guest || source.guest.side !== side || source.guest.faceDown) return "내 앞면 캐릭터의 효과만 사용할 수 있습니다.";
    const effect = this.effect(source.guest.card, "character.active.adjacentHpDownAndTensionUpForTag");
    const opposing = this.effect(source.guest.card, "character.active.adjacentOppCollabTensionDeltaThisTurn");
    if (!effect.tag && !opposing.amount) return "사용 가능한 효과가 없거나 웹 이식 중입니다.";
    if (player.viewers < (source.guest.card.activeCost ?? 0)) return "효과에 필요한 시청자가 부족합니다.";
    if (source.guest.activeUsedTurn === this.turn) return "이번 턴에 효과를 이미 사용했습니다.";
    if (!this.adjacentOnBoard(source, target) || !target.guest || target.guest.faceDown ||
        (opposing.amount ? target.guest.side === side : !this.tagged(target.guest.card, effect.tag))) {
      return "효과를 적용할 인접 앞면 캐릭터가 없습니다.";
    }
    return "";
  }

  characterPeek(side, source) {
    const guest = source?.guest;
    const player = this.players[side];
    if (!this.actionReady(side) || !this.allSlots().includes(source) || guest?.side !== side || guest.faceDown ||
        guest.activeUsedTurn === this.turn || !player.main.length || player.viewers < (guest.card.activeCost ?? 0)) return null;
    const params = this.effect(guest.card, "character.active.peekTopAndTakeTaggedContents");
    return params.reveal ? params : null;
  }

  characterDiscardSearch(side, source) {
    const guest = source?.guest;
    const player = this.players[side];
    if (!this.actionReady(side) || !this.allSlots().includes(source) || guest?.side !== side || guest.faceDown ||
        guest.activeUsedTurn === this.turn || !player.hand.length || player.viewers < (guest.card.activeCost ?? 0)) return null;
    return this.effect(guest.card, "character.active.discardOneThenFetchContentByTagFromDeck").tag;
  }

  characterPublicTargets(side, source) {
    const guest = source?.guest;
    if (!this.actionReady(side) || !this.allSlots().includes(source) || guest?.side !== side || guest.faceDown ||
        guest.activeUsedTurn === this.turn || this.players[side].viewers < (guest.card.activeCost ?? 0)) return [];
    if (guest.card.effects?.some(({ ref }) => ref === "character.active.forceBattleTargetAnywhere")) {
      return this.allSlots().filter((slot) => slot.guest && !slot.guest.faceDown && slot.guest.side !== side && this.canParticipateInCollab(slot, source));
    }
    const effect = this.effect(guest.card, "character.active.modifyTaggedOnBoard");
    return effect.tag ? this.allSlots().filter((slot) => slot.guest && !slot.guest.faceDown &&
      this.tagged(slot.guest.card, effect.tag)) : [];
  }

  canUseCharacterEffect(side, source) {
    return Boolean(this.characterPeek(side, source) || this.characterDiscardSearch(side, source) ||
      this.characterPublicTargets(side, source).length || this.effectTargets(side, source).length);
  }

  effectTargets(side, source) {
    return this.allSlots().filter((slot) => !this.effectError(side, source, slot));
  }

  useEffect(side, source, target) {
    const peek = this.characterPeek(side, source);
    if (peek) {
      this.players[side].viewers -= source.guest.card.activeCost ?? 0;
      source.guest.activeUsedTurn = this.turn;
      this.usedAction = true;
      this.startPeek(side, peek, "Content");
      return true;
    }
    const searchTag = this.characterDiscardSearch(side, source);
    if (searchTag) {
      source.guest.activeUsedTurn = this.turn;
      this.usedAction = true;
      this.contentChoice = { side, kind: "discard", remaining: 1, searchTag,
        activationCost: source.guest.card.activeCost ?? 0 };
      return true;
    }
    if (source?.guest?.card.effects?.some(({ ref }) => ref === "character.active.forceBattleTargetAnywhere")) {
      const targets = this.characterPublicTargets(side, source);
      const attacker = target ?? (targets.length === 1 ? targets[0] : null);
      if (!targets.includes(attacker)) return false;
      this.players[side].viewers -= source.guest.card.activeCost ?? 0;
      source.guest.activeUsedTurn = this.turn;
      this.log.unshift(`‘${source.guest.card.name}’ 효과 · ‘${attacker.guest.card.name}’을 합방에 초대.`);
      this.beginCollab(side, attacker, source, true);
      return true;
    }
    if (source && this.effect(source.guest?.card, "character.active.modifyTaggedOnBoard").tag) {
      if (!this.characterPublicTargets(side, source).includes(target)) return false;
      const effect = this.effect(source.guest.card, "character.active.modifyTaggedOnBoard");
      const currentHp = this.hp(target);
      const victim = target.guest;
      victim.hpMaxDelta = (victim.hpMaxDelta ?? 0) + effect.hpMaxDelta;
      this.setHp(target, currentHp + effect.hpMaxDelta);
      const oldTension = victim.card.tension + (victim.tensionDelta ?? 0);
      const delta = this.effectAmount(side, source.guest.card, effect.tensionDelta);
      victim.tensionDelta = Math.max(0, oldTension + delta) - victim.card.tension;
      this.players[side].viewers -= source.guest.card.activeCost ?? 0;
      source.guest.activeUsedTurn = this.turn;
      this.usedAction = true;
      return true;
    }
    const targets = source ? this.effectTargets(side, source) : [target];
    if (!targets.length || (!source && this.effectError(side, source, target))) return false;
    if (source === null) {
      const player = this.players[side];
      player.viewers -= player.idol.activeCost;
      player.idolUsedTurn = this.turn;
      if (player.idol.id === "IDOL-STL09") this.startRestSummon(side, "#리코", 1, true);
      else if (player.idol.id === "IDOL-STL04") {
        this.contentChoice = { kind: "tabiSearchMode", side };
        if (!this.choiceSlots(side).length) this.finishContentChoice(side);
      } else {
        this.heal(target, this.maxHp(target));
        this.log.unshift(`‘${player.idol.name}’ 효과 · ‘${target.guest.card.name}’ 체력 완전 회복.`);
      }
    } else {
      const effect = this.effect(source.guest.card, "character.active.adjacentHpDownAndTensionUpForTag");
      this.players[side].viewers -= source.guest.card.activeCost ?? 0;
      source.guest.activeUsedTurn = this.turn;
      const opposing = this.effect(source.guest.card, "character.active.adjacentOppCollabTensionDeltaThisTurn");
      if (opposing.amount) {
        for (const adjacent of targets) this.changeTensionThisTurn(adjacent, this.effectAmount(side, source.guest.card, opposing.amount));
        this.log.unshift(`‘${source.guest.card.name}’ 효과 · 인접 상대 캐릭터 합방 텐션 감소.`);
      }
      for (const adjacent of effect.tag ? targets : []) {
        const delta = this.effectAmount(side, source.guest.card, -Math.abs(effect.hp));
        this.setHp(adjacent, this.hp(adjacent) + delta);
        adjacent.guest.tensionDelta = (adjacent.guest.tensionDelta ?? 0) + effect.tensionDelta;
        this.log.unshift(`‘${source.guest.card.name}’ 효과 · ‘${adjacent.guest.card.name}’ 체력 ${delta < 0 ? "감소" : "증가"}, 합방 텐션 증가.`);
        this.retireAtZero(adjacent);
      }
    }
    this.usedAction = true;
    this.resolveVictory();
    return true;
  }

  prepGain(side) {
    const base = this.players[side].idol.baseViewersPerPrep;
    let gain = base;
    for (const platform of Object.values(this.players)) {
      for (const slot of platform.slots) {
        if (!slot.guest) continue;
        const { card } = slot.guest;
        if (platform === this.players[side] && !slot.guest.faceDown) {
          const amount = this.effect(card, "character.passive.reduceOwnerPrepViewers").amount ?? 0;
          gain += this.effectAmount(slot.guest.side, card, amount);
        }
        if (slot.guest.side !== side) continue;
        const tagged = this.effect(slot.broadcast, "broadcast.always.taggedOccupantPrepViewersBonus");
        const broadcastBonus = tagged.tag ? (!slot.guest.faceDown && card.hashtags?.includes(tagged.tag) ? tagged.amount : 0)
          : slot.broadcast.viewersModifier ?? 0;
        gain += base + broadcastBonus;
        if (slot.guest.faceDown) continue;
        const adjacentBonus = this.effect(card, "character.passive.viewersBonusIfAdjacentToTag");
        if (adjacentBonus.tag && platform.slots.some((neighbor) => this.adjacent(slot, neighbor) &&
            neighbor.guest?.side === side && !neighbor.guest.faceDown && neighbor.guest.card.hashtags?.includes(adjacentBonus.tag))) {
          gain += adjacentBonus.amount;
        }
      }
    }
    return Math.max(0, gain);
  }

  completeAction() {
    if (!this.afterCollab) this.nextSearch();
    if (!this.usedAction && !this.contentChoice && !this.afterCollab && this.phase === "main") this.resolveVictory();
    if (this.usedAction && !this.extraMove && !this.contentChoice && !this.afterCollab) {
      if (this.phase === "main") this.resolveVictory();
      return this.finishAction(this.actor);
    }
    return false;
  }

  finishAction(side) {
    if (this.phase !== "main" || this.actor !== side || this.afterCollab || this.contentChoice) return false;
    this.extraMove = null;
    this.passes = this.usedAction ? 0 : this.passes + 1;
    this.log.unshift(`${this.name(side)} ${this.usedAction ? "행동 종료" : "패스"}`);
    this.usedAction = false;
    if (this.passes === 2) {
      for (const slot of this.allSlots()) {
        if (slot.broadcastLockUntil !== this.turn || !slot.content) continue;
        this.removeContent(slot);
      }
      for (const { guest } of this.allSlots()) {
        if (guest?.controlReturn?.turn !== this.turn) continue;
        guest.side = guest.controlReturn.side;
        delete guest.controlReturn;
      }
      this.turn++;
      this.passes = 0;
      this.actor = this.first;
      for (const [owner, player] of Object.entries(this.players)) {
        const next = player.main.shift();
        if (next) player.hand.push(next);
        player.viewers += this.prepGain(owner);
      }
      this.log.unshift(`${this.turn}턴 준비 단계 · 손패 드로우 및 시청자 획득.`);
      this.nextSearch();
      if (!this.contentChoice) this.resolveVictory();
    } else {
      this.actor = this.opponent(side);
    }
    return true;
  }

  resolveVictory() {
    const { player, enemy } = this.players;
    if (!this.tiebreak && Math.max(player.viewers, enemy.viewers) < 100000) return;
    if (player.viewers === enemy.viewers) {
      this.tiebreak = true;
      return;
    }
    this.winner = player.viewers > enemy.viewers ? "player" : "enemy";
    this.phase = "finished";
    this.log.unshift(this.winner === "player" ? "승리했습니다." : "상대가 승리했습니다.");
  }
}

if (typeof module !== "undefined" && module.exports) module.exports = BroadcastMatch;

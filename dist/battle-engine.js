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
    this.winner = null;
    this.afterCollab = null;
    this.contentChoice = null;
    this.lastReaction = null;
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
        !["character.onAppear.adjacentOppCollabTensionDeltaThisTurn", "character.fetchCardsToHandByTags"].includes(effect.ref))) return "이 카드의 출연 효과는 웹 이식 중입니다.";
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
    const hp = this.rawHp(from);
    from.guest = null;
    to.guest = guest;
    guest.hp = Math.min(hp, this.rawMaxHp(to));
    guest.moved = this.turn;
    if (this.effect(to.broadcast, "broadcast.always.disableIdolActiveAndLockMoveOnEnter").lockMoveOnEnterUntilNextTurn) {
      guest.lockedUntil = this.turn + 1;
    }
    const bonus = this.effect(from.broadcast, "broadcast.always.gainViewersWhenOccupantLeaves").amount ?? 0;
    this.players[side].viewers += bonus;
    this.usedAction = true;
    this.log.unshift(`‘${guest.card.name}’ 이동 · ${this.name(toSide)} 방송 슬롯 (${to.x}, ${to.y})`);
    this.resolveVictory();
    if (this.phase === "main" && !secondStep && !this.broadcastLocked(to) && !(guest.lockedUntil >= this.turn) &&
        guest.card.effects?.some(({ ref }) => ref === "character.passive.doubleStepMoveNoJump")) {
      this.extraMove = to;
      const hasFollowup = Object.entries(this.players).some(([key, player]) => player.slots.some((slot) =>
        this.canMove(side, toSide, to, key, slot) || this.canCollab(side, toSide, to, key, slot)));
      if (!hasFollowup) this.extraMove = null;
    }
    return true;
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
  hp(slot, location = slot) {
    const hp = this.rawHp(slot);
    return hp > 0 ? Math.max(0, hp + (this.lasting(location, slot.guest).hp ?? 0)) : 0;
  }
  tension(slot, location = slot) {
    const { card, side } = slot.guest;
    let total = card.tension + (slot.guest.tensionDelta ?? 0) + this.turnTensionDelta(slot) + (this.lasting(location, slot.guest).tension ?? 0);
    const platform = Object.values(this.players).find((player) => player.slots.includes(slot));
    for (const neighbor of platform.slots) {
      if (!this.adjacent(slot, neighbor) || !neighbor.guest || neighbor.guest.faceDown || this.rawHp(neighbor) <= 0) continue;
      const effect = this.effect(neighbor.guest.card, "character.passive.adjacentCollabTensionDeltaForTag");
      if (this.tagged(card, effect.tag)) total += effect.amount;
    }
    const passive = this.players[side].idol.passive?.find((effect) => effect.ref === "idol.passive.collabTensionByCurrentHpForTag");
    if (this.players[side].slots.includes(location) && this.tagged(card, passive?.params.tag)) total += this.hp(slot, location);
    return Math.max(0, total);
  }

  canStartFrom(side, slot) {
    const guest = slot?.guest;
    if (this.extraMove) return this.phase === "main" && this.actor === side && this.extraMove === slot &&
      guest?.side === side && !guest.faceDown && !this.broadcastLocked(slot) && !(guest.lockedUntil >= this.turn);
    if (!this.actionReady(side) || guest?.side !== side || guest.faceDown ||
        guest.moved === this.turn || guest.lockedUntil >= this.turn) return false;
    const passive = this.players[side].idol.passive?.find((effect) => effect.ref === "idol.passive.allowActionOnAppearByTag");
    return guest.appeared !== this.turn || this.tagged(guest.card, passive?.params.tag);
  }

  canCollab(side, fromSide, from, toSide, to) {
    if (!this.canStartFrom(side, from) || !this.players[fromSide]?.slots.includes(from) ||
        !this.players[toSide]?.slots.includes(to) || !to.broadcast || !to.guest ||
        to.guest.side === side || (from.guest.attackForbiddenUntil ?? 0) >= this.turn) return false;
    return fromSide === toSide ? this.adjacent(from, to) : from.y === 2 && to.y === 2 && from.x + to.x === 4;
  }

  effectAmount(side, card, amount) {
    const invert = this.players[side].negativeInvert;
    return amount < 0 && invert?.turn === this.turn && this.tagged(card, invert.tag) ? -amount : amount;
  }

  retire(slot) {
    const { card, side } = slot.guest;
    const player = this.players[side];
    player.rest.push(card);
    slot.guest = null;
    const gain = this.effect(card, "character.rest.gainViewers").amount ?? 0;
    const loss = -Math.abs(this.effect(card, "character.rest.loseViewers").amount ?? 0);
    const leave = this.effect(slot.broadcast, "broadcast.always.gainViewersWhenOccupantLeaves").amount ?? 0;
    player.viewers = Math.max(0, player.viewers + gain + this.effectAmount(side, card, loss) + leave);
  }

  collabSilenced(slot) {
    return slot?.guest?.collabSilencedTurn === this.turn;
  }

  broadcastLocked(slot) {
    return (slot?.broadcastLockUntil ?? 0) >= this.turn;
  }

  preventLockedCollabKO(slot, location = slot) {
    if (this.broadcastLocked(slot) && this.hp(slot, location) <= 0) slot.guest.hp = 1;
  }

  canStayAtZero(slot) {
    const { card, side } = slot.guest;
    const passive = this.players[side].idol.passive?.find((effect) => effect.ref === "idol.passive.collabNoKOByTag");
    return this.tagged(card, passive?.params.tag);
  }

  collab(side, fromSide, from, toSide, to) {
    if (!this.canCollab(side, fromSide, from, toSide, to)) return null;
    this.extraMove = null;
    return this.resolveCollab(side, from, to);
  }

  resolveCollab(side, from, to, forced = false) {
    const guest = from.guest;
    const host = to.guest;
    const hidden = host.faceDown;
    host.faceDown = false;
    const result = { side, participants: [guest, host], cards: [guest.card, host.card],
      before: [this.hp(from, to), this.hp(to)], tension: [this.tension(from, to), this.tension(to)],
      counter: false, defeated: [false, false] };
    to.guest.hp = Math.max(0, this.rawHp(to) - result.tension[0] * (hidden ? 2 : 1));
    this.preventLockedCollabKO(to);
    result.defeated[1] = this.hp(to) <= 0 && !this.canStayAtZero(to);
    result.counter = !hidden && !result.defeated[1];
    if (result.counter) {
      from.guest.hp = Math.max(0, this.rawHp(from) - result.tension[1]);
      this.preventLockedCollabKO(from, to);
      result.defeated[0] = this.hp(from, to) <= 0 && !this.canStayAtZero(from);
    }
    result.after = [this.hp(from, to), this.hp(to)];
    if (result.defeated[1]) this.retire(to);
    if (result.defeated[0]) this.retire(from);
    if (!result.defeated[0]) {
      if (!forced || result.defeated[1]) guest.moved = this.turn;
      if (result.defeated[1] && !this.broadcastLocked(from)) {
        const hp = this.rawHp(from);
        from.guest = null;
        to.guest = guest;
        guest.hp = Math.min(hp, this.rawMaxHp(to));
        if (this.effect(to.broadcast, "broadcast.always.disableIdolActiveAndLockMoveOnEnter").lockMoveOnEnterUntilNextTurn) {
          guest.lockedUntil = this.turn + 1;
        }
        this.players[guest.side].viewers += this.effect(from.broadcast, "broadcast.always.gainViewersWhenOccupantLeaves").amount ?? 0;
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
        this.log.unshift(`‘${defeated.card.name}’ 휴식 효과 · ‘${survivor.card.name}’ 합방 텐션 ${previous - next} 감소.`);
      }
    }
    this.usedAction = true;
    this.afterCollab = result;
    this.log.unshift(`‘${guest.card.name}’ · ‘${host.card.name}’ 합방 종료.`);
    return result;
  }

  collabContent(side, index) {
    const result = this.afterCollab;
    const player = this.players[side];
    const card = player.hand[index];
    if (!result || card?.contentType !== "Collab" || player.viewers < card.cost) return null;
    const ref = card.effects?.find((effect) => effect.timing === "PostCollab")?.ref;
    const heal = ref === "content.postCollabHealOwnParticipant";
    if (!heal && ref !== "content.forbidOpponentAttackUntilNextTurn") return null;
    const participant = result.participants.find((guest) => (guest.side === side) === heal);
    const slot = this.allSlots().find((slot) => slot.guest === participant);
    if (!slot || this.hp(slot) <= 0) return null;
    if (heal && this.rawHp(slot) >= this.rawMaxHp(slot)) return null;
    return { card, slot, heal };
  }

  useCollabContent(side, index) {
    const use = this.collabContent(side, index);
    if (!use) return false;
    const player = this.players[side];
    player.viewers -= use.card.cost;
    player.rest.push(...player.hand.splice(index, 1));
    if (use.heal) {
      this.heal(use.slot, this.effect(use.card, "content.postCollabHealOwnParticipant").amount);
    } else {
      use.slot.guest.attackForbiddenUntil = this.turn + 1;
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
    slot.guest.hp = Math.min(this.rawMaxHp(slot), this.rawHp(slot) + amount + bonus);
  }

  contentError(side, index, slot) {
    const player = this.players[side];
    const card = player.hand[index];
    if (!this.actionReady(side)) return "현재 행동권으로 콘텐츠를 사용할 수 없습니다.";
    if (card?.kind !== "Content") return "콘텐츠 카드를 선택하세요.";
    if (card.contentType === "Collab") return "이 콘텐츠는 지정된 합방 타이밍에 사용합니다.";
    if (player.viewers < card.cost) return "콘텐츠에 필요한 시청자가 부족합니다.";
    const ref = card.effects?.[0]?.ref;
    if (ref === "content.lockBroadcastIdNoMoveNoKOUntilNextEnd") {
      const tag = this.effect(card, ref).requireTag;
      const controlsTag = this.allSlots().some(({ guest }) => guest?.side === side && !guest.faceDown && this.tagged(guest.card, tag));
      return controlsTag && this.allSlots().includes(slot) && slot.broadcast ? "" : "앞면 #타비를 컨트롤한 상태에서 방송 슬롯을 선택하세요.";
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
      player.rest.push(card);
    } else if (card.contentType === "Lasting") {
      slot.content = { card, side };
    } else {
      player.rest.push(card);
      if (ref === "content.peekTopAndTakeTaggedCharacterOrBottom") {
        this.startPeek(side, card.effects[0].params, "Character", true);
      } else if (ref === "content.invertNegativeAmountForTagThisTurn") {
        player.negativeInvert = { tag: card.effects[0].params.tag, turn: this.turn };
      } else if (ref === "content.silenceCharacterCollabThisTurn") {
        slot.guest.collabSilencedTurn = this.turn;
        this.log.unshift(`‘${slot.guest.card.name}’ · 이번 턴 합방 전후 효과 제한.`);
      } else if (ref === "content.forceOpponentFlipOrSack") {
        const opponent = this.opponent(side);
        const cost = slot.guest.card.appearCost * 2;
        this.contentChoice = { side: opponent, kind: "forcedFlip", slot, cost };
        if (this.players[opponent].viewers < cost) this.resolveReaction(opponent, false);
      } else if (ref === "content.forceOpponentSummonOrSackFromHand") {
        const opponent = this.opponent(side);
        const rival = this.players[opponent];
        const selected = rival.hand[Math.floor(this.random() * rival.hand.length)];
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
          this.players[installed.content.side].rest.push(installed.content.card);
          installed.content = null;
        }
      }
    }
    this.usedAction = true;
    this.log.unshift(`‘${card.name}’ ${card.contentType === "Lasting" && ref !== "content.lockBroadcastIdNoMoveNoKOUntilNextEnd" ? "설치" : "사용"}.`);
    return true;
  }

  startPeek(side, params, kind, publicReveal = false) {
    const revealed = this.players[side].main.slice(0, params.reveal);
    const cost = params.extraCostPer ?? 0;
    const tags = params.allTags ?? [params.tag];
    const eligible = revealed.filter((card) => card.kind === kind && tags.every((tag) => this.tagged(card, tag)));
    if (publicReveal) this.publicReveal = { side, cards: revealed };
    this.contentChoice = { side, kind: "peek", revealed, eligible, cost, publicReveal, remaining: 1 };
  }

  finishPeek(side, card) {
    const choice = this.contentChoice;
    const player = this.players[side];
    const top = player.main.splice(0, choice.revealed.length);
    if (card) {
      const index = top.indexOf(card);
      player.hand.push(...top.splice(index, 1));
      player.viewers -= choice.cost;
    }
    player.main.push(...top);
    this.contentChoice = null;
    return true;
  }

  startDeckSearch(side, tags, kind) {
    const eligible = this.players[side].main.filter((card) =>
      card.kind === kind && tags.every((tag) => this.tagged(card, tag)));
    this.contentChoice = eligible.length ? { side, kind: "search", eligible, remaining: 1 } : null;
  }

  contentCandidates(side) {
    const choice = this.contentChoice;
    if (!choice || choice.side !== side) return [];
    if (choice.kind === "peek") return this.players[side].viewers >= choice.cost ? choice.eligible : [];
    if (choice.kind === "search") return choice.eligible;
    if (!["discard", "return"].includes(choice.kind)) return [];
    const player = this.players[side];
    return choice.kind === "discard" ? player.hand : player.rest.slice(0, choice.eligible);
  }

  chooseContentCard(side, index) {
    const choice = this.contentChoice;
    if (!choice || choice.side !== side || !Number.isInteger(index) || !this.contentCandidates(side)[index]) return false;
    if (choice.kind === "peek") return this.finishPeek(side, this.contentCandidates(side)[index]);
    const player = this.players[side];
    if (choice.kind === "search") {
      player.hand.push(...player.main.splice(player.main.indexOf(choice.eligible[index]), 1));
      this.contentChoice = null;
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
      return !this.contentCandidates(side).length && this.finishPeek(side);
    }
    if (this.contentChoice.kind !== "return") return false;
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
    const fetch = source.guest.card.effects?.find(({ ref, timing }) =>
      timing === "OnAppear" && ref === "character.fetchCardsToHandByTags");
    if (fetch) this.startDeckSearch(source.guest.side, fetch.params.allTags, fetch.params.kind);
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
      if (!player.idol.active?.some((effect) => effect.ref === "idol.active.fullHealOneControlled")) return "이 아이돌 효과는 웹 이식 중입니다.";
      if (player.idolUsedTurn === this.turn) return "이번 턴에 아이돌 효과를 이미 사용했습니다.";
      if (this.allSlots().some((slot) => slot.guest?.side === side && this.effect(slot.broadcast,
          "broadcast.always.disableIdolActiveAndLockMoveOnEnter").disableIdolActiveForOccupantOwner)) {
        return "방송 효과로 아이돌 효과를 사용할 수 없습니다.";
      }
      if (player.viewers < player.idol.activeCost) return "효과에 필요한 시청자가 부족합니다.";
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
      return this.allSlots().filter((slot) => slot.guest && !slot.guest.faceDown && slot.guest.side !== side);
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
      this.resolveCollab(side, attacker, source, true);
      return true;
    }
    if (source && this.effect(source.guest?.card, "character.active.modifyTaggedOnBoard").tag) {
      if (!this.characterPublicTargets(side, source).includes(target)) return false;
      const effect = this.effect(source.guest.card, "character.active.modifyTaggedOnBoard");
      const currentHp = this.rawHp(target);
      const victim = target.guest;
      victim.hpMaxDelta = (victim.hpMaxDelta ?? 0) + effect.hpMaxDelta;
      victim.hp = Math.min(currentHp, this.rawMaxHp(target));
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
      this.heal(target, this.rawMaxHp(target));
      this.log.unshift(`‘${player.idol.name}’ 효과 · ‘${target.guest.card.name}’ 체력 완전 회복.`);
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
        adjacent.guest.hp = Math.max(0, Math.min(this.rawMaxHp(adjacent), this.rawHp(adjacent) + delta));
        adjacent.guest.tensionDelta = (adjacent.guest.tensionDelta ?? 0) + effect.tensionDelta;
        this.log.unshift(`‘${source.guest.card.name}’ 효과 · ‘${adjacent.guest.card.name}’ 체력 ${delta < 0 ? "감소" : "증가"}, 합방 텐션 증가.`);
        if (this.hp(adjacent) <= 0) this.retire(adjacent);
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
        if (slot.guest?.side !== side) continue;
        const { card } = slot.guest;
        const tagged = this.effect(slot.broadcast, "broadcast.always.taggedOccupantPrepViewersBonus");
        const broadcastBonus = tagged.tag ? (!slot.guest.faceDown && card.hashtags?.includes(tagged.tag) ? tagged.amount : 0)
          : slot.broadcast.viewersModifier ?? 0;
        gain += base + broadcastBonus;
        if (slot.guest.faceDown) continue;
        gain += this.effect(card, "character.passive.reduceOwnerPrepViewers").amount ?? 0;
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
    if (this.usedAction && !this.extraMove) return this.finishAction(this.actor);
    return false;
  }

  finishAction(side) {
    if (this.phase !== "main" || this.actor !== side || this.afterCollab || this.contentChoice) return false;
    this.extraMove = null;
    this.passes = this.usedAction ? 0 : this.passes + 1;
    this.log.unshift(`${this.name(side)} ${this.usedAction ? "행동 종료" : "패스"}`);
    this.usedAction = false;
    if (this.passes === 2) {
      this.turn++;
      this.passes = 0;
      this.actor = this.first;
      for (const [owner, player] of Object.entries(this.players)) {
        const next = player.main.shift();
        if (next) player.hand.push(next);
        player.viewers += this.prepGain(owner);
      }
      this.log.unshift(`${this.turn}턴 준비 단계 · 손패 드로우 및 시청자 획득.`);
      this.resolveVictory();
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

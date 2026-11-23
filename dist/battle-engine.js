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
    this.winner = null;
    this.tiebreak = false;
    this.log = ["양쪽이 시작 손패를 5장씩 뽑았습니다. 방송 카드를 설치하세요."];
  }

  createSide(deck) {
    const main = [...deck.Main];
    for (let index = main.length - 1; index > 0; index--) {
      const other = Math.floor(this.random() * (index + 1));
      [main[index], main[other]] = [main[other], main[index]];
    }
    return {
      idol: deck.Idol[0], main, hand: main.splice(0, 5), broadcasts: [...deck.Broadcast],
      rest: [], viewers: 0,
      slots: [1, 2, 3].flatMap((x) => [1, 2].map((y) => ({ x, y, broadcast: null, guest: null }))),
    };
  }

  opponent(side) { return side === "player" ? "enemy" : "player"; }
  name(side) { return side === "player" ? "내" : "상대"; }
  slot(side, x, y) { return this.players[side].slots.find((slot) => slot.x === x && slot.y === y); }
  adjacent(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1; }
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

  effect(card, ref) { return card.effects?.find((effect) => effect.ref === ref)?.params ?? {}; }

  appearError(side, index, slot) {
    const player = this.players[side];
    const card = player.hand[index];
    if (this.phase !== "main" || this.actor !== side || this.usedAction) return "현재 행동권으로 출연할 수 없습니다.";
    if (card?.kind !== "Character") return "캐릭터 카드만 출연할 수 있습니다.";
    if (!player.slots.includes(slot) || !slot.broadcast || slot.guest) return "내 방송이 설치된 빈 슬롯을 선택하세요.";
    if (card.effects?.some((effect) => effect.timing === "OnAppear")) return "이 카드의 출연 효과는 웹 이식 중입니다.";
    if (player.viewers < card.appearCost) return "출연에 필요한 시청자가 부족합니다.";
    return "";
  }

  appear(side, index, slot) {
    if (this.appearError(side, index, slot)) return false;
    const player = this.players[side];
    const [card] = player.hand.splice(index, 1);
    player.viewers -= card.appearCost;
    slot.guest = { card, side, appeared: this.turn, moved: 0, lockedUntil: 0 };
    this.usedAction = true;
    this.log.unshift(`‘${card.name}’ 앞면 출연 · 시청자 −${card.appearCost.toLocaleString("ko-KR")}`);
    return true;
  }

  canMove(side, fromSide, from, toSide, to) {
    const guest = from?.guest;
    if (this.phase !== "main" || this.actor !== side || this.usedAction || guest?.side !== side ||
        !this.players[fromSide]?.slots.includes(from) || !this.players[toSide]?.slots.includes(to) ||
        guest.appeared === this.turn || guest.moved === this.turn || guest.lockedUntil >= this.turn ||
        !to?.broadcast || to.guest) return false;
    if (guest.card.effects?.some((effect) => effect.ref === "character.passive.doubleStepMoveNoJump")) return false;
    return fromSide === toSide ? this.adjacent(from, to) : from.y === 2 && to.y === 2 && from.x + to.x === 4;
  }

  move(side, fromSide, from, toSide, to) {
    if (!this.canMove(side, fromSide, from, toSide, to)) return false;
    const guest = from.guest;
    from.guest = null;
    to.guest = guest;
    guest.moved = this.turn;
    if (this.effect(to.broadcast, "broadcast.always.disableIdolActiveAndLockMoveOnEnter").lockMoveOnEnterUntilNextTurn) {
      guest.lockedUntil = this.turn + 1;
    }
    const bonus = this.effect(from.broadcast, "broadcast.always.gainViewersWhenOccupantLeaves").amount ?? 0;
    this.players[side].viewers += bonus;
    this.usedAction = true;
    this.log.unshift(`‘${guest.card.name}’ 이동 · ${this.name(toSide)} 방송 슬롯 (${to.x}, ${to.y})`);
    this.resolveVictory();
    return true;
  }

  hp(slot) {
    return Math.max(0, slot.guest.card.hpMax +
      (this.effect(slot.broadcast, "broadcast.always.prepViewersAndOccupantHpDelta").hpMaxDelta ?? 0));
  }

  prepGain(side) {
    const base = this.players[side].idol.baseViewersPerPrep;
    let gain = base;
    for (const platform of Object.values(this.players)) {
      for (const slot of platform.slots) {
        if (slot.guest?.side !== side) continue;
        const { card } = slot.guest;
        const tagged = this.effect(slot.broadcast, "broadcast.always.taggedOccupantPrepViewersBonus");
        const broadcastBonus = tagged.tag ? (card.hashtags?.includes(tagged.tag) ? tagged.amount : 0)
          : slot.broadcast.viewersModifier ?? 0;
        gain += base + broadcastBonus;
        gain += this.effect(card, "character.passive.reduceOwnerPrepViewers").amount ?? 0;
        const adjacentBonus = this.effect(card, "character.passive.viewersBonusIfAdjacentToTag");
        if (adjacentBonus.tag && platform.slots.some((neighbor) => this.adjacent(slot, neighbor) &&
            neighbor.guest?.side === side && neighbor.guest.card.hashtags?.includes(adjacentBonus.tag))) {
          gain += adjacentBonus.amount;
        }
      }
    }
    return Math.max(0, gain);
  }

  finishAction(side) {
    if (this.phase !== "main" || this.actor !== side) return false;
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

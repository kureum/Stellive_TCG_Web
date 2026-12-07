"use strict";

const byId = (id) => document.getElementById(id);
const format = (value) => value.toLocaleString("ko-KR");
const cards = new Map(
  [catalog.idols, catalog.broadcasts, catalog.characters, catalog.contents]
    .flat().map((card) => [card.id, card])
);
const kind = { Idol: "아이돌", Broadcast: "방송", Character: "캐릭터", Content: "콘텐츠" };
const art = (id) => "../assets/" + (availableArt.has(id) ? id : "Card_Backside") + ".webp";
const parameters = new URLSearchParams(location.search);
const online = parameters.get("online") === "1";
const tutorial = !online && parameters.get("tutorial") === "1";
const preset = Number(parameters.get("preset"));
const savedIds = Number.isInteger(preset) && preset >= 1 && preset <= 5
  ? deckRules.readPresets(cards)[preset - 1] : null;
const savedDeck = savedIds && deckRules.inspect(savedIds, cards);
const playerDeck = savedDeck && !savedDeck.error ? savedDeck.groups : deckRules.reviewDeck("IDOL-STL04", cards, catalog);
const enemyDeck = deckRules.reviewDeck("IDOL-STL10", cards, catalog);
let match;
let opponentTimer;
let practiceResultShown = false;
let selection;
let target;
let setupSlot;
let detailSource;
const displayedViewers = new Map();

function buttonForSlot(action, side, slot, label) {
  const disclosure = action === "setup" ? ' aria-controls="broadcast-setup" aria-expanded="false"' : "";
  return `<button class="slot-action"${disclosure} data-action="${action}" data-side="${side}" data-x="${slot.x}" data-y="${slot.y}">${label}</button>`;
}

function statValue(value, original) {
  if (value === original) return String(value);
  const direction = value > original ? "raised" : "lowered";
  return `<span class="stat-${direction}">${value}</span>`;
}

function slotCharacter(side, slot) {
  return byId(side).querySelector(`[data-slot-side="${side}"][data-x="${slot.x}"][data-y="${slot.y}"]`);
}

function animateMove(origin, destination) {
  if (!origin || !destination?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const end = destination.getBoundingClientRect();
  const x = origin.left - end.left;
  const y = origin.top - end.top;
  const distance = Math.hypot(x, y);
  if (distance < 1) return;
  destination.classList.add("card-moving");
  const animation = destination.animate(
    [{ translate: `${x}px ${y}px` }, { translate: "0px 0px" }],
    { duration: battlePresentation.duration(Math.min(580, Math.max(300, 220 + distance * 0.75))), easing: "cubic-bezier(.25,.6,.3,1)" }
  );
  const cleanup = () => destination.classList.remove("card-moving");
  animation.finished.then(cleanup, cleanup);
}

function cardButton(id, rotated = false, attributes = "", faceDown = false, layer = "") {
  const card = cards.get(id);
  const image = faceDown ? "../assets/Card_Backside.webp" : art(id);
  return `<button class="card${rotated ? " rotated" : ""}${layer ? " " + layer : ""}" data-card="${id}" aria-label="${card.name} 상세" aria-pressed="${id === selection}" ${attributes}><img src="${image}" alt=""></button>`;
}

function viewerDigits(previous, current) {
  const next = format(current);
  if (previous === undefined || previous === current) return next;
  const old = format(previous);
  const direction = current > previous ? "up" : "down";
  const length = Math.max(old.length, next.length);
  const before = old.padStart(length);
  const after = next.padStart(length);
  const digits = [...after].map((digit, index) => {
    const prior = before[index];
    if (digit === prior) return digit.trim();
    const leaving = digit === " ";
    const comma = prior === "," || digit === ",";
    const types = `viewer-reel viewer-${direction}${leaving ? " viewer-leaving" : ""}${comma ? " viewer-separator" : ""}`;
    return `<span class="${types}"><span class="viewer-old">${prior}</span><span class="viewer-new">${digit}</span></span>`;
  }).join("");
  return `<span class="sr-only">${next}</span><span aria-hidden="true">${digits}</span>`;
}

function boardChoice() {
  const choice = match.contentChoice;
  if (!choice || (!online && choice.side !== "player")) return null;
  if (choice.kind === "forcedSummon") {
    const card = online ? cards.get(choice.card.cardId) : choice.card;
    return { hint: `‘${card.name}’ · 시청자 ${format(choice.cost)}명을 내고 출연할 방송을 선택하세요.`, label: "출연" };
  }
  return {
    summonRestSlot: { hint: "휴식 존에서 가져온 캐릭터가 출연할 방송을 선택하세요.", label: "출연", skip: "선택 마치기" },
    tabiSearchMode: { hint: "퇴장시킬 #뿡댕이 캐릭터를 선택하세요.", label: "퇴장 대상", skip: "#타비만 가져오기" },
    compassMove: { hint: "나침반으로 이동할 방송을 선택하세요. 합방 가능한 방송은 붉게 표시돼요.", label: "이동" },
  }[choice.kind] ?? null;
}

function drawSide(key) {
  const side = match.players[key];
  const viewers = viewerDigits(displayedViewers.get(key), side.viewers);
  displayedViewers.set(key, side.viewers);
  const enemy = key === "enemy";
  const label = enemy ? "상대" : "나";
  const columns = enemy ? [3, 2, 1] : [1, 2, 3];
  const rows = enemy ? [1, 2] : [2, 1];
  const slots = rows.flatMap((y) => columns.map((x) => {
    const slot = match.slot(key, x, y);
    const coordinate = `data-x="${x}" data-y="${y}"`;
    if (!slot.broadcast) {
      const action = !enemy && match.canInstall(key, slot)
        ? buttonForSlot("setup", key, slot, "방송 설치") : "<small>빈 방송 슬롯</small>";
      return `<div class="slot empty" ${coordinate}><span class="empty-mark" aria-hidden="true">◇</span>${action}</div>`;
    }
    const guest = slot.guest;
    let character = "";
    if (guest?.faceDown && guest.side === "enemy") {
      character = '<div class="card rotated slot-character-card" aria-label="상대 뒷면 캐릭터" role="img"><img src="../assets/Card_Backside.webp" alt=""></div>';
    } else if (guest) {
      character = cardButton(guest.card.id, guest.side === "enemy", `data-slot-side="${key}" ${coordinate}`, guest.faceDown, "slot-character-card");
    }
    const stats = guest && !guest.faceDown
      ? `<span class="stats"><span>체력 <b>${statValue(match.hp(slot), guest.card.hpMax)}</b></span><span>텐션 <b>${statValue(match.tension(slot), guest.card.tension)}</b></span></span>` : "";
    let status = "";
    let highlighted;
    const mark = (action, label) => {
      highlighted = label.includes("합방") ? "collab" : label.includes("이동") ? "move" : action;
      return `<button class="slot-target" data-action="${action}" data-side="${key}" ${coordinate} aria-label="${label} 위치 (${x}, ${y})"><span aria-hidden="true">${label}</span></button>`;
    };
    const pending = boardChoice();
    if (pending) {
      if (match.choiceSlots("player").includes(slot)) {
        const collab = match.contentChoice.kind === "compassMove" && slot.guest;
        status = mark("choose-slot", collab ? "합방" : pending.label);
      }
    } else if (target?.type === "appear" && key === "player" && !match.appearError("player", target.index, slot, target.faceDown)) {
      status = mark(target.faceDown ? "face-down" : "appear", target.faceDown ? "뒷면 출연" : "앞면 출연");
    } else if (target?.type === "flip" && target.slot === slot) {
      status = mark("flip", "플립 출연");
    } else if (target?.type === "move") {
      if (match.canMove("player", target.side, target.slot, key, slot)) {
        status = mark("move", match.extraMove ? "추가 이동" : "이동");
      } else if (match.canCollab("player", target.side, target.slot, key, slot)) {
        status = mark("collab", match.extraMove ? "추가 합방" : "합방");
      }
    } else if (target?.type === "content" && !match.contentError("player", target.index, slot)) {
      status = mark("content", match.players.player.hand[target.index].effects?.[0]?.ref === "content.lasting.buffTagTensionAndHp" ? "콘텐츠 설치" : "대상 선택");
    } else if (target?.type === "effect" && (target.source
        ? match.characterPublicTargets("player", target.source).includes(slot) : !match.effectError("player", null, slot))) {
      status = mark("effect", target.label ?? "효과 대상");
    }
    const broadcast = cardButton(slot.broadcast.id, false, `data-platform-owner="${key}"`, false, "slot-broadcast-card");
    const content = slot.content
      ? cardButton(slot.content.card.id, slot.content.side === "enemy", `data-platform-owner="${slot.content.side}"`,
        false, guest ? "slot-content-card tucked" : "slot-content-card") : "";
    const labels = [];
    if (match.broadcastLocked(slot)) labels.push("이동·퇴장 방지");
    if (match.collabSilenced(slot)) labels.push("합방 전후 효과 제한");
    const locked = labels.length ? `<span class="slot-lock">${labels.join(" · ")}</span>` : "";
    const isSource = pending ? match.contentChoice.source === slot || Boolean(slot.id && match.contentChoice.sourceSlotId === slot.id)
      : target?.slot === slot || target?.source === slot;
    return `<div class="slot occupied${highlighted ? " can-target" : ""}" ${coordinate} data-target-kind="${highlighted ?? ""}"${isSource ? " data-action-source" : ""}>
      <div class="slot-art">${broadcast}${content}${character}</div>
      ${stats}${locked}${status ? `<div class="slot-controls">${status}</div>` : ""}
    </div>`;
  }));
  const idolName = enemy ? `<b>${side.idol.name}</b>` : "";
  const idol = `${idolName}<div class="idol-card-space">${cardButton(side.idol.id, enemy, enemy ? "" : 'data-idol="player"')}</div>`;
  byId(key).innerHTML = `<div class="identity"><small>${label}${enemy ? " · 손패 " + side.hand.length + "장" : ""}</small>${idol}<div class="viewers">시청자<strong>${viewers}</strong></div></div>
    <div class="lanes" aria-label="${label} 방송 슬롯">${slots.join("")}</div>
    <div class="zones">
      <button class="zone-btn" data-side="${key}" data-zone="deck">덱 <b>${side.main.length}</b></button>
      <button class="zone-btn" data-side="${key}" data-zone="broadcastDeck">방송 덱 <b>${side.broadcasts.length}</b></button>
      <button class="zone-btn" data-side="${key}" data-zone="rest">휴식 존 <b>${side.rest.length}</b></button>
    </div>`;
}

function showTab(isLog) {
  byId("detail").hidden = isLog;
  byId("log").hidden = !isLog;
  byId("detail-tab").setAttribute("aria-pressed", !isLog);
  byId("log-tab").setAttribute("aria-pressed", isLog);
}

function viewerShortage(cost) {
  const missing = cost - match.players.player.viewers;
  return missing > 0 ? `시청자 ${format(missing)}명이 더 필요해요.` : "";
}

function detailAction(card, source) {
  if (!source || (source.slot && (source.slot.guest?.side !== "player" || source.slot.guest.card !== card))) return "";
  const { index, slot, idol } = source;
  if (index !== undefined && match.players.player.hand[index] !== card) return "";
  const reasons = online ? snapshot.private.detailReasons : null;
  const unavailable = online && snapshot.disconnected.length ? "연결이 복구되면 다시 행동할 수 있어요."
    : !match.actionReady("player") ? "내 행동권에 사용할 수 있어요." : "";
  if (index !== undefined && card.kind === "Character") {
    if (unavailable) return `<div class="detail-action"><p>${unavailable}</p></div>`;
    const empty = match.players.player.slots.filter((candidate) => candidate.broadcast && !candidate.guest);
    const modes = [true, false].map((faceDown) => {
      const label = faceDown ? "뒷면 출연" : "앞면 출연";
      const enabled = empty.some((candidate) => !match.appearError("player", index, candidate, faceDown));
      if (enabled) return `<button class="primary" data-appearance-mode="${faceDown ? "back" : "front"}" aria-pressed="${target?.type === "appear" && target.index === index && target.faceDown === faceDown}">${label}</button>`;
      const reason = !empty.length ? "방송이 설치된 빈 자리가 없어요."
        : faceDown ? (online ? reasons?.lastFaceDownTurn : match.players.player.lastFaceDownTurn) === match.turn
          ? "이번 턴에 이미 뒷면 출연했어요."
          : card.appearCost >= 10000 ? "출연 코스트가 10,000 미만이어야 해요." : "빈 방송에서 뒷면 출연이 제한돼요."
          : viewerShortage(card.appearCost) || (online ? "지금은 앞면 출연할 수 없어요." : match.appearError("player", index, empty[0]));
      return `<p><strong>${label}</strong> · ${reason}</p>`;
    });
    return `<div class="detail-action appearance-modes">${modes.join("")}</div>`;
  }

  const isFlip = slot?.guest?.faceDown;
  const isContent = index !== undefined && card.kind === "Content";
  const hasActive = [...(card.effects ?? []), ...(card.active ?? [])].some(({ timing }) => timing === "CharacterActive" || timing === "IdolActive");
  if (source.passive || (!isContent && !isFlip && !hasActive)) return "";
  const candidates = match.allSlots();
  let error = unavailable;
  if (isContent && card.contentType === "Collab") {
    error = "카드에 표시된 합방 타이밍에 사용할 수 있어요.";
  } else if (!error && isContent && ![null, ...candidates].some((candidate) => !match.contentError("player", index, candidate))) {
    error = viewerShortage(card.cost) || (online ? reasons?.hand[index] : match.contentError("player", index));
  } else if (!error && isFlip && match.flipError("player", slot)) {
    error = viewerShortage(card.appearCost) || (online ? reasons?.slots[slot.id]?.effect : match.flipError("player", slot));
  } else if (!error && !isContent && !isFlip) {
    const canUse = slot ? (online ? snapshot.private.characterEffects.includes(slot.id) : match.canUseCharacterEffect("player", slot))
      : [null, ...candidates].some((candidate) => !match.effectError("player", null, candidate));
    if (!canUse) error = viewerShortage(card.activeCost ?? 0) ||
      (online ? (slot ? reasons?.slots[slot.id]?.effect : reasons?.idol) : match.effectError("player", slot ?? null)) ||
      "현재 효과를 적용할 수 있는 대상이 없어요.";
  }
  const action = isContent ? "카드 사용" : isFlip ? "플립 출연" : "효과 사용";
  return `<div class="detail-action">${error ? `<p><strong>${action}</strong> · ${error}</p>` : `<button class="primary" data-use-detail>${action}</button>`}</div>`;
}

function showCard(id, source = null, openTab = true) {
  selection = id;
  detailSource = source;
  const card = cards.get(id);
  const slot = source?.slot?.guest?.card === card && !source.slot.guest.faceDown ? source.slot : null;
  const stats = [
    ["코스트", card.appearCost ?? card.activeCost ?? card.cost, undefined],
    ["체력", slot ? match.hp(slot) : card.hpMax, card.hpMax],
    ["최대 체력", slot ? match.maxHp(slot) : undefined, card.hpMax],
    ["합방 텐션", slot ? match.tension(slot) : card.tension, card.tension],
    ["시청자 보정", card.viewersModifier],
    ["방송 한도", tutorial && card.kind === "Idol" ? 2 : card.maxBroadcastSlots],
  ].filter(([, value]) => Number.isFinite(value));
  const effects = [...(card.effects ?? []), ...(card.active ?? []), ...(card.passive ?? [])];
  byId("detail").innerHTML = `<button type="button" class="detail-preview" aria-label="${card.name} 카드 이미지 확대" aria-haspopup="dialog"><img src="${art(id)}" alt=""></button><small class="kind">${kind[card.kind]} · ${card.rarity} ${(card.charm ?? []).join(" / ")}</small><h1>${card.name}</h1><dl>${stats.map(([name, value, original]) => `<div><dt>${name}</dt><dd>${original === undefined ? format(value) : statValue(value, original)}</dd></div>`).join("")}</dl><p class="tags">${(card.hashtags ?? []).join(" ")}</p><div class="effects">${effects.map((effect) => `<p>${formatEffectText(effect)}</p>`).join("")}</div>${detailAction(card, source)}`;
  document.querySelectorAll("[data-card]").forEach((button) => {
    const handIndex = button.dataset.handIndex;
    const pressed = handIndex !== undefined && source?.index !== undefined
      ? Number(handIndex) === source.index : button.dataset.card === id;
    button.setAttribute("aria-pressed", pressed);
  });
  if (openTab) showTab(false);
  if (tutorial) {
    byId("detail").dataset.tutorialCard = id;
    battleTutorial.highlight();
  }
}

function presentationFrame() {
  const frameCard = (card, side, hidden = false) => card && {
    key: card.instanceId ?? card.cardId ?? card.id,
    id: card.cardId ?? card.id,
    side,
    image: hidden ? "../assets/Card_Backside.webp" : art(card.cardId ?? card.id),
  };
  const sides = {};
  for (const side of ["player", "enemy"]) {
    const own = side === "player";
    const player = match.players[side];
    const projected = online && snapshot.participants.find(({ id }) => (id === snapshot.selfId) === own);
    const hand = own ? (projected ? snapshot.private.hand : player.hand).map((card) => frameCard(card, side)) : [];
    sides[side] = {
      hand, handCount: player.hand.length, deck: player.main.length,
      rest: (projected ? projected.rest : player.rest).map((card) => frameCard(card, side)),
      slots: player.slots.map((slot) => {
        const wire = projected && projected.slots.find(({ id }) => id === slot.id);
        const key = `${slot.x}:${slot.y}`;
        const hidden = online && snapshot.private.faceDown.find(({ slotId }) => slotId === slot.id)?.card;
        const guest = slot.guest && (frameCard(hidden || (wire?.character?.cardId ? wire.character : slot.guest.card), slot.guest.side, slot.guest.faceDown)
          ?? { key: "hidden:" + key, side: slot.guest.side });
        return { id: slot.id, key, guest, guestRef: !online && slot.guest, faceDown: slot.guest?.faceDown,
          content: frameCard(wire?.content ?? slot.content?.card, slot.content?.side),
          broadcast: frameCard(wire?.broadcast ?? slot.broadcast, side) };
      }),
    };
  }
  const collab = online ? snapshot.lastCollab : match.afterCollab;
  const locations = online && collab ? [collab.sourceSlotId, collab.slotId] : [];
  return {
    sides, phase: match.phase, turn: match.turn, actor: match.actor,
    move: online && snapshot.lastMove,
    collab: collab && (online ? collab.version : collab),
    restViewerEffects: online ? (snapshot.restViewerEffects ?? []).map(({ playerId, ...event }) =>
      ({ ...event, side: playerId === snapshot.selfId ? "player" : "enemy" })) : match.restViewerEffects.slice(),
    defeated: collab ? collab.cards.flatMap((card, index) => collab.defeated[index]
      ? [{ key: card.instanceId ?? card.id, slotId: locations[index] }] : []) : [],
  };
}

let previousFrame;
let presentedVersion;
function responseStatus() {
  const kind = online ? snapshot.contentSelectionKind : match.contentChoice?.kind;
  const chooser = online ? snapshot.contentSelectionPlayerId ?? snapshot.selectionPlayerId : match.contentChoice?.side;
  if (!chooser) return null;
  const mine = chooser === (online ? snapshot.selfId : "player");
  const task = ({
    forcedSummon: "출연할 방송 선택", forcedFlip: "플립 출연 확인", summonRestSlot: "출연할 방송 선택",
    summonRest: "휴식 존 카드 선택", compassMove: "이동·합방 대상 선택", tabiSearchMode: "퇴장 대상 선택",
    discard: "휴식 존에 보낼 카드 선택", return: "덱으로 돌려보낼 카드 선택",
    search: "가져올 카드 선택", peek: "공개된 카드 확인", peekOrder: "카드 순서 선택", preCollab: "합방 전 효과 선택",
  })[kind] ?? "합방 후 콘텐츠 선택";
  return { mine, task };
}

function renderHistory() {
  const entries = online ? snapshot.history ?? [] : match.log;
  const history = byId("history");
  if (online && history.dataset.version === String(snapshot.version)) return;
  if (online) history.dataset.version = String(snapshot.version);
  history.replaceChildren(...entries.map((entry) => {
    const item = document.createElement("li");
    if (typeof entry === "string") {
      item.textContent = entry;
      return item;
    }
    const card = cards.get(entry.cardId);
    if (!card) {
      item.textContent = entry.text;
      return item;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.historyCard = card.id;
    button.textContent = card.name;
    const quotedName = `‘${card.name}’`;
    const index = entry.text.indexOf(quotedName);
    if (index === -1) item.append(button, " " + entry.text);
    else item.append(entry.text.slice(0, index), button, entry.text.slice(index + quotedName.length));
    return item;
  }));
}

function render() {
  const present = !online || presentedVersion !== snapshot.version;
  const before = present && battlePresentation.capture();
  const previous = previousFrame;
  if (present) {
    previousFrame = presentationFrame();
    if (online) presentedVersion = snapshot.version;
  }

  const myAction = match.actor === "player";
  if (myAction && match.extraMove && match.phase === "main") {
    const slot = match.extraMove;
    const side = match.players.player.slots.includes(slot) ? "player" : "enemy";
    target = { type: "move", side, slot, hint: "탐험가 타비 · 첫 이동 완료. 인접한 방송으로 한 번 더 이동하거나 합방할 수 있어요." };
  }
  byId("round").textContent = String(match.turn).padStart(2, "0");
  const response = responseStatus();
  byId("owner").textContent = match.phase === "finished" ? "대전 종료"
    : online && snapshot.disconnected.length ? "재접속 대기"
    : response ? (response.mine ? "내 응답" : "상대 응답 대기")
    : myAction ? "내 행동권" : "상대 행동권";
  byId("battle-source").textContent = (online ? "온라인 · " : tutorial ? "튜토리얼 · " : "") + (match.phase === "setup" ? "방송 설치" : "본게임");
  const end = byId("end");
  end.textContent = match.phase === "finished" ? "대전 종료" : response ? (response.mine ? "내 응답" : "응답 대기") : !myAction ? "상대 행동권" :
    match.phase === "setup" ? "방송 설치" : match.extraMove ? "이동 마치기" : "패스";
  end.disabled = (online && !snapshot.private.finishAction) || !myAction || match.phase !== "main" || Boolean(match.afterCollab || match.contentChoice);
  byId("turn-control").dataset.turn = match.phase === "finished" ? "" : match.actor;
  renderHistory();
  const choice = boardChoice();
  const note = byId("match-note");
  note.textContent = choice?.hint ?? (response
    ? (response.mine ? "진행해 주세요 · " + response.task : "상대 응답 대기 · " + response.task)
    : target?.hint ?? match.log[0]) ?? "";
  if (choice?.skip) {
    const skip = document.createElement("button");
    skip.type = "button";
    skip.className = "quiet board-choice-skip";
    skip.dataset.boardChoiceSkip = "";
    skip.textContent = choice.skip;
    note.append(" ", skip);
  }
  drawSide("enemy");
  drawSide("player");
  const player = match.players.player;
  byId("player-idol").innerHTML = `<small>내 아이돌</small><strong>${player.idol.name}</strong>`;
  byId("hand").innerHTML = player.hand.map((card, index) => cardButton(card.id, false, `data-hand-index="${index}"`)).join("");
  byId("hand-count").textContent = player.hand.length + "장";
  if (selection) showCard(selection, detailSource, false);
  if (!online && match.phase === "finished" && !practiceResultShown) {
    practiceResultShown = true;
    showBattleResult(match.winner === "player" ? "win" : "lose", "시청자 10만 명 달성");
  }
  if (tutorial) battleTutorial.sync(match);
  const frame = previousFrame;
  if (present) battlePresentation.update(previous, frame, before);
  else battlePresentation.syncArrivals(frame);
}

function waitForOpponent() {
  clearTimeout(opponentTimer);
  if (match.actor !== "enemy" || match.phase === "finished" || match.contentChoice) return;
  opponentTimer = setTimeout(() => {
    if (tutorial) {
      battleTutorial.opponent(match);
      render();
      waitForOpponent();
      return;
    }
    if (match.phase === "setup") {
      const slot = match.players.enemy.slots.find((slot) => match.canInstall("enemy", slot));
      if (slot) match.install("enemy", slot, 0);
    } else {
      for (const fromSide of ["enemy", "player"]) {
        for (const from of match.players[fromSide].slots) {
          for (const toSide of ["player", "enemy"]) {
            const to = match.players[toSide].slots.find((slot) => match.canCollab("enemy", fromSide, from, toSide, slot));
            if (to) {
              const result = match.collab("enemy", fromSide, from, toSide, to);
              if (result) openCollab(result);
              else {
                completeLocalAction();
                if (match.contentChoice) updateContentChoice();
              }
              return;
            }
          }
        }
      }
      match.tryEnemyAppearance();
      while (match.contentChoice?.side === "enemy") {
        if (match.contentChoice.kind === "summonRestSlot") {
          if (!match.chooseEffectSlot("enemy", match.choiceSlots("enemy")[0])) break;
        } else if (!match.chooseContentCard("enemy", 0)) break;
      }
      if (match.contentChoice?.side === "player") {
        render();
        updateContentChoice();
        return;
      }
      match.finishAction("enemy");
      if (match.contentChoice) {
        completeLocalAction();
        if (match.contentChoice?.side === "player") updateContentChoice();
      }
    }
    render();
    waitForOpponent();
  }, 700);
}

function reset() {
  practiceResultShown = false;
  if (byId("collab-window").open) byId("collab-window").close();
  if (byId("zone").open) byId("zone").close();
  byId("close-zone").hidden = false;
  byId("close-zone").textContent = "닫기";
  if (tutorial) {
    battleTutorial.reset();
    match = battleTutorial.matchFor(cards, BroadcastMatch);
  } else match = new BroadcastMatch(playerDeck, enemyDeck);
  displayedViewers.clear();
  previousFrame = undefined;
  battlePresentation.reset();
  selection = match.players.player.idol.id;
  detailSource = null;
  target = null;
  closeSetup();
  render();
  byId("hand").scrollLeft = 0;
  showCard(selection);
  waitForOpponent();
}

function openZone(key, zone) {
  if (boardChoice()) return;
  const side = match.players[key];
  const labels = { deck: "덱", broadcastDeck: "방송 덱", rest: "휴식 존" };
  const count = { deck: side.main.length, broadcastDeck: side.broadcasts.length, rest: side.rest.length }[zone];
  byId("zone-title").textContent = `${key === "player" ? "나" : "상대"} · ${labels[zone]} · ${count}장`;
  byId("zone-cards").innerHTML = zone === "rest"
    ? side.rest.map((card) => cardButton(card.id)).join("") || "<p>휴식 중인 카드가 없습니다.</p>"
    : '<img class="card" src="../assets/Card_Backside.webp" alt="카드 뒷면"><p>남은 카드 수를 표시합니다.</p>';
  byId("zone").showModal();
  if (tutorial) battleTutorial.sync(match);
}

function openSetup(slot) {
  if (!match.canInstall("player", slot)) return;
  if (setupSlot && setupSlot !== slot) closeSetup();
  setupSlot = slot;
  const broadcasts = new Map();
  for (const card of match.players.player.broadcasts) {
    if (!broadcasts.has(card.id)) broadcasts.set(card.id, card);
  }
  byId("broadcast-setup-slot").textContent = `내 방송 슬롯 (${slot.x}, ${slot.y})`;
  const list = byId("broadcast-choices");
  list.innerHTML = [...broadcasts.values()].map((card) => `
    <li class="broadcast-choice">
      <div class="broadcast-choice-label">
        <button class="broadcast-choice-name" data-broadcast-preview="${card.id}" aria-pressed="${card.id === selection}">${card.name}</button>
        <button class="primary broadcast-install" data-install-card="${card.id}" aria-label="${card.name} 설치">설치</button>
      </div>
      <button class="card broadcast-choice-art" data-broadcast-preview="${card.id}" aria-label="${card.name} 상세" aria-pressed="${card.id === selection}">
        <img src="${art(card.id)}" alt="">
        ${availableArt.has(card.id) ? "" : '<small class="broadcast-art-missing">이미지 미등록</small>'}
      </button>
    </li>`).join("");
  list.scrollTop = 0;
  const panel = byId("broadcast-setup");
  panel.hidden = false;
  const trigger = setupTrigger(slot);
  trigger?.setAttribute("aria-expanded", "true");
  showTab(false);
  if (tutorial) battleTutorial.highlight();
  placeSetup();
  byId("cancel-setup").focus({ preventScroll: true });
}

function placeSetup() {
  if (!setupSlot) return;
  const panel = byId("broadcast-setup");
  const board = byId("battle").getBoundingClientRect();
  const chosen = setupTrigger(setupSlot)?.getBoundingClientRect();
  const visibleTop = Math.max(12, board.top + 12);
  const top = Math.max(visibleTop, (chosen?.top ?? board.top) - panel.offsetHeight - 14);
  const visibleBottom = Math.min(document.documentElement.clientHeight - 12, board.bottom - 12);
  panel.style.insetBlockStart = `${Math.max(12, Math.min(top, visibleBottom - panel.offsetHeight) - board.top)}px`;
}

function setupTrigger(slot) {
  return byId("player").querySelector(`[data-action="setup"][data-x="${slot.x}"][data-y="${slot.y}"]`);
}

function closeSetup(restoreFocus = false) {
  const slot = setupSlot;
  setupSlot = null;
  byId("broadcast-setup").hidden = true;
  if (slot) {
    const trigger = setupTrigger(slot);
    trigger?.setAttribute("aria-expanded", "false");
    if (restoreFocus) trigger?.focus();
    if (tutorial) battleTutorial.highlight();
  }
}

function previewBroadcast(id) {
  showCard(id);
  byId("broadcast-choices").querySelectorAll("[data-broadcast-preview]").forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.broadcastPreview === id);
  });
}

function selectBattleCard(button) {
  const { card, handIndex, slotSide, x, y, idol, platformOwner } = button.dataset;
  const sourceSlot = slotSide ? match.slot(slotSide, Number(x), Number(y)) : null;
  target = null;
  if (slotSide) {
    const slot = match.slot(slotSide, Number(x), Number(y));
    if (slot.guest?.side === "player" && match.phase === "main" && match.actor === "player" && !match.usedAction) {
      if (slot.guest.faceDown) {
        const error = match.flipError("player", slot);
        target = error ? { hint: viewerShortage(slot.guest.card.appearCost) || (online ? snapshot.private.detailReasons?.slots[slot.id]?.effect ?? error : error), slot } : { type: "flip", slot,
          hint: `시청자 ${format(slot.guest.card.appearCost)}명을 사용해 플립 출연합니다.` };
      } else {
        const canMove = Object.entries(match.players).some(([key, side]) =>
          side.slots.some((to) => match.canMove("player", slotSide, slot, key, to) || match.canCollab("player", slotSide, slot, key, to)));
        target = canMove ? { type: "move", side: slotSide, slot, hint: "이동 또는 합방할 방송 슬롯을 선택하세요." }
          : { hint: online ? snapshot.private.detailReasons?.slots[slot.id]?.movement || "지금은 이동하거나 합방할 수 없어요."
            : match.movementReason("player", slot), slot };
      }
    }
  }
  selection = card;
  render();
  const source = handIndex !== undefined ? { index: Number(handIndex) }
    : idol ? { idol: true } : sourceSlot?.guest ? { slot: sourceSlot }
      : platformOwner === "player" ? { passive: true } : null;
  showCard(card, source);
}

function useDetail() {
  const source = detailSource;
  if (!source || source.passive || !match.actionReady("player")) return;
  const card = cards.get(selection);
  if (source.index !== undefined) {
    if (card.kind !== "Content" || match.players.player.hand[source.index] !== card) return;
    const ref = card.effects?.[0]?.ref;
    const forcedFlip = ref === "content.forceOpponentFlipOrSack";
    const lock = ref === "content.lockBroadcastIdNoMoveNoKOUntilNextEnd";
    const silence = ref === "content.silenceCharacterCollabThisTurn";
    const compass = ref === "content.moveOwnCharToEmptyOrBattleIfTagged";
    if (ref === "content.takeControlOnOwnBroadcast") {
      target = { type: "content", index: source.index, hint: "내 방송에 출연 중인 상대 캐릭터를 선택하세요." };
    } else if (card.contentType === "Lasting" || forcedFlip || silence || compass) {
      target = { type: "content", index: source.index, hint: forcedFlip
        ? "상대가 컨트롤하는 뒷면 캐릭터를 선택하세요." : lock ? "잠글 방송 슬롯을 선택하세요." : silence ? "합방 전후 효과를 제한할 앞면 캐릭터를 선택하세요." : compass ? "이동할 내 앞면 캐릭터를 선택하세요." : "설치할 내 방송 슬롯을 선택하세요." };
    } else {
      byId("zone-title").textContent = "콘텐츠 사용";
      byId("zone-cards").innerHTML = `<p>‘${card.name}’을 사용하시겠습니까?</p><button class="primary" data-confirm-content="${source.index}">사용</button>`;
      byId("zone").showModal();
      if (tutorial) battleTutorial.highlight();
      return;
    }
  } else if (source.slot?.guest?.faceDown) {
    target = { type: "flip", slot: source.slot, hint: "플립 출연할 슬롯을 확인하세요." };
  } else if (source.slot && match.characterPublicTargets("player", source.slot).length &&
      !(card.effects?.some(({ ref }) => ref === "character.active.forceBattleTargetAnywhere") &&
        match.characterPublicTargets("player", source.slot).length === 1)) {
    target = { type: "effect", source: source.slot, hint: "효과를 적용할 캐릭터를 선택하세요." };
  } else if (source.slot) {
    if (online) sendOnline({ type: "useCharacterEffect", sourceSlotId: source.slot.id });
    else if (match.useEffect("player", source.slot)) {
      if (match.afterCollab) return openCollab(match.afterCollab);
      completeLocalAction();
      render();
      if (match.contentChoice) updateContentChoice();
    }
    return;
  } else if (!match.effectError("player", null, null)) {
    if (online) sendOnline({ type: "useEffect" });
    else if (match.useEffect("player", null)) {
      completeLocalAction();
      render();
      updateContentChoice();
    }
    return;
  } else {
    target = { type: "effect", source: null, label: "회복 대상", hint: "효과를 적용할 캐릭터를 선택하세요." };
  }
  render();
}

function resolveLocalReaction() {
  const choice = match.contentChoice;
  if (choice?.side === "enemy" && (choice.kind === "forcedFlip" || choice.kind === "forcedSummon")) {
    match.resolveReaction("enemy", true, choice.slots?.[0]);
  }
}

function updateContentChoice() {
  drawContentChoice();
  if (tutorial) battleTutorial.highlight();
}

function drawContentChoice() {
  const choice = match.contentChoice;
  const reaction = choice?.kind === "forcedFlip";
  const peek = choice?.kind === "peek";
  if (boardChoice()) {
    byId("zone").close();
    byId("battle").querySelector('[data-action="choose-slot"]')?.focus({ preventScroll: true });
    return;
  }
  const candidates = choice && match.contentCandidates("player");
  byId("close-zone").hidden = choice?.kind === "discard" || choice?.kind === "peekOrder" || choice?.kind === "search" || reaction || choice?.kind === "compassMove";
  byId("close-zone").textContent = (choice?.kind === "return" || peek) ? "선택 완료" : "닫기";
  if (!choice) {
    byId("zone").close();
    return;
  }
  if (reaction) {
    const card = online ? cards.get(choice.card.cardId) : choice.slot.guest.card;
    byId("zone-title").textContent = "플립 출연 선택";
    const accept = '<button class="primary" data-reaction="accept">플립 출연</button>';
    const decline = '<button class="quiet" data-reaction="decline">휴식 존으로 보내기</button>';
    byId("zone-cards").innerHTML = `<p>‘${card.name}’ · 시청자 ${format(choice.cost)}명</p>${accept}${decline}`;
    if (!byId("zone").open) byId("zone").showModal();
    return;
  }
  if (choice.kind === "preCollab") byId("close-zone").textContent = "패스";
  if (choice.kind === "summonRest") byId("close-zone").textContent = "선택 완료";
  if (peek) {
    byId("zone-title").textContent = candidates.length ? "덱에서 가져올 카드 선택" : "확인한 카드를 덱 아래로";
    if (choice.shuffleRemainder) byId("close-zone").textContent = "선택 없이 덱 셔플";
    const revealed = online ? choice.revealed.map(({ cardId }) => cards.get(cardId)) : choice.revealed;
    const unmatched = candidates.slice();
    byId("zone-cards").innerHTML = revealed.map((card, index) => {
      const candidate = online ? choice.cards.findIndex(({ instanceId }) => instanceId === choice.revealed[index].instanceId)
        : unmatched.indexOf(card);
      if (!online && candidate >= 0) unmatched[candidate] = null;
      const face = `<img src="${art(card.id)}" alt=""><span>${card.name}</span>`;
      return candidate < 0 ? `<div class="effect-choice-card">${face}</div>`
        : `<button class="effect-choice-card quiet" data-content-choice="${candidate}">${face}</button>`;
    }).join("") + (choice.cost && candidates.length ? `<p>추가 비용 · 시청자 ${format(choice.cost)}명</p>` : "");
    if (!byId("zone").open) byId("zone").showModal();
    return;
  }
  byId("zone-title").textContent = choice.kind === "discard"
    ? `버릴 카드 선택 · ${choice.remaining}장 남음`
    : choice.kind === "peekOrder" ? "덱 아래에 놓을 카드 순서 선택" : choice.kind === "preCollab" ? "합방 전 콘텐츠 사용" : choice.kind === "search" ? (choice.sources ? "덱 또는 휴식 존에서 가져올 카드 선택" : "덱에서 가져올 카드 선택") : choice.kind === "summonRest" ? "휴식 존에서 출연할 카드 선택" : `덱으로 되돌릴 카드 선택 · 최대 ${choice.remaining}장`;
  byId("zone-cards").innerHTML = match.contentCandidates("player").map((card, index) => `
    <button class="effect-choice-card quiet" data-content-choice="${index}">
      <img src="${art(card.id)}" alt=""><span>${card.name}</span>
      ${choice.sources ? `<small>${choice.sources[index] === "rest" ? "휴식 존" : "덱"}</small>` : ""}
    </button>`).join("");
  if (!byId("zone").open) byId("zone").showModal();
  byId("zone").querySelector("[data-content-choice]")?.focus();
}

function dismissZone(event) {
  event?.preventDefault();
  if (online) {
    if (["return", "peek", "summonRest", "summonRestSlot", "tabiSearchMode", "preCollab"].includes(match.contentChoice?.kind) && !byId("close-zone").hidden) sendOnline({ type: "finishContentChoice" });
    else if (!match.contentChoice) byId("zone").close();
    return;
  }
  if (["discard", "search", "compassMove", "peekOrder"].includes(match.contentChoice?.kind)) return;
  if (match.finishContentChoice("player")) {
    completeLocalAction();
    render();
    updateContentChoice();
  } else {
    byId("zone").close();
  }
}

let collabPlayback;

function drawCollabFollowup() {
  if (collabPlayback?.playing) {
    byId("close-collab").disabled = true;
    byId("collab-followup").textContent = "합방 진행 중";
    return;
  }
  byId("close-collab").disabled = false;
  if (online) {
    const waitingForOther = Boolean(snapshot.selectionPlayerId && snapshot.selectionPlayerId !== snapshot.selfId);
    const paused = Boolean(snapshot.disconnected.length);
    const button = byId("close-collab");
    button.disabled = paused || waitingForOther;
    button.textContent = snapshot.selectionPlayerId ? "선택 마치기" : "닫기";
    if (paused || waitingForOther) {
      byId("collab-followup").textContent = paused ? "상대가 다시 연결되면 선택을 이어갑니다." : "상대의 선택을 기다리고 있습니다.";
      return;
    }
    if (!snapshot.selectionPlayerId) {
      byId("collab-followup").textContent = "합방 결과를 확인했습니다.";
      return;
    }
  }
  const available = match.players.player.hand.map((_, index) => {
    const use = match.collabContent("player", index);
    return use ? `<button class="quiet" data-post-collab="${index}">${use.card.name} 사용</button>` : "";
  }).join("");
  byId("collab-followup").innerHTML = available ? `<p>합방 후 콘텐츠를 사용하시겠습니까?</p>${available}`
    : "<p>합방 결과를 확인했습니다. 합방을 종료할 수 있습니다.</p>";
  if (tutorial) battleTutorial.highlight();
}

function drawCollabStats(playback, index, changes) {
  const previous = playback.stats[index];
  const stats = { ...previous, ...changes };
  playback.stats[index] = stats;
  for (const key of ["hp", "tension"]) {
    const cell = playback.figures[index].querySelector(`[data-collab-stat="${key}"]`);
    cell.textContent = stats[key];
    const delta = stats[key] - previous[key];
    if (delta) {
      cell.parentElement.dataset.change = delta > 0 ? "up" : "down";
      cell.nextElementSibling.textContent = delta > 0 ? `+${delta}` : String(delta);
    }
  }
}

async function advanceCollabPlayback(events) {
  const playback = collabPlayback;
  if (!playback || !byId("collab-window").open) return;
  playback.events = events;
  if (playback.playing || playback.cursor >= events.length) return;
  playback.playing = true;
  drawCollabFollowup();
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const wait = (ms) => new Promise((resume) => {
    if (reducedMotion) resume();
    else setTimeout(resume, battlePresentation.duration(ms));
  });
  const current = () => collabPlayback === playback && byId("collab-window").open;
  const beat = byId("collab-beat");
  while (current() && playback.cursor < playback.events.length) {
    const event = playback.events[playback.cursor++];
    const target = playback.figures[event.index];
    const attacker = playback.figures[1 - event.index];
    for (const figure of playback.figures) {
      figure.querySelectorAll("[data-change]").forEach((node) => delete node.dataset.change);
      figure.querySelectorAll(".collab-delta").forEach((node) => { node.textContent = ""; });
    }
    delete beat.dataset.viewerChange;
    beat.dataset.beat = event.kind;
    if (event.kind === "hit") {
      beat.textContent = event.index === 1 ? "선공 공격" : "후공 반격";
      const origin = attacker.querySelector("img").getBoundingClientRect();
      const destination = target.querySelector("img").getBoundingClientRect();
      const distance = event.index === 1 ? destination.left - origin.right + 8 : destination.right - origin.left - 8;
      attacker.style.setProperty("--approach", `${distance}px`);
      attacker.classList.add("collab-lunge");
      await wait(260);
      if (!current()) return;
      target.classList.add("collab-hit");
      drawCollabStats(playback, event.index, event.stats);
      await wait(570);
      attacker.classList.remove("collab-lunge");
      target.classList.remove("collab-hit");
    } else if (event.kind === "retire") {
      beat.textContent = `${playback.cards[event.index].name} · 휴식 존으로 이동`;
      if (event.stats) drawCollabStats(playback, event.index, event.stats);
      target.classList.add("collab-defeated");
      target.querySelector(".collab-retired").hidden = false;
      await wait(460);
    } else {
      const card = cards.get(event.cardId);
      const timing = { pre: "합방 전", post: "합방 후", rest: "휴식 효과" }[event.timing];
      const delta = event.viewerDelta;
      beat.textContent = `${timing} · ${card.name}${delta ? ` · 시청자 ${delta > 0 ? "+" : "−"}${format(Math.abs(delta))}` : ""}`;
      if (delta) beat.dataset.viewerChange = delta > 0 ? "up" : "down";
      playback.effect.src = art(card.id);
      playback.effect.hidden = false;
      await wait(450);
      if (!current()) return;
      drawCollabStats(playback, event.index, event.stats ?? {});
      await wait(630);
      playback.effect.hidden = true;
    }
  }
  if (!current()) return;
  playback.playing = false;
  beat.textContent = "합방 결과";
  delete beat.dataset.beat;
  delete beat.dataset.viewerChange;
  if (online && snapshot.phase === "finished") showOnlineResult();
  else drawCollabFollowup();
}

function openCollab(result) {
  target = null;
  render();
  const stage = byId("collab-stage");
  stage.innerHTML = result.cards.map((card, index) =>
    `<figure class="collab-card ${index === 0 ? "collab-guest" : "collab-host"}">
      <img src="${art(card.id)}" alt=""><figcaption><small>${index === 0 ? "선공" : "후공"}</small><strong>${card.name}</strong>
      <span class="collab-stats"><span>텐션 <b data-collab-stat="tension"></b><i class="collab-delta"></i></span>
      <span>체력 <b data-collab-stat="hp"></b><i class="collab-delta"></i></span></span>
      <small class="collab-retired" hidden>휴식 존으로 이동</small></figcaption>
    </figure>`).join('<span class="collab-impact" aria-hidden="true">✦</span>') +
    '<img class="collab-effect-card" alt="" hidden>';
  const initial = result.initial ?? result.before.map((hp, index) => ({ hp, tension: result.tension[index] }));
  collabPlayback = { cards: result.cards, stats: initial.slice(), figures: [...stage.querySelectorAll(".collab-card")],
    effect: stage.querySelector(".collab-effect-card"), cursor: 0, events: [], playing: false };
  initial.forEach((stats, index) => drawCollabStats(collabPlayback, index, stats));
  if (!byId("collab-window").open) byId("collab-window").showModal();
  void advanceCollabPlayback(result.timeline ?? []);
  drawCollabFollowup();
  if (tutorial) battleTutorial.highlight();
}

function finishCollab() {
  if (collabPlayback?.playing) return;
  if (online) {
    if (snapshot.disconnected.length) return;
    if (!snapshot.selectionPlayerId) byId("collab-window").close();
    else if (snapshot.selectionPlayerId === snapshot.selfId) sendOnline({ type: "skipCollabContent" });
    return;
  }
  if (!match.afterCollab) return;
  byId("collab-window").close();
  match.closeCollab();
  completeLocalAction();
  render();
  showCard(selection);
  if (match.contentChoice) updateContentChoice();
}

let shownLocalHandReveal;

function showHandReveal(cardId) {
  const card = cards.get(cardId);
  if (!card) return;
  const dialog = byId("hand-reveal");
  byId("hand-reveal-art").src = art(card.id);
  byId("hand-reveal-name").textContent = card.name;
  if (!dialog.open) dialog.showModal();
}

function completeLocalAction() {
  const revealed = match.handReveal;
  if (revealed?.side === "player" && revealed !== shownLocalHandReveal) {
    shownLocalHandReveal = revealed;
    showHandReveal(revealed.cardId);
  }
  let completed = match.completeAction();
  while (match.contentChoice?.side === "enemy" && ["search", "preCollab", "peek", "peekOrder"].includes(match.contentChoice.kind)) {
    if (["preCollab", "peek"].includes(match.contentChoice.kind)) match.finishContentChoice("enemy");
    else match.chooseContentCard("enemy", 0);
    completed = match.completeAction() || completed;
  }
  if (completed) waitForOpponent();
  if (match.afterCollab && !byId("collab-window").open) {
    byId("zone").close();
    openCollab(match.afterCollab);
  }
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-card], [data-zone], [data-action], [data-install-card], [data-broadcast-preview], [data-use-detail], [data-confirm-content], [data-post-collab], [data-content-choice], [data-board-choice-skip], [data-reaction], [data-appearance-mode]");
  if (!match || !button) return;
  const { card, side, zone, action, x, y, installCard, broadcastPreview } = button.dataset;
  if (button.dataset.appearanceMode) {
    const index = detailSource?.index;
    const faceDown = button.dataset.appearanceMode === "back";
    if (index === undefined || !match.players.player.slots.some((slot) => !match.appearError("player", index, slot, faceDown))) return;
    target = { type: "appear", index, faceDown, hint: `강조된 방송 슬롯을 선택해 ${faceDown ? "뒷면" : "앞면"}으로 출연시키세요.` };
    render();
    byId("player").querySelector(".slot-target")?.focus({ preventScroll: true });
  } else if (button.dataset.reaction) {
    const accept = button.dataset.reaction === "accept";
    if (online) sendOnline({ type: accept ? "acceptReaction" : "declineReaction" });
    else if (match.resolveReaction("player", accept)) {
      completeLocalAction();
      render();
      updateContentChoice();
    }
  } else if (button.dataset.useDetail !== undefined) {
    useDetail();
  } else if (button.dataset.confirmContent !== undefined) {
    if (online) {
      sendOnline({ type: "useContent", cardInstanceId: snapshot.private.hand[Number(button.dataset.confirmContent)]?.instanceId });
      return;
    }
    if (match.useContent("player", Number(button.dataset.confirmContent))) {
      target = null;
      resolveLocalReaction();
      completeLocalAction();
      render();
      showCard(selection);
      updateContentChoice();
    }
  } else if (button.dataset.boardChoiceSkip !== undefined) {
    if (online) sendOnline({ type: "finishContentChoice" });
    else if (match.finishContentChoice("player")) {
      completeLocalAction();
      render();
      updateContentChoice();
    }
  } else if (button.dataset.contentChoice !== undefined) {
    if (online) {
      sendOnline({ type: "chooseContentCard",
        cardInstanceId: snapshot.private.contentChoice?.cards[Number(button.dataset.contentChoice)]?.instanceId });
      return;
    }
    if (match.chooseContentCard("player", Number(button.dataset.contentChoice))) {
      completeLocalAction();
      render();
      updateContentChoice();
    }
  } else if (button.dataset.postCollab !== undefined) {
    if (collabPlayback?.playing) return;
    if (online) {
      sendOnline({ type: "useCollabContent", cardInstanceId: snapshot.private.hand[Number(button.dataset.postCollab)]?.instanceId });
      return;
    }
    const previous = match.afterCollab;
    if (match.useCollabContent("player", Number(button.dataset.postCollab))) {
      if (match.afterCollab && match.afterCollab !== previous) return openCollab(match.afterCollab);
      if (match.contentChoice) {
        byId("collab-window").close();
        completeLocalAction();
        return updateContentChoice();
      }
      render();
      void advanceCollabPlayback(match.afterCollab.timeline);
      drawCollabFollowup();
    }
  } else if (broadcastPreview) {
    previewBroadcast(broadcastPreview);
  } else if (installCard) {
    const index = match.players.player.broadcasts.findIndex((card) => card.id === installCard);
    if (online) {
      if (setupSlot) sendOnline({ type: "installBroadcast", slotId: setupSlot.id,
        cardInstanceId: snapshot.private.broadcasts[index]?.instanceId });
      return;
    }
    if (setupSlot && match.install("player", setupSlot, index)) {
      closeSetup();
      render();
      byId("match-note").focus();
      waitForOpponent();
    }
  } else if (action) {
    const slot = match.slot(side, Number(x), Number(y));
    if (action === "setup") {
      openSetup(slot);
    } else if (action === "choose-slot") {
      if (!boardChoice() || !match.choiceSlots("player").includes(slot)) return;
      const forcedSummon = match.contentChoice.kind === "forcedSummon";
      if (online) {
        sendOnline({ type: forcedSummon ? "acceptReaction" : "chooseEffectSlot", slotId: slot.id });
        return;
      }
      const changed = forcedSummon ? match.resolveReaction("player", true, slot) : match.chooseEffectSlot("player", slot);
      if (changed) {
        if (match.afterCollab) return openCollab(match.afterCollab);
        completeLocalAction();
        render();
        updateContentChoice();
      }
    } else {
      if (!target) return;
      if (online) {
        const command = { slotId: slot.id };
        if (action === "move" || action === "collab") {
          command.type = action;
          command.sourceSlotId = target.slot.id;
        } else if (action === "content") {
          command.type = "useContent";
          command.cardInstanceId = snapshot.private.hand[target.index]?.instanceId;
        } else if (action === "effect") {
          command.type = target.source ? "useCharacterEffect" : "useEffect";
          command.sourceSlotId = target.source?.id;
        } else if (action === "flip") {
          command.type = "flipAppearance";
        } else {
          command.type = action === "face-down" ? "appearFaceDown" : "appearFaceUp";
          command.cardInstanceId = snapshot.private.hand[target.index]?.instanceId;
        }
        sendOnline(command);
        return;
      }
      let changed;
      let origin;
      if (action === "collab") {
        const result = match.collab("player", target.side, target.slot, side, slot);
        if (result) openCollab(result);
        else {
          completeLocalAction();
          if (match.contentChoice) updateContentChoice();
        }
        return;
      } else if (action === "content") {
        changed = match.useContent("player", target.index, slot);
        if (changed) resolveLocalReaction();
      } else if (action === "effect") {
        changed = match.useEffect("player", target.source, slot);
        if (changed && match.afterCollab) return openCollab(match.afterCollab);
      } else if (action === "flip") {
        changed = match.flip("player", slot);
      } else if (action === "move") {
        origin = slotCharacter(target.side, target.slot)?.getBoundingClientRect();
        changed = match.move("player", target.side, target.slot, side, slot);
      } else {
        changed = match.appear("player", target.index, slot, action === "face-down");
      }
      if (changed) {
        completeLocalAction();
        target = null;
        render();
        showCard(selection);
        if (origin) animateMove(origin, slotCharacter(side, slot));
        if (match.contentChoice) updateContentChoice();
      }
    }
  } else if (card) {
    if (byId("zone").open) byId("zone").close();
    selectBattleCard(button);
  } else {
    openZone(side, zone);
  }
});
byId("detail-tab").addEventListener("click", () => showTab(false));
byId("log-tab").addEventListener("click", () => {
  showTab(true);
  if (tutorial) battleTutorial.sync(match);
});
window.addEventListener("resize", placeSetup);
byId("cancel-setup").addEventListener("click", () => closeSetup(true));
byId("broadcast-setup").addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    closeSetup(true);
  }
});
byId("history").addEventListener("click", (event) => {
  const cardId = event.target.closest("[data-history-card]")?.dataset.historyCard;
  if (!cardId) return;
  showCard(cardId);
  byId("detail").querySelector(".detail-preview")?.focus();
});
const cardPreview = byId("card-preview");
byId("detail").addEventListener("click", (event) => {
  if (!event.target.closest(".detail-preview") || cardPreview.open) return;
  const card = cards.get(selection);
  const image = cardPreview.querySelector("img");
  image.src = art(card.id);
  image.alt = `${card.name} 카드`;
  cardPreview.showModal();
});
cardPreview.addEventListener("click", (event) => {
  if (event.target === cardPreview) cardPreview.close();
});
cardPreview.addEventListener("close", () => {
  if (document.activeElement === document.body && !byId("detail").hidden) {
    byId("detail").querySelector(".detail-preview")?.focus();
  }
});
byId("close-zone").addEventListener("click", dismissZone);
byId("zone").addEventListener("cancel", dismissZone);
byId("close-collab").addEventListener("click", finishCollab);
byId("collab-window").addEventListener("close", () => {
  if (!byId("collab-window").open) collabPlayback = undefined;
});
byId("collab-window").addEventListener("cancel", (event) => {
  event.preventDefault();
  finishCollab();
});
byId("reset").addEventListener("click", reset);
byId("end").addEventListener("click", () => {
  if (online) {
    sendOnline({ type: "finishAction" });
    return;
  }
  if (!match.finishAction("player")) return;
  target = null;
  if (match.contentChoice) {
    completeLocalAction();
    if (match.contentChoice?.side === "player") updateContentChoice();
  }
  render();
  waitForOpponent();
});

const handRegion = byId("hand");
let drag = null;
let suppressHandClick = false;

handRegion.addEventListener("pointerdown", (event) => {
  if (event.pointerType !== "mouse" || event.button !== 0) return;
  suppressHandClick = false;
  if (handRegion.scrollWidth <= handRegion.clientWidth) return;
  drag = { id: event.pointerId, x: event.clientX, scroll: handRegion.scrollLeft, active: false };
});
handRegion.addEventListener("pointermove", (event) => {
  if (drag?.id !== event.pointerId) return;
  const distance = event.clientX - drag.x;
  if (!drag.active && Math.abs(distance) < 5) return;
  if (!drag.active) {
    drag.active = true;
    suppressHandClick = true;
    handRegion.setPointerCapture(event.pointerId);
    handRegion.classList.add("dragging");
  }
  handRegion.scrollLeft = drag.scroll - distance;
});
function finishHandDrag(event) {
  if (drag?.id !== event.pointerId) return;
  drag = null;
  handRegion.classList.remove("dragging");
}
handRegion.addEventListener("pointerup", finishHandDrag);
handRegion.addEventListener("pointercancel", finishHandDrag);
handRegion.addEventListener("lostpointercapture", finishHandDrag);
handRegion.addEventListener("pointerleave", (event) => {
  if (!drag?.active) finishHandDrag(event);
});
handRegion.addEventListener("dragstart", (event) => event.preventDefault());
handRegion.addEventListener("click", (event) => {
  if (suppressHandClick && event.detail > 0) {
    event.stopPropagation();
    suppressHandClick = false;
  }
}, true);

let session;
let snapshot;
let polling = false;
let submitting = false;
let retry;
let collabVersion;
let networkError = "";
let serverOffset = 0;
let exitAfterResult = "../lobby/";

function onlineStatus() {
  const notice = byId("online-battle-status");
  const disconnected = snapshot?.disconnected[0];
  const remaining = disconnected && Math.max(0, Math.ceil((disconnected.deadline - Date.now() - serverOffset) / 1000));
  notice.textContent = networkError || (disconnected ? `상대 재접속 대기 · ${remaining}초` : "");
  notice.hidden = !notice.textContent;
}

function onlineStatusMessage(next, previous) {
  if (next.phase === "finished") return "대전이 종료되었습니다.";
  if (next.disconnected.length) return "상대의 재접속을 기다리고 있습니다.";
  const reaction = next.lastReaction;
  if (reaction && reaction.version !== previous?.lastReaction?.version && (previous || next.contentSelectionPlayerId)) {
    const outcome = { revealed: "손패에서 공개됐습니다.", appeared: "앞면 출연했습니다.", rest: "휴식 존으로 이동했습니다." };
    return `‘${cards.get(reaction.cardId).name}’ ${outcome[reaction.outcome]}${next.contentSelectionPlayerId ? " · 상대 응답 대기" : ""}`;
  }
  if (next.contentSelectionPlayerId) return next.contentSelectionPlayerId === next.selfId
    ? "콘텐츠 효과의 카드를 선택하세요." : "상대가 콘텐츠 효과에 사용할 카드를 선택하고 있습니다.";
  if (next.selectionPlayerId) return next.selectionPlayerId === next.selfId
    ? "합방 후 콘텐츠를 선택하세요." : "상대의 합방 후 선택을 기다리고 있습니다.";
  const ownTurn = next.actorId === next.selfId;
  if (next.phase === "setup") return ownTurn ? "내 방송 슬롯을 선택해 방송 카드를 설치하세요." : "상대가 방송 카드를 설치하고 있습니다.";
  if (previous?.phase === "setup") return "방송 설치를 마쳤습니다. 본게임을 시작합니다.";
  return ownTurn ? "내 행동권입니다." : "상대 행동권입니다.";
}

function applyOnline(next) {
  if (snapshot && next.version < snapshot.version) return;
  serverOffset = next.serverTime - Date.now();
  networkError = "";
  const previous = snapshot;
  if (previous?.version === next.version) {
    onlineStatus();
    return;
  }
  const move = next.lastMove;
  const from = previous && move?.version > previous.version && match.positions.get(move.sourceSlotId);
  const origin = from && slotCharacter(from.side, from.slot)?.getBoundingClientRect();
  const oldSlot = detailSource?.slot;
  const handId = previous?.private.hand[detailSource?.index]?.instanceId;
  const idol = detailSource?.idol;
  snapshot = next;
  if (!previous && !next.selectionPlayerId) collabVersion = next.lastCollab?.version;
  match = projectOnlineBattle(next, cards);
  const note = onlineStatusMessage(next, previous);
  match.log = [note];
  target = null;
  const handIndex = handId ? next.private.hand.findIndex(({ instanceId }) => instanceId === handId) : -1;
  detailSource = oldSlot ? { slot: match.positions.get(oldSlot.id)?.slot }
    : handIndex >= 0 ? { index: handIndex } : idol ? { idol } : null;
  if (byId("zone").querySelector("[data-confirm-content]") && byId("zone").open) byId("zone").close();
  if (setupSlot) closeSetup();
  const first = !selection;
  if (first) selection = match.players.player.idol.id;
  render();
  document.querySelector("main").hidden = false;
  if (first) showCard(selection);
  if (origin) {
    const to = match.positions.get(move.slotId);
    if (to) animateMove(origin, slotCharacter(to.side, to.slot));
  }
  onlineStatus();
  const revealed = next.publicReveal;
  if (next.phase !== "finished" && revealed && revealed.playerId !== next.selfId &&
      revealed.version !== previous?.publicReveal?.version && (previous || revealed.pending)) {
    byId("zone-title").textContent = "상대가 공개한 덱 카드";
    byId("close-zone").hidden = false;
    byId("close-zone").textContent = "닫기";
    byId("zone-cards").innerHTML = revealed.cards.map((id) =>
      `<div class="effect-choice-card"><img src="${art(id)}" alt=""><span>${cards.get(id).name}</span></div>`).join("");
    if (!byId("zone").open) byId("zone").showModal();
  }
  if (next.phase === "finished") {
    if (next.lastCollab && previous && collabVersion !== next.lastCollab.version && next.lastCollab.timeline?.length &&
        next.lastCollab.version > previous.version) {
      if (previous.contentSelectionPlayerId === next.selfId) updateContentChoice();
      openOnlineCollab(next.lastCollab);
    } else {
      if (byId("collab-window").open && next.lastCollab?.timeline) void advanceCollabPlayback(next.lastCollab.timeline);
      if (!collabPlayback?.playing) showOnlineResult();
    }
  } else if (next.contentSelectionPlayerId === next.selfId) {
    byId("collab-window").close();
    if (next.private.contentChoice) updateContentChoice();
    else if (byId("zone").open) {
      byId("zone-title").textContent = "상대 재접속 대기";
      byId("zone-cards").textContent = "연결이 복구되면 선택을 이어갑니다.";
      byId("close-zone").hidden = false;
      byId("close-zone").textContent = "닫기";
    }
  } else if (next.lastCollab && collabVersion !== next.lastCollab.version) {
    if (previous?.contentSelectionPlayerId === next.selfId) updateContentChoice();
    openOnlineCollab(next.lastCollab);
  } else if (previous?.contentSelectionPlayerId === next.selfId) {
    updateContentChoice();
  } else if (byId("collab-window").open) {
    if (next.lastCollab?.timeline) void advanceCollabPlayback(next.lastCollab.timeline);
    drawCollabFollowup();
  }
  const handReveal = next.handReveal;
  if (next.phase !== "finished" && handReveal && handReveal.version !== previous?.handReveal?.version &&
      (previous || (next.contentSelectionPlayerId && next.lastReaction?.kind === "forcedSummon" && next.lastReaction.outcome === "revealed"))) {
    showHandReveal(handReveal.cardId);
  }
}

function openOnlineCollab(event) {
  collabVersion = event.version;
  const { cards: entries, ...result } = event;
  openCollab({ ...result, cards: entries.map(({ cardId }) => cards.get(cardId)) });
}

function exitOnline(href) {
  onlineMatch.forget(session);
  location.replace(href);
}

function showOnlineResult() {
  const won = snapshot.winnerId === snapshot.selfId;
  const draw = !snapshot.winnerId;
  const reason = snapshot.endReason === "surrender" ? (won ? "상대가 항복했습니다." : "항복했습니다.")
    : snapshot.endReason === "disconnect" ? (draw ? "재접속 유예가 동시에 끝났습니다."
      : won ? "상대의 재접속 유예가 끝났습니다." : "재접속 유예가 끝났습니다.")
    : "시청자 10만 명 달성";
  showBattleResult(draw ? "draw" : won ? "win" : "lose", reason);
}

function showBattleResult(outcome, reason) {
  const dialog = byId("battle-result");
  if (dialog.open) return;
  for (const id of ["zone", "collab-window", "battle-surrender", "card-preview", "broadcast-intro"]) byId(id).close();
  dialog.dataset.outcome = outcome;
  byId("result-heading").textContent = { win: "WIN", lose: "LOSE...", draw: "Draw" }[outcome];
  byId("result-reason").textContent = reason;
  byId("result-exit").textContent = online ? "로비로 돌아가기" : tutorial ? "메인으로 돌아가기" : "닫기";
  dialog.showModal();
}

async function refreshOnline() {
  if (polling || snapshot?.phase === "finished") return;
  polling = true;
  try {
    const next = await onlineMatch.state(session);
    if (next.phase === "waiting") {
      location.replace("../lobby/");
      return;
    }
    applyOnline(next);
  } catch (error) {
    if (error.status === 401 || error.status === 404) {
      exitOnline("../lobby/?expired=1");
      return;
    }
    networkError = "서버 연결을 다시 확인하고 있습니다.";
    onlineStatus();
  } finally {
    polling = false;
  }
}

async function sendOnline(action) {
  if (!snapshot || submitting || snapshot.phase === "finished") return;
  submitting = true;
  const key = JSON.stringify([snapshot.version, action]);
  if (retry?.key !== key) retry = { key, command: { ...action, version: snapshot.version, requestId: crypto.randomUUID() } };
  const button = byId("surrender-confirm");
  button.disabled = true;
  try {
    const { state } = await onlineMatch.act(session, retry.command);
    retry = null;
    applyOnline(state);
  } catch (error) {
    if (error.status) retry = null;
    const message = "행동을 확인하지 못했습니다. 잠시 후 다시 시도하세요.";
    if (action.type === "surrender") byId("surrender-error").textContent = message;
    await refreshOnline();
    if (snapshot.phase !== "finished") {
      networkError = message;
      onlineStatus();
      if (["useContent", "chooseContentCard", "finishContentChoice", "acceptReaction", "declineReaction"].includes(action.type) && byId("zone").open) {
        const warning = document.createElement("p");
        warning.textContent = message;
        warning.setAttribute("role", "status");
        byId("zone-cards").querySelector("[role=status]")?.remove();
        byId("zone-cards").append(warning);
      }
      if (action.type === "useCollabContent" || action.type === "skipCollabContent") {
        byId("announce").textContent = message;
      }
    }
  } finally {
    submitting = false;
    button.disabled = false;
  }
}

function startOnline() {
  session = onlineMatch.active();
  if (!session) {
    location.replace("../lobby/");
    return;
  }
  document.querySelector("main").hidden = true;
  byId("reset").hidden = true;
  networkError = "온라인 매치에 연결하는 중입니다.";
  onlineStatus();
  document.querySelector(".site-top").addEventListener("click", (event) => {
    const link = event.target.closest("a");
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!snapshot) return;
    exitAfterResult = link.href;
    byId("surrender-error").textContent = "";
    byId("battle-surrender").showModal();
  });
  byId("keep-playing").addEventListener("click", () => {
    exitAfterResult = "../lobby/";
    byId("battle-surrender").close();
  });
  byId("battle-surrender").addEventListener("cancel", () => { exitAfterResult = "../lobby/"; });
  byId("surrender-confirm").addEventListener("click", () => sendOnline({ type: "surrender" }));
  window.addEventListener("online", refreshOnline);
  window.addEventListener("pageshow", refreshOnline);
  setInterval(refreshOnline, 850);
  setInterval(onlineStatus, 1000);
  refreshOnline();
  if (parameters.has("intro")) battlePresentation.intro();
}

byId("battle-result").addEventListener("cancel", (event) => {
  if (online) event.preventDefault();
});
byId("result-exit").addEventListener("click", () => {
  if (online) exitOnline(exitAfterResult);
  else if (tutorial) location.href = "../";
  else byId("battle-result").close();
});

if (online) startOnline();
else {
  if (tutorial) battleTutorial.start(() => match, render, () => clearTimeout(opponentTimer));
  else if (parameters.has("intro")) battlePresentation.intro();
  reset();
  byId("reset").hidden = false;
  document.querySelector("main").hidden = false;
  if (tutorial) battleTutorial.highlight();
}

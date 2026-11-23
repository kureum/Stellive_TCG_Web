"use strict";

const byId = (id) => document.getElementById(id);
const format = (value) => value.toLocaleString("ko-KR");
const cards = new Map(
  [catalog.idols, catalog.broadcasts, catalog.characters, catalog.contents]
    .flat().map((card) => [card.id, card])
);
const kind = { Idol: "아이돌", Broadcast: "방송", Character: "캐릭터", Content: "콘텐츠" };
const art = (id) => "../assets/" + (availableArt.has(id) ? id : "Card_Backside") + ".webp";
const preset = Number(new URLSearchParams(location.search).get("preset"));
const savedIds = Number.isInteger(preset) && preset >= 1 && preset <= 5
  ? deckRules.readPresets(cards)[preset - 1] : null;
const savedDeck = savedIds && deckRules.inspect(savedIds, cards);
function reviewDeck(id) {
  const idol = cards.get(id);
  const group = (candidates, limit) => {
    const eligible = candidates.filter((card) => deckRules.compatible(card, idol));
    return [...eligible, ...eligible, ...eligible].slice(0, limit);
  };
  return { Idol: [idol], Broadcast: group(catalog.broadcasts, 9),
    Main: group([...catalog.characters, ...catalog.contents], 40) };
}
const playerDeck = savedDeck && !savedDeck.error ? savedDeck.groups : reviewDeck("IDOL-STL04");
const enemyDeck = reviewDeck("IDOL-STL10");
let match;
let opponentTimer;
let selection;
let target;
let setupSlot;

function buttonForSlot(action, side, slot, label) {
  return `<button class="slot-action" data-action="${action}" data-side="${side}" data-x="${slot.x}" data-y="${slot.y}">${label}</button>`;
}

function cardButton(id, rotated = false, attributes = "", faceDown = false) {
  const card = cards.get(id);
  const image = faceDown ? "../assets/Card_Backside.webp" : art(id);
  return `<button class="card${rotated ? " rotated" : ""}" data-card="${id}" aria-label="${card.name} 상세" aria-pressed="${id === selection}" ${attributes}><img src="${image}" alt=""></button>`;
}

function drawSide(key) {
  const side = match.players[key];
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
    let character = '<span class="empty-mark" aria-hidden="true">◇</span>';
    if (guest?.faceDown && guest.side === "enemy") {
      character = '<div class="card rotated" aria-label="상대 뒷면 캐릭터" role="img"><img src="../assets/Card_Backside.webp" alt=""></div>';
    } else if (guest) {
      character = cardButton(guest.card.id, guest.side === "enemy", `data-slot-side="${key}" ${coordinate}`, guest.faceDown);
    }
    let status = "<small>빈 출연 자리</small>";
    if (guest) status = guest.faceDown ? "<small>뒷면 출연</small>"
      : `<span class="stats">체력 ${match.hp(slot)} · 텐션 ${guest.card.tension}</span>`;
    if (target?.type === "appear" && key === "player") {
      const options = [];
      if (!match.appearError("player", target.index, slot)) options.push(buttonForSlot("appear", key, slot, "앞면 출연"));
      if (!match.appearError("player", target.index, slot, true)) options.push(buttonForSlot("face-down", key, slot, "뒷면 출연"));
      if (options.length) status = options.join("");
    } else if (target?.type === "flip" && target.slot === slot) {
      status = buttonForSlot("flip", key, slot, "플립 출연");
    } else if (target?.type === "move" && match.canMove("player", target.side, target.slot, key, slot)) {
      status = buttonForSlot("move", key, slot, "이동");
    }
    return `<div class="slot occupied ${guest ? "" : "empty"}" ${coordinate}>${character}<div class="slot-info"><button class="broadcast" data-card="${slot.broadcast.id}" aria-pressed="${slot.broadcast.id === selection}">${slot.broadcast.name}</button>${status}</div></div>`;
  }));
  const idolName = enemy ? `<b>${side.idol.name}</b>` : "";
  const idol = `${idolName}<div class="idol-card-space">${cardButton(side.idol.id, enemy)}</div>`;
  byId(key).innerHTML = `<div class="identity"><small>${label}${enemy ? " · 손패 " + side.hand.length + "장" : ""}</small>${idol}<div class="viewers">시청자<strong>${format(side.viewers)}</strong></div></div>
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

function showCard(id) {
  selection = id;
  const card = cards.get(id);
  const stats = [
    ["코스트", card.appearCost ?? card.activeCost ?? card.cost],
    ["체력", card.hpMax],
    ["합방 텐션", card.tension],
    ["시청자 보정", card.viewersModifier],
    ["방송 한도", card.maxBroadcastSlots],
  ].filter(([, value]) => Number.isFinite(value));
  const effects = [...(card.effects ?? []), ...(card.active ?? []), ...(card.passive ?? [])];
  byId("detail").innerHTML = `<img src="${art(id)}" alt="${card.name} 카드"><small class="kind">${kind[card.kind]} · ${card.rarity} ${(card.charm ?? []).join(" / ")}</small><h1>${card.name}</h1><dl>${stats.map(([name, value]) => `<div><dt>${name}</dt><dd>${format(value)}</dd></div>`).join("")}</dl><p class="tags">${(card.hashtags ?? []).join(" ")}</p><div class="effects">${effects.map((effect) => `<p>${formatEffectText(effect)}</p>`).join("")}</div>`;
  document.querySelectorAll("[data-card]").forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.card === id);
  });
  showTab(false);
}

function render() {
  const myAction = match.actor === "player";
  byId("round").textContent = String(match.turn).padStart(2, "0");
  byId("owner").textContent = match.phase === "finished" ? "대전 종료" : myAction ? "내 턴" : "상대 턴";
  byId("battle-source").textContent = match.phase === "setup" ? "방송 설치" : "본게임";
  const end = byId("end");
  end.textContent = match.phase === "finished" ? "대전 종료" : !myAction ? "상대 턴" :
    match.phase === "setup" ? "방송 설치" : match.usedAction ? "행동 종료" : "패스";
  end.disabled = !myAction || match.phase !== "main";
  byId("turn-control").dataset.turn = match.phase === "finished" ? "" : match.actor;
  byId("history").replaceChildren(...match.log.map((message) => {
    const item = document.createElement("li");
    item.textContent = message;
    return item;
  }));
  byId("match-note").textContent = target?.hint ?? match.log[0];
  drawSide("enemy");
  drawSide("player");
  const player = match.players.player;
  byId("player-idol").innerHTML = `<small>내 아이돌</small><strong>${player.idol.name}</strong>`;
  byId("hand").innerHTML = player.hand.map((card, index) => cardButton(card.id, false, `data-hand-index="${index}"`)).join("");
  byId("hand-count").textContent = player.hand.length + "장";
}

function waitForOpponent() {
  clearTimeout(opponentTimer);
  if (match.actor !== "enemy" || match.phase === "finished") return;
  opponentTimer = setTimeout(() => {
    if (match.phase === "setup") {
      const slot = match.players.enemy.slots.find((slot) => match.canInstall("enemy", slot));
      if (slot) match.install("enemy", slot, 0);
    } else {
      match.tryEnemyAppearance();
      match.finishAction("enemy");
    }
    render();
    waitForOpponent();
  }, 700);
}

function reset() {
  match = new BroadcastMatch(playerDeck, enemyDeck);
  selection = match.players.player.idol.id;
  target = null;
  closeSetup();
  render();
  byId("hand").scrollLeft = 0;
  showCard(selection);
  waitForOpponent();
}

function openZone(key, zone) {
  const side = match.players[key];
  const labels = { deck: "덱", broadcastDeck: "방송 덱", rest: "휴식 존" };
  const count = { deck: side.main.length, broadcastDeck: side.broadcasts.length, rest: side.rest.length }[zone];
  byId("zone-title").textContent = `${key === "player" ? "나" : "상대"} · ${labels[zone]} · ${count}장`;
  byId("zone-cards").innerHTML = zone === "rest"
    ? side.rest.map((card) => cardButton(card.id)).join("") || "<p>휴식 중인 카드가 없습니다.</p>"
    : '<img class="card" src="../assets/Card_Backside.webp" alt="카드 뒷면"><p>남은 카드 수를 표시합니다.</p>';
  byId("zone").showModal();
}

function openSetup(slot) {
  if (!match.canInstall("player", slot)) return;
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
  byId("battle").hidden = true;
  byId("broadcast-setup").hidden = false;
  showTab(false);
  byId("cancel-setup").focus();
}

function closeSetup(restoreFocus = false) {
  const slot = setupSlot;
  setupSlot = null;
  byId("broadcast-setup").hidden = true;
  byId("battle").hidden = false;
  if (restoreFocus && slot) {
    byId("player").querySelector(`[data-action="setup"][data-x="${slot.x}"][data-y="${slot.y}"]`)?.focus();
  }
}

function previewBroadcast(id) {
  showCard(id);
  byId("broadcast-choices").querySelectorAll("[data-broadcast-preview]").forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.broadcastPreview === id);
  });
}

function selectBattleCard(button) {
  const { card, handIndex, slotSide, x, y } = button.dataset;
  target = null;
  if (handIndex !== undefined && match.phase === "main" && match.actor === "player" && !match.usedAction &&
      cards.get(card).kind === "Character") {
    const index = Number(handIndex);
    const empty = match.players.player.slots.filter((slot) => slot.broadcast && !slot.guest);
    const canAppear = empty.some((slot) => !match.appearError("player", index, slot) ||
      !match.appearError("player", index, slot, true));
    target = canAppear ? { type: "appear", index, hint: "내 방송 슬롯에서 출연 방식을 선택하세요." }
      : { hint: match.appearError("player", index, empty[0]) };
  } else if (slotSide) {
    const slot = match.slot(slotSide, Number(x), Number(y));
    if (slot.guest?.side === "player" && match.phase === "main" && match.actor === "player" && !match.usedAction) {
      if (slot.guest.faceDown) {
        const error = match.flipError("player", slot);
        target = error ? { hint: error } : { type: "flip", slot,
          hint: `시청자 ${format(slot.guest.card.appearCost)}명을 사용해 플립 출연합니다.` };
      } else {
        const canMove = Object.entries(match.players).some(([key, side]) =>
          side.slots.some((to) => match.canMove("player", slotSide, slot, key, to)));
        target = canMove ? { type: "move", side: slotSide, slot, hint: "이동할 방송 슬롯을 선택하세요." }
          : { hint: "현재 이동할 수 있는 방송 슬롯이 없습니다." };
      }
    }
  }
  selection = card;
  render();
  showCard(card);
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-card], [data-zone], [data-action], [data-install-card], [data-broadcast-preview]");
  if (!button) return;
  const { card, side, zone, action, x, y, installCard, broadcastPreview } = button.dataset;
  if (broadcastPreview) {
    previewBroadcast(broadcastPreview);
  } else if (installCard) {
    const index = match.players.player.broadcasts.findIndex((card) => card.id === installCard);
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
    } else {
      if (!target) return;
      let changed;
      if (action === "flip") {
        changed = match.flip("player", slot);
      } else if (action === "move") {
        changed = match.move("player", target.side, target.slot, side, slot);
      } else {
        changed = match.appear("player", target.index, slot, action === "face-down");
      }
      if (changed) {
        target = null;
        render();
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
byId("log-tab").addEventListener("click", () => showTab(true));
byId("cancel-setup").addEventListener("click", () => closeSetup(true));
byId("broadcast-setup").addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeSetup(true);
});
byId("close-zone").addEventListener("click", () => byId("zone").close());
byId("reset").addEventListener("click", reset);
byId("end").addEventListener("click", () => {
  if (!match.finishAction("player")) return;
  target = null;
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

reset();

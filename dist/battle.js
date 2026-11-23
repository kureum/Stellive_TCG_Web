"use strict";

const byId = (id) => document.getElementById(id);
const format = (value) => value.toLocaleString("ko-KR");
const cards = new Map(
  [catalog.idols, catalog.broadcasts, catalog.characters, catalog.contents]
    .flat().map((card) => [card.id, card])
);
const kind = { Idol: "아이돌", Broadcast: "방송", Character: "캐릭터", Content: "콘텐츠" };
const art = (id) => "../assets/" + (availableArt.has(id) ? id : "Card_Backside") + ".webp";
const sides = {
  enemy: {
    label: "상대", idol: "IDOL-STL10", viewers: 18000, deck: 21, broadcastDeck: 3,
    rest: ["CNTS-STR016"], broadcasts: ["BRST-STL003", "BRST-STL010", "BRST-STL001"],
    field: ["CHTR-STR005", "CHTR-STR009", null],
  },
  player: {
    label: "나", idol: "IDOL-STL04", viewers: 24500, deck: 20, broadcastDeck: 3,
    rest: ["CNTS-STR001", "CHTR-PST001"], broadcasts: ["BRST-STL004", "BRST-STL008", "BRST-STL001"],
    field: ["CHTR-STR001", null, "CHTR-STR004"],
  },
};
let hand = ["CHTR-STR003", "CNTS-STR002", "CHTR-PST004", "CNTS-STR005", "CHTR-STR002"];
let initialLog = ["내 턴이 시작되었습니다.", "상대 전장에 메이드 린이 출연했습니다."];
const preset = Number(new URLSearchParams(location.search).get("preset"));
const savedIds = Number.isInteger(preset) && preset >= 1 && preset <= 5
  ? deckRules.readPresets(cards)[preset - 1]
  : null;
const savedDeck = savedIds && deckRules.inspect(savedIds, cards);
const usingPreset = Boolean(savedDeck && !savedDeck.error);
if (usingPreset) {
  const { Idol: [idol], Broadcast: broadcasts, Main: main } = savedDeck.groups;
  Object.assign(sides.player, {
    idol: idol.id, deck: main.length - 5, broadcastDeck: broadcasts.length - 3,
    rest: [], broadcasts: broadcasts.slice(0, 3).map((card) => card.id),
    field: [null, null, null], viewers: idol.baseViewersPerPrep,
  });
  hand = main.slice(0, 5).map((card) => card.id);
  initialLog = [`프리셋 ${preset}으로 검수용 전장을 열었습니다.`];
  byId("battle-source").textContent = `프리셋 ${preset} · 시안`;
}
let selection = hand[0];
let myTurn = true;
const initialTurn = usingPreset ? 1 : 4;
let turn = initialTurn;
let messages = [...initialLog];

function cardButton(id, rotated = false) {
  const card = cards.get(id);
  return `<button class="card${rotated ? " rotated" : ""}" data-card="${id}" aria-label="${card.name} 상세" aria-pressed="${id === selection}"><img src="${art(id)}" alt=""></button>`;
}

function drawSide(key) {
  const side = sides[key];
  // Unity uses each owner's perspective. The front rows meet at y=2,
  // with opposite x coordinates across the center line.
  const enemy = key === "enemy";
  const columns = enemy ? [3, 2, 1] : [1, 2, 3];
  const rows = enemy ? [1, 2] : [2, 1];
  const slots = rows.flatMap((y) => columns.map((x) => {
    const coordinate = `data-x="${x}" data-y="${y}"`;
    if (y === 1) {
      return `<div class="slot empty" ${coordinate}><span class="empty-mark" aria-hidden="true">◇</span><small>빈 방송 자리</small></div>`;
    }
    const broadcast = side.broadcasts[x - 1];
    const id = side.field[x - 1];
    const card = cards.get(id);
    const character = card ? cardButton(id, enemy) : '<span class="empty-mark" aria-hidden="true">◇</span>';
    const status = card ? `<span class="stats">체력 ${card.hpMax} · 텐션 ${card.tension}</span>` : '<small>빈 출연 자리</small>';
    return `<div class="slot occupied ${id ? "" : "empty"}" ${coordinate}>${character}<div class="slot-info"><button class="broadcast" data-card="${broadcast}" aria-pressed="${broadcast === selection}">${cards.get(broadcast).name}</button>${status}</div></div>`;
  }));
  const idolName = enemy ? `<b>${cards.get(side.idol).name}</b>` : "";
  const idol = `${idolName}<div class="idol-card-space">${cardButton(side.idol, enemy)}</div>`;
  byId(key).innerHTML = `<div class="identity"><small>${side.label}${enemy ? " · 손패 4장" : ""}</small>${idol}<div class="viewers">시청자<strong>${format(side.viewers)}</strong></div></div>
    <div class="lanes" aria-label="${side.label} 방송 슬롯">${slots.join("")}</div>
    <div class="zones">
      <button class="zone-btn" data-side="${key}" data-zone="deck">덱 <b>${side.deck}</b></button>
      <button class="zone-btn" data-side="${key}" data-zone="broadcastDeck">방송 덱 <b>${side.broadcastDeck}</b></button>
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
  byId("detail").innerHTML = `<img src="${art(id)}" alt="${card.name} 카드"><small class="kind">${kind[card.kind]} · ${card.rarity} ${(card.charm ?? []).join(" / ")}</small><h1>${card.name}</h1><dl>${stats.map(([name, value]) => `<div><dt>${name}</dt><dd>${format(value)}</dd></div>`).join("")}</dl><p class="tags">${(card.hashtags ?? []).join(" ")}</p><div class="effects">${effects.map(({description}) => `<p>${description}</p>`).join("")}</div>`;
  document.querySelectorAll("[data-card]").forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.card === id);
  });
  showTab(false);
}

function drawTurn() {
  byId("round").textContent = String(turn).padStart(2, "0");
  byId("owner").textContent = myTurn ? "내 턴" : "상대 턴";
  const end = byId("end");
  end.textContent = myTurn ? "턴 종료" : "상대 턴";
  end.disabled = !myTurn;
  byId("turn-control").dataset.turn = myTurn ? "player" : "enemy";
  byId("history").replaceChildren(...messages.map((message) => {
    const item = document.createElement("li");
    item.textContent = message;
    return item;
  }));
}

function reset() {
  selection = hand[0];
  myTurn = true;
  turn = initialTurn;
  messages = [...initialLog];
  drawSide("enemy");
  drawSide("player");
  const idol = sides.player.idol;
  byId("player-idol").innerHTML = `<small>내 아이돌</small><strong>${cards.get(idol).name}</strong>`;
  byId("hand").innerHTML = hand.map((id) => cardButton(id)).join("");
  byId("hand").scrollLeft = 0;
  byId("hand-count").textContent = hand.length + "장";
  drawTurn();
  showCard(selection);
}

function openZone(key, zone) {
  const side = sides[key];
  const labels = { deck: "덱", broadcastDeck: "방송 덱", rest: "휴식 존" };
  const count = zone === "rest" ? side.rest.length : side[zone];
  byId("zone-title").textContent = `${side.label} · ${labels[zone]} · ${count}장`;
  byId("zone-cards").innerHTML = zone === "rest"
    ? side.rest.map((id) => cardButton(id)).join("")
    : '<img class="card" src="../assets/Card_Backside.webp" alt="카드 뒷면"><p>남은 카드 수를 표시합니다.</p>';
  byId("zone").showModal();
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-card], [data-zone]");
  if (!button) return;
  if (button.dataset.card) {
    if (byId("zone").open) byId("zone").close();
    showCard(button.dataset.card);
  } else {
    openZone(button.dataset.side, button.dataset.zone);
  }
});
byId("detail-tab").addEventListener("click", () => showTab(false));
byId("log-tab").addEventListener("click", () => showTab(true));
byId("close-zone").addEventListener("click", () => byId("zone").close());
byId("reset").addEventListener("click", reset);
byId("end").addEventListener("click", () => {
  if (!myTurn) return;
  myTurn = false;
  turn += 1;
  const message = "상대 턴이 시작되었습니다.";
  messages.unshift(message);
  byId("announce").textContent = message;
  drawTurn();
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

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
let detailSource;
const displayedViewers = new Map();

function buttonForSlot(action, side, slot, label) {
  return `<button class="slot-action" data-action="${action}" data-side="${side}" data-x="${slot.x}" data-y="${slot.y}">${label}</button>`;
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
    { duration: Math.min(580, Math.max(300, 220 + distance * 0.75)), easing: "cubic-bezier(.25,.6,.3,1)" }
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
    let status = "<small>빈 출연 자리</small>";
    if (guest) status = guest.faceDown ? "<small>뒷면 출연</small>"
      : `<span class="stats">체력 ${statValue(match.hp(slot), guest.card.hpMax)} · 텐션 ${statValue(match.tension(slot), guest.card.tension)}</span>`;
    if (target?.type === "appear" && key === "player") {
      const options = [];
      if (!match.appearError("player", target.index, slot)) options.push(buttonForSlot("appear", key, slot, "앞면 출연"));
      if (!match.appearError("player", target.index, slot, true)) options.push(buttonForSlot("face-down", key, slot, "뒷면 출연"));
      if (options.length) status = options.join("");
    } else if (target?.type === "flip" && target.slot === slot) {
      status = buttonForSlot("flip", key, slot, "플립 출연");
    } else if (target?.type === "move") {
      if (match.canMove("player", target.side, target.slot, key, slot)) {
        status = buttonForSlot("move", key, slot, "이동");
      } else if (match.canCollab("player", target.side, target.slot, key, slot)) {
        status = buttonForSlot("collab", key, slot, "합방");
      }
    } else if (target?.type === "content" && !match.contentError("player", target.index, slot)) {
      status = buttonForSlot("content", key, slot, "콘텐츠 설치");
    } else if (target?.type === "effect" && !match.effectError("player", target.source, slot)) {
      status = buttonForSlot("effect", key, slot, "대상 선택");
    }
    const broadcast = cardButton(slot.broadcast.id, false, `data-platform-owner="${key}"`, false, "slot-broadcast-card");
    const content = slot.content
      ? cardButton(slot.content.card.id, slot.content.side === "enemy", `data-platform-owner="${slot.content.side}"`,
        false, guest ? "slot-content-card tucked" : "slot-content-card") : "";
    const name = `<small class="slot-broadcast-name" title="${slot.broadcast.name}">${slot.broadcast.name}</small>`;
    return `<div class="slot occupied" ${coordinate}>
      <div class="slot-art">${broadcast}${content}${character}</div>
      <div class="slot-info">${name}${status}</div>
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

function detailAction(card, source) {
  if (!source || (source.slot && source.slot.guest?.side !== "player")) return "";
  const { index, slot, idol } = source;
  if (index !== undefined && (card.kind !== "Content" || match.players.player.hand[index] !== card)) return "";
  const action = index !== undefined ? "카드 사용" : "효과 사용";
  const candidates = match.allSlots();
  let error = "";
  if (source.passive) {
    error = "설치 중 자동으로 적용되는 효과입니다.";
  } else if (!match.actionReady("player")) {
    error = "현재 행동권에서 사용할 수 없습니다.";
  } else if (index !== undefined) {
    if (!candidates.some((target) => !match.contentError("player", index, target))) {
      error = match.contentError("player", index);
    }
  } else if (slot?.guest?.faceDown) {
    error = match.flipError("player", slot);
  } else if (idol || slot?.guest?.side === "player") {
    if (!candidates.some((target) => !match.effectError("player", slot ?? null, target))) {
      error = match.effectError("player", slot ?? null);
    }
  } else {
    return "";
  }
  return `<div class="detail-action"><button class="primary" data-use-detail ${error ? "disabled" : ""}>${action}</button>${error ? `<p>${error}</p>` : ""}</div>`;
}

function showCard(id, source = null, openTab = true) {
  selection = id;
  detailSource = source;
  const card = cards.get(id);
  const slot = source?.slot?.guest?.card === card && !source.slot.guest.faceDown ? source.slot : null;
  const stats = [
    ["코스트", card.appearCost ?? card.activeCost ?? card.cost, undefined],
    ["체력", slot ? match.hp(slot) : card.hpMax, card.hpMax],
    ["합방 텐션", slot ? match.tension(slot) : card.tension, card.tension],
    ["시청자 보정", card.viewersModifier],
    ["방송 한도", card.maxBroadcastSlots],
  ].filter(([, value]) => Number.isFinite(value));
  const effects = [...(card.effects ?? []), ...(card.active ?? []), ...(card.passive ?? [])];
  byId("detail").innerHTML = `<img src="${art(id)}" alt="${card.name} 카드"><small class="kind">${kind[card.kind]} · ${card.rarity} ${(card.charm ?? []).join(" / ")}</small><h1>${card.name}</h1><dl>${stats.map(([name, value, original]) => `<div><dt>${name}</dt><dd>${original === undefined ? format(value) : statValue(value, original)}</dd></div>`).join("")}</dl><p class="tags">${(card.hashtags ?? []).join(" ")}</p><div class="effects">${effects.map((effect) => `<p>${formatEffectText(effect)}</p>`).join("")}</div>${detailAction(card, source)}`;
  document.querySelectorAll("[data-card]").forEach((button) => {
    button.setAttribute("aria-pressed", button.dataset.card === id);
  });
  if (openTab) showTab(false);
}

function render() {
  const myAction = match.actor === "player";
  byId("round").textContent = String(match.turn).padStart(2, "0");
  byId("owner").textContent = match.phase === "finished" ? "대전 종료" : myAction ? "내 턴" : "상대 턴";
  byId("battle-source").textContent = match.phase === "setup" ? "방송 설치" : "본게임";
  const end = byId("end");
  end.textContent = match.phase === "finished" ? "대전 종료" : !myAction ? "상대 턴" :
    match.phase === "setup" ? "방송 설치" : match.usedAction ? "행동 종료" : "패스";
  end.disabled = !myAction || match.phase !== "main" || Boolean(match.afterCollab || match.contentChoice);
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
  if (detailSource) showCard(selection, detailSource, false);
}

function waitForOpponent() {
  clearTimeout(opponentTimer);
  if (match.actor !== "enemy" || match.phase === "finished") return;
  opponentTimer = setTimeout(() => {
    if (match.phase === "setup") {
      const slot = match.players.enemy.slots.find((slot) => match.canInstall("enemy", slot));
      if (slot) match.install("enemy", slot, 0);
    } else {
      for (const fromSide of ["enemy", "player"]) {
        for (const from of match.players[fromSide].slots) {
          for (const toSide of ["player", "enemy"]) {
            const to = match.players[toSide].slots.find((slot) => match.canCollab("enemy", fromSide, from, toSide, slot));
            if (to) {
              openCollab(match.collab("enemy", fromSide, from, toSide, to));
              return;
            }
          }
        }
      }
      match.tryEnemyAppearance();
      match.finishAction("enemy");
    }
    render();
    waitForOpponent();
  }, 700);
}

function reset() {
  if (byId("collab-window").open) byId("collab-window").close();
  if (byId("zone").open) byId("zone").close();
  byId("close-zone").hidden = false;
  byId("close-zone").textContent = "닫기";
  match = new BroadcastMatch(playerDeck, enemyDeck);
  displayedViewers.clear();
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
  const { card, handIndex, slotSide, x, y, idol, platformOwner } = button.dataset;
  const sourceSlot = slotSide ? match.slot(slotSide, Number(x), Number(y)) : null;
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
          side.slots.some((to) => match.canMove("player", slotSide, slot, key, to) || match.canCollab("player", slotSide, slot, key, to)));
        target = canMove ? { type: "move", side: slotSide, slot, hint: "이동 또는 합방할 방송 슬롯을 선택하세요." }
          : { hint: "현재 이동할 수 있는 방송 슬롯이 없습니다." };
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
    if (card.contentType === "Lasting") {
      target = { type: "content", index: source.index, hint: "설치할 내 방송 슬롯을 선택하세요." };
    } else {
      byId("zone-title").textContent = "콘텐츠 사용";
      byId("zone-cards").innerHTML = `<p>‘${card.name}’을 사용하시겠습니까?</p><button class="primary" data-confirm-content="${source.index}">사용</button>`;
      byId("zone").showModal();
      return;
    }
  } else if (source.slot?.guest?.faceDown) {
    target = { type: "flip", slot: source.slot, hint: "플립 출연할 슬롯을 확인하세요." };
  } else {
    target = { type: "effect", source: source.slot ?? null, hint: "효과를 적용할 캐릭터를 선택하세요." };
  }
  render();
}

function updateContentChoice() {
  const choice = match.contentChoice;
  byId("close-zone").hidden = choice?.kind === "discard";
  byId("close-zone").textContent = choice?.kind === "return" ? "선택 완료" : "닫기";
  if (!choice) {
    byId("zone").close();
    return;
  }
  byId("zone-title").textContent = choice.kind === "discard"
    ? `버릴 카드 선택 · ${choice.remaining}장 남음`
    : `덱으로 되돌릴 카드 선택 · 최대 ${choice.remaining}장`;
  byId("zone-cards").innerHTML = match.contentCandidates("player").map((card, index) => `
    <button class="effect-choice-card quiet" data-content-choice="${index}">
      <img src="${art(card.id)}" alt=""><span>${card.name}</span>
    </button>`).join("");
  byId("zone").querySelector("[data-content-choice]")?.focus();
}

function dismissZone(event) {
  event?.preventDefault();
  if (match.contentChoice?.kind === "discard") return;
  if (match.finishContentChoice("player")) {
    render();
    updateContentChoice();
  } else {
    byId("zone").close();
  }
}

function drawCollabFollowup() {
  const available = match.players.player.hand.map((_, index) => {
    const use = match.collabContent("player", index);
    return use ? `<button class="quiet" data-post-collab="${index}">${use.card.name} 사용</button>` : "";
  }).join("");
  byId("collab-followup").innerHTML = available ? `<p>합방 후 콘텐츠를 사용하시겠습니까?</p>${available}`
    : "<p>합방 결과를 확인했습니다. 합방을 종료할 수 있습니다.</p>";
}

function openCollab(result) {
  target = null;
  render();
  byId("collab-stage").innerHTML = result.cards.map((card, index) =>
    `<figure class="collab-card ${index === 0 ? "collab-guest" : "collab-host"}${result.counter ? " collab-counter" : ""}${result.defeated[index] ? " collab-defeated" : ""}">
      <img src="${art(card.id)}" alt=""><figcaption><strong>${card.name}</strong><small>텐션 ${statValue(result.tension[index], card.tension)} · 체력 ${statValue(result.before[index], card.hpMax)} → ${statValue(result.after[index], card.hpMax)}</small>${result.defeated[index] ? "<small>휴식 존으로 이동</small>" : ""}</figcaption>
    </figure>`).join('<span class="collab-impact" aria-hidden="true">✦</span>');
  drawCollabFollowup();
  byId("collab-window").showModal();
}

function finishCollab() {
  if (!match.afterCollab) return;
  const actor = match.afterCollab.side;
  byId("collab-window").close();
  match.closeCollab();
  if (actor === "enemy") match.finishAction("enemy");
  render();
  showCard(selection);
  waitForOpponent();
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-card], [data-zone], [data-action], [data-install-card], [data-broadcast-preview], [data-use-detail], [data-confirm-content], [data-post-collab], [data-content-choice]");
  if (!button) return;
  const { card, side, zone, action, x, y, installCard, broadcastPreview } = button.dataset;
  if (button.dataset.useDetail !== undefined) {
    useDetail();
  } else if (button.dataset.confirmContent !== undefined) {
    if (match.useContent("player", Number(button.dataset.confirmContent))) {
      target = null;
      render();
      showCard(selection);
      updateContentChoice();
    }
  } else if (button.dataset.contentChoice !== undefined) {
    if (match.chooseContentCard("player", Number(button.dataset.contentChoice))) {
      render();
      updateContentChoice();
    }
  } else if (button.dataset.postCollab !== undefined) {
    if (match.useCollabContent("player", Number(button.dataset.postCollab))) {
      render();
      drawCollabFollowup();
    }
  } else if (broadcastPreview) {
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
      let origin;
      if (action === "collab") {
        const result = match.collab("player", target.side, target.slot, side, slot);
        if (result) openCollab(result);
        return;
      } else if (action === "content") {
        changed = match.useContent("player", target.index, slot);
      } else if (action === "effect") {
        changed = match.useEffect("player", target.source, slot);
      } else if (action === "flip") {
        changed = match.flip("player", slot);
      } else if (action === "move") {
        origin = slotCharacter(target.side, target.slot)?.getBoundingClientRect();
        changed = match.move("player", target.side, target.slot, side, slot);
      } else {
        changed = match.appear("player", target.index, slot, action === "face-down");
      }
      if (changed) {
        target = null;
        render();
        showCard(selection);
        if (origin) animateMove(origin, slotCharacter(side, slot));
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
byId("close-zone").addEventListener("click", dismissZone);
byId("zone").addEventListener("cancel", dismissZone);
byId("close-collab").addEventListener("click", finishCollab);
byId("collab-window").addEventListener("cancel", (event) => {
  event.preventDefault();
  finishCollab();
});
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

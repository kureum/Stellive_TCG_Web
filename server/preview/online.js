"use strict";

const byId = (id) => document.getElementById(id);
const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
const sessionKey = "stellive.online-setup";
let session = JSON.parse(sessionStorage.getItem(sessionKey) ?? "null");
let state;
let pending = false;
let refreshing = false;
let retryCommand;

function reviewDeck(id) {
  const idol = cards.get(id);
  const group = (pool, count) => {
    const ids = pool.filter((card) => deckRules.compatible(card, idol)).map((card) => card.id);
    return [...ids, ...ids, ...ids].slice(0, count);
  };
  return [id, ...group(catalog.broadcasts, 9), ...group([...catalog.characters, ...catalog.contents], 40)];
}

async function request(path, body, authenticated = false) {
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  if (authenticated) headers.Authorization = "Bearer " + session.token;
  const response = await fetch("/api/matches" + path, {
    method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
  return result;
}

function render(next) {
  if (state && state.version >= next.version) return;
  state = next;
  byId("entry").hidden = true;
  byId("match").hidden = false;
  byId("room-id").textContent = state.matchId;
  const mine = state.actorId === state.selfId;
  byId("status").textContent = state.phase === "waiting" ? "상대에게 방 코드를 전달하세요."
    : state.phase === "finished" ? (state.winnerId === state.selfId ? "승리했습니다." : "상대가 승리했습니다.")
    : state.phase === "main" ? `${state.turn}턴 · ${mine ? "내 행동권" : "상대 행동권"}`
    : mine ? "설치할 방송 카드와 슬롯을 선택하세요." : "상대가 방송 카드를 설치하고 있습니다.";
  const previous = byId("broadcast").value;
  byId("broadcast").replaceChildren(...state.private.broadcasts.map((card) =>
    new Option(cards.get(card.cardId).name, card.instanceId)
  ));
  if (state.private.broadcasts.some((card) => card.instanceId === previous)) byId("broadcast").value = previous;
  byId("broadcast").disabled = !mine || state.phase !== "setup";
  byId("hand-list").replaceChildren(...state.private.hand.map((card) => {
    const item = document.createElement("li");
    item.textContent = cards.get(card.cardId).name;
    return item;
  }));
  const main = state.phase === "main";
  byId("broadcast-control").hidden = state.phase !== "setup";
  byId("appearance-control").hidden = !main;
  const characterIds = new Set(state.private.appearances.map((choice) => choice.cardInstanceId));
  const previousAppearance = byId("appearance").value;
  byId("appearance").replaceChildren(...state.private.hand.filter((card) => characterIds.has(card.instanceId))
    .map((card) => new Option(cards.get(card.cardId).name, card.instanceId)));
  if (characterIds.has(previousAppearance)) byId("appearance").value = previousAppearance;
  byId("appearance").disabled = characterIds.size === 0;
  const finish = byId("finish-action");
  finish.hidden = !main;
  finish.disabled = !state.private.finishAction;
  finish.textContent = state.private.finishAction === "end" ? "행동 종료" : "패스";
  drawPlatforms();
}

function drawPlatforms() {
  for (const participant of state.participants) {
    const self = participant.id === state.selfId;
    const prefix = self ? "self" : "opponent";
    byId(prefix + "-summary").textContent =
      `${cards.get(participant.idol.cardId).name} · 시청자 ${participant.viewers.toLocaleString("ko-KR")} · 손패 ${participant.handCount}장 · 방송 덱 ${participant.broadcastDeckCount}장`;
    const slots = [...participant.slots].sort((a, b) => self ? b.y - a.y || a.x - b.x : a.y - b.y || b.x - a.x);
    byId(prefix + "-slots").replaceChildren(...slots.map((slot) => {
      const item = document.createElement("article");
      const broadcast = document.createElement("div");
      broadcast.textContent = slot.broadcast ? cards.get(slot.broadcast.cardId).name : "빈 슬롯";
      item.append(broadcast);
      if (slot.character) {
        const guest = document.createElement("div");
        const known = slot.character.faceDown
          ? state.private.faceDown.find((entry) => entry.slotId === slot.id)?.card
          : slot.character;
        guest.textContent = slot.character.faceDown
          ? (known ? "뒷면 · " + cards.get(known.cardId).name : "뒷면 캐릭터")
          : `${cards.get(known.cardId).name} · 체력 ${slot.character.hp} · 텐션 ${slot.character.tension}`;
        item.append(guest);
      }
      if (!self) return item;
      const button = (label, type, cardInstanceId) => {
        const control = document.createElement("button");
        control.type = "button";
        control.textContent = label;
        control.addEventListener("click", () => submit(type, slot.id, cardInstanceId?.()));
        item.append(control);
      };
      if (state.private.installationSlots.includes(slot.id)) {
        button(`설치 (${slot.x}, ${slot.y})`, "installBroadcast", () => byId("broadcast").value);
      }
      const selected = byId("appearance").value;
      for (const choice of state.private.appearances) {
        if (choice.slotId !== slot.id || choice.cardInstanceId !== selected) continue;
        button(choice.faceDown ? "뒷면 출연" : "앞면 출연",
          choice.faceDown ? "appearFaceDown" : "appearFaceUp", () => selected);
      }
      if (state.private.flipSlots.includes(slot.id)) button("플립 출연", "flipAppearance");
      return item;
    }));
  }
}

async function enter(path) {
  if (pending) return;
  pending = true;
  try {
    const result = await request(path, { deck: reviewDeck(byId("deck").value) });
    session = { id: result.state.matchId, token: result.token };
    sessionStorage.setItem(sessionKey, JSON.stringify(session));
    render(result.state);
  } catch (error) {
    byId("status").textContent = "방에 접속할 수 없습니다. 방 코드와 참가 상태를 확인하세요.";
  } finally {
    pending = false;
  }
}

async function submit(type, slotId, cardInstanceId) {
  if (pending) return;
  pending = true;
  if (!retryCommand || retryCommand.version !== state.version || retryCommand.slotId !== slotId ||
      retryCommand.cardInstanceId !== cardInstanceId || retryCommand.type !== type) {
    retryCommand = { requestId: crypto.randomUUID(), version: state.version, type, cardInstanceId, slotId };
  }
  try {
    const result = await request(`/${session.id}/actions`, retryCommand, true);
    retryCommand = null;
    render(result.state);
  } catch (error) {
    if (error.status) retryCommand = null;
    byId("status").textContent = "행동을 확인하지 못했습니다. 상태를 다시 확인한 뒤 시도하세요.";
  } finally {
    pending = false;
  }
}

async function refresh() {
  if (!session || refreshing) return;
  refreshing = true;
  try {
    render(await request(`/${session.id}`, undefined, true));
  } catch (error) {
    if (error.status === 401 || error.status === 404) {
      sessionStorage.removeItem(sessionKey);
      session = null;
      state = null;
      byId("entry").hidden = false;
      byId("match").hidden = true;
      byId("status").textContent = "기존 방 세션이 만료되었습니다.";
    }
  } finally {
    refreshing = false;
  }
}

byId("create").addEventListener("click", () => enter(""));
byId("entry").addEventListener("submit", (event) => {
  event.preventDefault();
  enter(`/${encodeURIComponent(byId("match-code").value.trim())}/join`);
});
byId("appearance").addEventListener("change", drawPlatforms);
byId("finish-action").addEventListener("click", () => submit("finishAction"));
refresh();
setInterval(refresh, 800);

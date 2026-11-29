"use strict";

const byId = (id) => document.getElementById(id);
const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
const sessionKey = "stellive.online-setup";
let session = JSON.parse(sessionStorage.getItem(sessionKey) ?? "null");
let state;
let pending = false;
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
    : state.phase === "main" ? "양쪽 방송 설치 완료. 이 검수에서는 여기까지 진행합니다."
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
  for (const participant of state.participants) {
    const self = participant.id === state.selfId;
    const prefix = self ? "self" : "opponent";
    byId(prefix + "-summary").textContent =
      `${cards.get(participant.idol.cardId).name} · 손패 ${participant.handCount}장 · 방송 덱 ${participant.broadcastDeckCount}장`;
    const slots = [...participant.slots].sort((a, b) => self ? b.y - a.y || a.x - b.x : a.y - b.y || b.x - a.x);
    byId(prefix + "-slots").replaceChildren(...slots.map((slot) => {
      const installable = self && state.private.installationSlots.includes(slot.id);
      const item = document.createElement(installable ? "button" : "span");
      item.textContent = slot.broadcast ? cards.get(slot.broadcast.cardId).name
        : installable ? `설치 (${slot.x}, ${slot.y})` : "빈 슬롯";
      if (installable) item.addEventListener("click", () => install(slot.id));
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

async function install(slotId) {
  if (pending) return;
  pending = true;
  const cardInstanceId = byId("broadcast").value;
  if (!retryCommand || retryCommand.version !== state.version || retryCommand.slotId !== slotId ||
      retryCommand.cardInstanceId !== cardInstanceId) {
    retryCommand = { requestId: crypto.randomUUID(), version: state.version, type: "installBroadcast", cardInstanceId, slotId };
  }
  try {
    const result = await request(`/${session.id}/actions`, retryCommand, true);
    retryCommand = null;
    render(result.state);
  } catch (error) {
    if (error.status) retryCommand = null;
    byId("status").textContent = "설치 응답을 받지 못했습니다. 상태를 다시 확인한 뒤 시도하세요.";
  } finally {
    pending = false;
  }
}

async function refresh() {
  if (!session || pending) return;
  pending = true;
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
    pending = false;
  }
}

byId("create").addEventListener("click", () => enter(""));
byId("entry").addEventListener("submit", (event) => {
  event.preventDefault();
  enter(`/${encodeURIComponent(byId("match-code").value.trim())}/join`);
});
refresh();
setInterval(refresh, 800);

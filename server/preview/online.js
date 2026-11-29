"use strict";

const byId = (id) => document.getElementById(id);
const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
const sessionKey = "stellive.online-setup";
let session = JSON.parse(sessionStorage.getItem(sessionKey) ?? "null");
let state;
let pending = false;
let refreshing = false;
let retryCommand;
let displayedCollab;
let clockOffset = 0;
let offline = false;
const savedPrefix = sessionKey + ".seat.";

function saveSession(result) {
  const { matchId, selfId, participants } = result.state;
  session = { id: matchId, token: result.token, key: savedPrefix + selfId,
    name: cards.get(participants.find((player) => player.id === selfId).idol.cardId).name };
  localStorage.setItem(session.key, JSON.stringify(session));
  sessionStorage.setItem(sessionKey, JSON.stringify(session));
}

function drawResumeList() {
  const list = byId("resume-list");
  list.replaceChildren();
  list.hidden = Boolean(session);
  if (session) return;
  for (const key of Object.keys(localStorage).filter((key) => key.startsWith(savedPrefix))) {
    const saved = JSON.parse(localStorage.getItem(key));
    if (!saved) continue;
    const button = document.createElement("button");
    button.className = "quiet";
    button.textContent = `기존 매치로 재접속 · ${saved.name} · ${saved.id}`;
    button.addEventListener("click", () => {
      if (session || pending) return;
      session = saved;
      sessionStorage.setItem(sessionKey, JSON.stringify(session));
      drawResumeList();
      refresh();
    });
    list.append(button);
  }
}

function returnToLobby() {
  sessionStorage.removeItem(sessionKey);
  if (session?.key) localStorage.removeItem(session.key);
  session = null;
  state = null;
  retryCommand = null;
  displayedCollab = undefined;
  offline = false;
  for (const id of ["online-collab", "surrender-dialog", "match-result"]) byId(id).close();
  byId("entry").hidden = false;
  byId("match").hidden = true;
  byId("leave").hidden = true;
  byId("status").textContent = "";
  drawResumeList();
  drawConnection();
}

function drawConnection() {
  const notice = byId("connection-status");
  const missed = state?.disconnected.find(({ playerId }) => playerId !== state.selfId);
  notice.hidden = !offline && !missed;
  const seconds = missed && Math.max(0, Math.ceil((missed.deadline - Date.now() - clockOffset) / 1000));
  notice.textContent = offline ? "서버와 연결이 끊겼습니다. 연결을 다시 확인하고 있습니다."
    : missed ? `상대 재접속 대기 · ${seconds}초` : "";
}

function showResult() {
  byId("surrender-dialog").close();
  byId("online-collab").close();
  const won = state.winnerId === state.selfId;
  const draw = !state.winnerId;
  const modal = byId("match-result");
  modal.style.setProperty("--result-color", draw ? "#d3dbef" : won ? "#92ddff" : "#ffacbb");
  byId("result-title").textContent = draw ? "Draw" : won ? "Win!" : "Lose…";
  byId("result-reason").textContent = state.endReason === "surrender" ? (won ? "상대가 항복했습니다." : "항복했습니다.")
    : state.endReason === "disconnect" ? (draw ? "양쪽의 재접속 유예 시간이 동시에 끝났습니다."
      : won ? "상대의 재접속 유예 시간이 끝났습니다." : "재접속 유예 시간이 끝났습니다.")
    : "시청자 10만 명 달성";
  if (!modal.open) modal.showModal();
}

function reviewDeck(id) {
  const idol = cards.get(id);
  const group = (pool, count) => {
    const ids = pool.filter((card) => deckRules.compatible(card, idol)).map((card) => card.id);
    return [...ids, ...ids, ...ids].slice(0, count);
  };
  const example = id === "IDOL-STL04" ? "CHTR-PST002" : "CHTR-PST005";
  const main = [...catalog.characters, ...catalog.contents];
  const order = [example, "CNTS-STR008"];
  const preferred = [...order.map((cardId) => cards.get(cardId)),
    ...main.filter((card) => !order.includes(card.id))];
  return [id, ...group(catalog.broadcasts, 9), ...group(preferred, 40)];
}

async function request(path, body, authenticated = false) {
  const headers = {};
  if (body) headers["Content-Type"] = "application/json";
  if (authenticated) headers.Authorization = "Bearer " + session.token;
  const response = await fetch("/api/matches" + path, {
    method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(5000),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
  return result;
}

function render(next) {
  if (state && state.version > next.version) return;
  clockOffset = next.serverTime - Date.now();
  offline = false;
  if (state && state.version === next.version) {
    drawConnection();
    return;
  }
  const move = next.lastMove;
  const motion = state && move && move.version > state.version;
  const origin = motion ? characterAt(move.sourceSlotId)?.getBoundingClientRect() : null;
  state = next;
  byId("entry").hidden = true;
  byId("match").hidden = false;
  byId("leave").hidden = false;
  drawResumeList();
  drawConnection();
  byId("room-id").textContent = state.matchId;
  const mine = state.actorId === state.selfId;
  byId("status").textContent = state.phase === "waiting" ? "상대에게 방 코드를 전달하세요."
    : state.phase === "finished" ? (!state.winnerId ? "무승부입니다." : state.winnerId === state.selfId ? "승리했습니다." : "패배했습니다.")
    : state.disconnected.length ? "상대의 재접속을 기다리고 있습니다."
    : state.selectionPlayerId ? (state.selectionPlayerId === state.selfId ? "합방 후 콘텐츠를 선택하세요." : "상대의 합방 후 선택을 기다리고 있습니다.")
    : state.phase === "main" ? `${state.turn}턴 · ${mine ? "내 행동권" : "상대 행동권"}`
    : mine ? "설치할 방송 카드와 슬롯을 선택하세요." : "상대가 방송 카드를 설치하고 있습니다.";
  const previous = byId("broadcast").value;
  byId("broadcast").replaceChildren(...state.private.broadcasts.map((card) =>
    new Option(cards.get(card.cardId).name, card.instanceId)
  ));
  if (state.private.broadcasts.some((card) => card.instanceId === previous)) byId("broadcast").value = previous;
  byId("broadcast").disabled = !mine || state.phase !== "setup" || state.disconnected.length > 0;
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
  const destinations = new Set(state.private.movement.map((choice) => choice.sourceSlotId));
  const source = byId("movement");
  const previousSource = source.value;
  const sources = state.participants.flatMap((participant) => participant.slots).filter((slot) => destinations.has(slot.id));
  source.replaceChildren(new Option("캐릭터 선택", ""), ...sources.map((slot) =>
    new Option(`${cards.get(slot.character.cardId).name} (${slot.x}, ${slot.y})`, slot.id)));
  if (destinations.has(previousSource)) source.value = previousSource;
  byId("movement-control").hidden = destinations.size === 0;
  drawPlatforms();
  if (origin) animateMovement(origin, characterAt(move.slotId));

  byId("show-collab").hidden = !state.lastCollab;
  if (state.phase === "finished") {
    showResult();
    return;
  }
  if (state.lastCollab && displayedCollab !== state.lastCollab.version) {
    displayedCollab = state.lastCollab.version;
    drawCollab();
    byId("online-collab").showModal();
  }
  drawFollowup();
}

function characterAt(slotId) {
  return document.querySelector(`[data-character-slot="${CSS.escape(slotId)}"]`);
}

function animateMovement(origin, destination) {
  if (!destination || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const end = destination.getBoundingClientRect();
  destination.animate([
    { translate: `${origin.left - end.left}px ${origin.top - end.top}px`, opacity: .65 },
    { translate: "0 0", opacity: 1 },
  ], { duration: 400, easing: "ease-out" });
}

function drawCollab() {
  const result = state.lastCollab;
  const stage = byId("collab-stage");
  stage.replaceChildren();
  result.cards.forEach((card, index) => {
    if (index) {
      const impact = document.createElement("span");
      impact.className = "collab-impact";
      impact.setAttribute("aria-hidden", "true");
      impact.textContent = "✦";
      stage.append(impact);
    }
    const figure = document.createElement("figure");
    figure.className = `collab-card ${index ? "collab-host" : "collab-guest"}${result.counter ? " collab-counter" : ""}${result.defeated[index] ? " collab-defeated" : ""}`;
    const image = document.createElement("img");
    image.src = "/assets/" + (availableArt.has(card.cardId) ? card.cardId : "Card_Backside") + ".webp";
    image.alt = "";
    const caption = document.createElement("figcaption");
    caption.textContent = `${cards.get(card.cardId).name} · 텐션 ${result.tension[index]} · 체력 ${result.before[index]} → ${result.after[index]}${result.defeated[index] ? " · 휴식 존 이동" : ""}`;
    figure.append(image, caption);
    stage.append(figure);
  });
}

function drawFollowup() {
  const area = byId("collab-followup");
  area.replaceChildren();
  if (!state.selectionPlayerId) return;
  const notice = document.createElement("p");
  const own = state.selectionPlayerId === state.selfId;
  notice.textContent = state.disconnected.length ? "상대의 재접속을 기다리고 있습니다." : own ? "합방 후 콘텐츠를 사용하거나 선택을 마치세요." : "상대의 선택을 기다리고 있습니다.";
  area.append(notice);
  if (!own || state.disconnected.length) return;
  for (const card of state.private.collabChoices) {
    const button = document.createElement("button");
    button.className = "quiet";
    button.textContent = cards.get(card.cardId).name + " 사용";
    button.addEventListener("click", () => submit("useCollabContent", undefined, card.instanceId));
    area.append(button);
  }
  const skip = document.createElement("button");
  skip.className = "quiet";
  skip.textContent = "선택 마치기";
  skip.addEventListener("click", () => submit("skipCollabContent"));
  area.append(skip);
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
        guest.dataset.characterSlot = slot.id;
        const known = slot.character.faceDown
          ? state.private.faceDown.find((entry) => entry.slotId === slot.id)?.card
          : slot.character;
        guest.textContent = slot.character.faceDown
          ? (known ? "뒷면 · " + cards.get(known.cardId).name : "뒷면 캐릭터")
          : `${cards.get(known.cardId).name} · 체력 ${slot.character.hp} · 텐션 ${slot.character.tension}`;
        item.append(guest);
      }
      const button = (label, type, cardInstanceId, sourceSlotId) => {
        const control = document.createElement("button");
        control.type = "button";
        control.textContent = label;
        control.addEventListener("click", () => submit(type, slot.id, cardInstanceId?.(), sourceSlotId));
        item.append(control);
      };
      const source = byId("movement").value;
      for (const choice of state.private.movement) {
        if (choice.slotId !== slot.id || choice.sourceSlotId !== source) continue;
        button(choice.type === "move" ? "이동" : "합방", choice.type, undefined, source);
      }
      if (!self) return item;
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
  if (pending || session) return;
  pending = true;
  try {
    const result = await request(path, { deck: reviewDeck(byId("deck").value) });
    saveSession(result);
    render(result.state);
  } catch (error) {
    byId("status").textContent = "방에 접속할 수 없습니다. 방 코드와 참가 상태를 확인하세요.";
  } finally {
    pending = false;
  }
}

async function submit(type, slotId, cardInstanceId, sourceSlotId) {
  if (pending || !state) return;
  pending = true;
  byId("confirm-surrender").disabled = true;
  if (!retryCommand || retryCommand.version !== state.version || retryCommand.slotId !== slotId ||
      retryCommand.cardInstanceId !== cardInstanceId || retryCommand.type !== type || retryCommand.sourceSlotId !== sourceSlotId) {
    retryCommand = { requestId: crypto.randomUUID(), version: state.version, type, cardInstanceId, slotId, sourceSlotId };
  }
  try {
    const result = await request(`/${session.id}/actions`, retryCommand, true);
    retryCommand = null;
    render(result.state);
  } catch (error) {
    if (error.status) retryCommand = null;
    const notice = type === "surrender" ? "surrender-status" : "status";
    byId(notice).textContent = "요청을 확인하지 못했습니다. 상태를 확인한 뒤 다시 시도하세요.";
    if (error.status === 409) refresh();
  } finally {
    pending = false;
    byId("confirm-surrender").disabled = false;
  }
}

async function refresh() {
  if (!session || refreshing) return;
  refreshing = true;
  const current = session;
  try {
    const next = await request(`/${current.id}`, undefined, true);
    if (session !== current) return;
    if (!session.key) saveSession({ token: session.token, state: next });
    render(next);
  } catch (error) {
    if (session !== current) return;
    if (error.status === 401 || error.status === 404) {
      returnToLobby();
      byId("status").textContent = "기존 방 세션이 만료되었습니다.";
    } else {
      offline = true;
      drawConnection();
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
byId("movement").addEventListener("change", drawPlatforms);
byId("show-collab").addEventListener("click", () => {
  drawCollab();
  byId("online-collab").showModal();
});
byId("close-collab").addEventListener("click", () => byId("online-collab").close());
byId("finish-action").addEventListener("click", () => submit("finishAction"));
byId("leave").addEventListener("click", () => {
  if (pending) return;
  if (state.phase === "waiting" || state.phase === "finished") {
    returnToLobby();
    return;
  }
  byId("surrender-status").textContent = "";
  byId("surrender-dialog").showModal();
});
byId("cancel-surrender").addEventListener("click", () => byId("surrender-dialog").close());
byId("confirm-surrender").addEventListener("click", () => submit("surrender"));
byId("return-to-lobby").addEventListener("click", returnToLobby);
byId("match-result").addEventListener("cancel", (event) => event.preventDefault());
window.addEventListener("storage", drawResumeList);
window.addEventListener("online", refresh);
window.addEventListener("pageshow", refresh);
drawResumeList();
refresh();
setInterval(refresh, 800);
setInterval(drawConnection, 1000);

"use strict";

const byId = (id) => document.getElementById(id);
const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
const presets = deckRules.readPresets(cards);
const inspected = presets.map((ids) => ids && deckRules.inspect(ids, cards, window.playerDecks?.inventory));
let connecting = false;
let waiting;
let selected = inspected.findIndex((result) => result && !result.error);

if (window.playerDecks && selected < 0) selected = 0;
function draw() {
  const buttons = byId("presets").querySelectorAll("button");
  buttons.forEach((button) => button.setAttribute("aria-pressed", Number(button.dataset.preset) === selected));
  const result = inspected[selected];
  const [idol] = result?.groups.Idol ?? [];
  const ready = selected < 0 || (result && !result.error);
  const title = selected < 0 ? "검수용 대전" : idol?.name ?? `프리셋 ${selected + 1}`;
  const description = selected < 0 ? "검수용 덱으로 방송 설치부터 시작합니다." : result?.error ?? "저장한 프리셋이 없습니다.";
  byId("deck-summary").innerHTML = `<strong>${title}</strong><p>${ready && selected >= 0 ? "저장한 프리셋으로 시작합니다." : description}</p>`;
  const start = byId("start");
  start.setAttribute("aria-disabled", !ready);
  if (ready) start.href = selected < 0 ? "../battle/?intro=1" : `../battle/?preset=${selected + 1}&intro=1`;
  else start.removeAttribute("href");
  byId("review-idol-label").hidden = selected >= 0;
  for (const id of ["create-room", "join-room"]) byId(id).disabled = !ready || connecting;
  drawResumes();

}

byId("presets").innerHTML = inspected.map((entry, index) => {
  const [idol] = entry?.groups.Idol ?? [];
  const image = idol && availableArt.has(idol.id)
    ? `<img src="../assets/${idol.id}.webp" alt="">`
    : '<span class="preset-slot" aria-hidden="true">◇</span>';
  const status = !entry ? "저장된 덱 없음" : entry.error ? "미완성 덱" : "사용 가능";
  const counts = entry ? `방송 ${entry.groups.Broadcast.length} / 9 · 메인 ${entry.groups.Main.length} / 40` : "";
  return `<button class="preset-row" data-preset="${index}">${image}<span><strong>프리셋 ${index + 1}${idol ? " · " + idol.name : ""}</strong><small>${status}</small></span><span class="preset-count">${counts}</span></button>`;
}).join("") + (window.playerDecks ? "" : '<button class="preset-row" data-preset="-1"><span class="preset-slot" aria-hidden="true">✦</span><span><strong>검수용 대전</strong><small>검수용 덱</small></span></button>');
for(const p of window.playerDecks?.presets ?? []){
  byId("presets").querySelector('[data-preset="'+p.slot+'"] strong').textContent=p.name;
}
byId("presets").addEventListener("click", (event) => {
  const button = event.target.closest("[data-preset]");
  if (!button) return;
  selected = Number(button.dataset.preset);
  draw();
});
draw();

function status(message) { byId("online-status").textContent = message; }

function drawResumes() {
  const buttons = onlineMatch.sessions().map((session) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "quiet";
    button.disabled = connecting;
    button.textContent = `기존 매치로 재접속 · ${cards.get(session.idol)?.name ?? ""} · ${session.id}`;
    button.addEventListener("click", () => connect(async () => ({ session, state: await onlineMatch.state(session) }), session));
    return button;
  });
  byId("resume-matches").replaceChildren(...buttons);
}

function continueMatch(state, intro = true) {
  if (state.phase === "waiting") return false;
  location.replace("../battle/?online=1" + (intro ? "&intro=1" : ""));
  return true;
}

async function checkRoom() {
  if (!waiting) return;
  try {
    if (continueMatch(await onlineMatch.state(waiting))) return;
    status("");
  } catch (error) {
    if (error.status === 401 || error.status === 404) {
      onlineMatch.forget(waiting);
      waiting = null;
      byId("waiting-room").hidden = true;
      byId("online-entry").hidden = false;
      byId("resume-matches").hidden = false;
      status("방 세션이 만료되었습니다.");
      draw();
      return;
    }
    status("방 연결을 다시 확인하고 있습니다.");
  }
  setTimeout(checkRoom, 1000);
}

async function connect(operation, saved) {
  if (connecting || waiting) return;
  connecting = true;
  draw();
  status("서버에 연결하는 중입니다.");
  try {
    const { session, state } = await operation();
    onlineMatch.activate(session);
    if (continueMatch(state, !saved)) return;
    waiting = session;
    byId("online-entry").hidden = true;
    byId("resume-matches").hidden = true;
    byId("waiting-room").hidden = false;
    byId("waiting-code").textContent = session.id;
    status("");
    checkRoom();
  } catch (error) {
    if (saved && (error.status === 401 || error.status === 404)) onlineMatch.forget(saved);
    status(error.status === 401 ? "다시 로그인해 주세요."
      : error.status === 403 ? "보유 카드와 수량을 확인하세요."
      : error.status === 404 ? "해당 방을 찾을 수 없습니다."
      : error.status === 409 ? "이미 두 사람이 참가한 방입니다."
      : "접속하지 못했습니다. 덱과 방 코드를 확인한 뒤 다시 시도하세요.");
  } finally {
    connecting = false;
    draw();
  }
}

function enterRoom(code) {
  if (selected < 0 && window.playerDecks) return;
  if (selected >= 0 && inspected[selected]?.error !== "") return;
  const deck = selected < 0
    ? Object.values(deckRules.reviewDeck(byId("review-idol").value, cards, catalog)).flat().map(({ id }) => id)
    : presets[selected];
  connect(() => onlineMatch.enter(deck, code));
}

byId("create-room").addEventListener("click", () => enterRoom());
byId("online-entry").addEventListener("submit", (event) => {
  event.preventDefault();
  enterRoom(byId("room-code").value.trim());
});
byId("copy-code").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(waiting.id);
    status("방 코드를 복사했습니다.");
  } catch {
    status("화면에 표시된 방 코드를 선택해 복사하세요.");
  }
});
window.addEventListener("storage", drawResumes);
if (new URLSearchParams(location.search).has("expired")) status("기존 매치 세션이 만료되었습니다.");

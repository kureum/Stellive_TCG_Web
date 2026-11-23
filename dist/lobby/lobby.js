"use strict";

const byId = (id) => document.getElementById(id);
const cards = new Map(Object.values(catalog).filter(Array.isArray).flat().map((card) => [card.id, card]));
const presets = deckRules.readPresets(cards);
const inspected = presets.map((ids) => ids && deckRules.inspect(ids, cards));
let selected = inspected.findIndex((result) => result && !result.error);

function draw() {
  const buttons = byId("presets").querySelectorAll("button");
  buttons.forEach((button) => button.setAttribute("aria-pressed", Number(button.dataset.preset) === selected));
  const result = inspected[selected];
  const [idol] = result?.groups.Idol ?? [];
  const ready = selected < 0 || (result && !result.error);
  const title = selected < 0 ? "검수용 대전" : idol?.name ?? `프리셋 ${selected + 1}`;
  const description = selected < 0 ? "기존 전장 시안의 예시 카드로 시작합니다." : result?.error ?? "저장한 프리셋이 없습니다.";
  byId("deck-summary").innerHTML = `<strong>${title}</strong><p>${ready && selected >= 0 ? "저장한 프리셋으로 시작합니다." : description}</p>`;
  const start = byId("start");
  start.setAttribute("aria-disabled", !ready);
  if (ready) start.href = selected < 0 ? "../battle/" : `../battle/?preset=${selected + 1}`;
  else start.removeAttribute("href");
}

byId("presets").innerHTML = inspected.map((entry, index) => {
  const [idol] = entry?.groups.Idol ?? [];
  const image = idol && availableArt.has(idol.id)
    ? `<img src="../assets/${idol.id}.webp" alt="">`
    : '<span class="preset-slot" aria-hidden="true">◇</span>';
  const status = !entry ? "저장된 덱 없음" : entry.error ? "미완성 덱" : "사용 가능";
  const counts = entry ? `방송 ${entry.groups.Broadcast.length} / 9 · 메인 ${entry.groups.Main.length} / 40` : "";
  return `<button class="preset-row" data-preset="${index}">${image}<span><strong>프리셋 ${index + 1}${idol ? " · " + idol.name : ""}</strong><small>${status}</small></span><span class="preset-count">${counts}</span></button>`;
}).join("") + '<button class="preset-row" data-preset="-1"><span class="preset-slot" aria-hidden="true">✦</span><span><strong>검수용 대전</strong><small>예시 전장</small></span></button>';
byId("presets").addEventListener("click", (event) => {
  const button = event.target.closest("[data-preset]");
  if (!button) return;
  selected = Number(button.dataset.preset);
  draw();
});
draw();

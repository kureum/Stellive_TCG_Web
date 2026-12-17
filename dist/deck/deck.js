"use strict";

const byId = (id) => document.getElementById(id);
const allCards = [...catalog.idols, ...catalog.broadcasts, ...catalog.characters, ...catalog.contents];
const cards = new Map(allCards.map((card) => [card.id, card]));
const kindNames = { Idol: "아이돌", Broadcast: "방송", Character: "캐릭터", Content: "콘텐츠" };
const { limits, names: groupNames, key: storageKey, groupOf, compatible } = deckRules;
const sample = [
  "IDOL-STL04", "BRST-STL001", "BRST-STL004", "BRST-STL008", "BRST-STL001",
  "CHTR-STR001", "CHTR-STR001", "CHTR-STR003", "CHTR-STR004", "CHTR-PST001",
  "CNTS-STR002", "CNTS-STR003", "CNTS-STR005", "CNTS-STR006",
];
let saved = deckRules.readPresets(cards).map((list, index) => list ?? (!window.playerDecks && index === 0 ? sample : []));
const drafts = saved.map((list) => [...list]);
let preset = 0;
const account=window.playerDecks;
const ownedCards = new Map((account?.inventory ?? []).map(({card,quantity}) => [card,quantity]));
if (account) {
  document.getElementById("owned-filter").hidden = false;
  document.getElementById("owned").onchange = drawLibrary;
}
const titles=Array.from(byId("preset").options,(option,i)=>{
  option.textContent=account?.presets.find(p=>p.slot===i)?.name ?? option.textContent;
  return option.textContent;
});
const titleInput=document.createElement("input");
if(account){
 const starterButton=document.createElement("button");
 starterButton.type="button";
 starterButton.textContent="스타터 불러오기";
 starterButton.onclick=()=>{
   if (deck().length && !confirm("편집 중인 덱을 스타터 구성으로 바꿀까요? 저장 전에는 기존 프리셋이 유지됩니다.")) return;
   drafts[preset]=[...account.starterIds];
   selected=deck()[0];
   titleInput.value=titles[preset]=cards.get(selected).name+" 스타터";
   byId("feedback").textContent="저장하면 이 프리셋에 적용됩니다.";
   drawDraft();
 };
 byId("preset").parentElement.after(starterButton);
 titleInput.maxLength=32;
 titleInput.setAttribute("aria-label","계정 프리셋 이름");
 titleInput.value=titles[0];
 titleInput.oninput=()=>titles[preset]=titleInput.value;
 byId("preset").parentElement.after(titleInput);
}
let selected = drafts[0][0] || account?.starterIds?.[0] || "IDOL-STL04";
let kindFilter = "";

const deck = () => drafts[preset];
const countGroup = (group) => deck().filter((id) => groupOf(cards.get(id)) === group).length;
const countCard = (id) => deck().filter((entry) => entry === id).length;
const idol = () => cards.get(deck().find((id) => cards.get(id).kind === "Idol"));

function addError(card) {
  if (account && countCard(card.id) >= (ownedCards.get(card.id) || 0))
    return ownedCards.get(card.id) ? "보유한 카드를 모두 넣었습니다." : "보유하지 않은 카드입니다.";
  const group = groupOf(card);
  if (group === "Idol") return idol() ? "아이돌 카드는 1장만 넣을 수 있습니다." : "";
  if (!idol()) return "먼저 아이돌 카드를 추가하세요.";
  if (!compatible(card, idol())) return "현재 아이돌과 속성이 맞지 않습니다.";
  if (countCard(card.id) >= 3) return "같은 카드는 최대 3장까지 넣을 수 있습니다.";
  if (countGroup(group) >= limits[group]) return groupNames[group] + "이 가득 찼습니다.";
  return "";
}

function validation() {
  return deckRules.inspect(deck(), cards, account?.inventory).error || "대전에 사용할 수 있는 덱입니다.";
}

function art(card) {
  const image = availableArt.has(card.id)
    ? `<img src="../assets/${card.id}.webp" alt="">`
    : "<span>이미지 준비 중</span>";
  return `<div class="card-art">${image}</div>`;
}

function drawLibrary() {
  const query = byId("search").value.trim().toLocaleLowerCase("ko-KR");
  const charm = byId("charm").value;
  const visible = allCards.filter((card) => {
    if (byId("owned").checked && !ownedCards.get(card.id)) return false;
    const terms = query.startsWith("#") ? card.hashtags ?? [] : [card.name];
    return (!kindFilter || card.kind === kindFilter) && (!charm || card.charm?.includes(charm)) &&
      (!query || terms.some((term) => term.toLocaleLowerCase("ko-KR").includes(query)));
  });
  byId("results").textContent = visible.length + "종";
  byId("card-grid").innerHTML = visible.map((card) =>
    `<button class="catalog-card" data-select="${card.id}" aria-pressed="${card.id === selected}">${art(card)}<span class="catalog-name">${card.name}</span></button>`
  ).join("") || '<p class="empty-result">검색 조건에 맞는 카드가 없습니다.</p>';
}

function drawSelection() {
  const card = cards.get(selected);
  const effects = [...(card.effects ?? []), ...(card.active ?? []), ...(card.passive ?? [])];
  const stats = [
    ["코스트", card.appearCost ?? card.cost ?? card.activeCost],
    ["체력", card.hpMax], ["합방 텐션", card.tension],
    ["방송 한도", card.maxBroadcastSlots], ["시청자 보정", card.viewersModifier],
  ].filter(([, value]) => Number.isFinite(value));
  byId("inspection").innerHTML = `${art(card)}<h3>${card.name}</h3>${account ? `<p>보유 ${ownedCards.get(card.id) || 0}장</p>` : ""}<p class="meta">${[kindNames[card.kind], card.rarity, ...(card.charm ?? [])].join(" · ")}</p>${stats.length ? `<p>${stats.map(([name, value]) => name + " " + value.toLocaleString("ko-KR")).join(" · ")}</p>` : ""}${effects.map((effect) => `<p>${formatEffectText(effect)}</p>`).join("")}`;
  const error = addError(card);
  byId("add").disabled = Boolean(error);
  byId("add-reason").textContent = error;
  byId("add-reason").hidden = !error;
  document.querySelectorAll("[data-select]").forEach((button) =>
    button.setAttribute("aria-pressed", button.dataset.select === selected)
  );
}

function drawDeck() {
  byId("total").textContent = deck().length + "장";
  byId("groups").innerHTML = Object.entries(limits).map(([group, limit]) => {
    const ids = [...new Set(deck())].filter((id) => groupOf(cards.get(id)) === group);
    const rows = ids.map((id) =>
      `<li><button data-select="${id}" aria-pressed="${id === selected}">${cards.get(id).name}</button><span>×${countCard(id)}</span><button data-remove="${id}" aria-label="${cards.get(id).name} 한 장 제거">−</button></li>`
    ).join("");
    return `<div class="deck-group"><h3>${groupNames[group]} <span>${countGroup(group)} / ${limit}</span></h3>${rows ? `<ul>${rows}</ul>` : "<small>추가된 카드 없음</small>"}</div>`;
  }).join("");
  byId("validation").textContent = validation();
  if (account) byId("save").disabled = !!deckRules.ownershipError(deck(), account.inventory);
}

function drawDraft() {
  drawDeck();
  drawSelection();
}

byId("kinds").innerHTML = [["", "전체"], ...Object.entries(kindNames)].map(([key, label]) =>
  `<button data-kind="${key}" aria-pressed="${!key}">${label}</button>`
).join("");
for (const charm of [...new Set(allCards.flatMap((card) => card.charm ?? []))].sort()) {
  const option = document.createElement("option");
  option.value = charm;
  option.textContent = charm;
  byId("charm").append(option);
}
byId("search").addEventListener("input", drawLibrary);
byId("charm").addEventListener("change", drawLibrary);
byId("preset").addEventListener("change", (event) => {
  preset = Number(event.target.value);
  titleInput.value=titles[preset];
  byId("feedback").textContent = "";
  drawDraft();
});
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-kind], [data-select], [data-remove]");
  if (!button) return;
  const { kind, select, remove } = button.dataset;
  if (kind !== undefined) {
    kindFilter = kind;
    document.querySelectorAll("[data-kind]").forEach((tab) =>
      tab.setAttribute("aria-pressed", tab.dataset.kind === kind)
    );
    drawLibrary();
  } else if (select) {
    selected = select;
    drawSelection();
  } else if (remove && deck().includes(remove)) {
    deck().splice(deck().indexOf(remove), 1);
    byId("feedback").textContent = cards.get(remove).name + " 한 장을 제거했습니다.";
    drawDraft();
  }
});
byId("add").addEventListener("click", () => {
  if (addError(cards.get(selected))) return;
  deck().push(selected);
  byId("feedback").textContent = cards.get(selected).name + " 한 장을 추가했습니다.";
  drawDraft();
});
byId("save").addEventListener("click", async () => {
  if(account){
    const slot=preset,name=titles[slot].trim();
    byId("save").disabled=true;
    try{
      const r=await fetch("/api/player/preset",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({owner:account.id,slot,name,ids:deck()})});
      if(!r.ok) throw Error();
      byId("preset").options[slot].textContent=name;
      byId("feedback").textContent=name+" · 계정에 저장했습니다.";
    }catch{byId("feedback").textContent="저장 실패 · 보유 수량, 이름과 로그인 상태를 확인하세요."}
    finally{byId("save").disabled=false}
    return;
  }
  try {
    const next = saved.map((list, index) => index === preset ? [...deck()] : list);
    localStorage.setItem(storageKey, JSON.stringify(next));
    saved = next;
    byId("feedback").textContent = `프리셋 ${preset + 1}을 이 브라우저에 저장했습니다.`;
  } catch {
    byId("feedback").textContent = "브라우저에 저장할 수 없습니다.";
  }
});
drawLibrary();
drawDraft();

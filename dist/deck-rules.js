"use strict";

const deckRules = (() => {
  const limits = { Idol: 1, Broadcast: 9, Main: 40 };
  const names = { Idol: "아이돌", Broadcast: "방송 덱", Main: "메인 덱" };
  const key = "stellive.deck-presets.v1";
  const groupOf = (card) => card.kind === "Character" || card.kind === "Content" ? "Main" : card.kind;
  const compatible = (card, idol) => !!idol?.charm?.length &&
    (card.charm ?? []).some((charm) => charm === "Free" || idol.charm.includes(charm));
  function readPresets(cards) {
    if(globalThis.playerDecks) return Array.from({length:5},(_,slot)=>
      globalThis.playerDecks.presets.find(p=>p.slot===slot)?.ids.filter(id=>cards.has(id)) ?? null);
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return Array.from({ length: 5 }, (_, index) =>
        Array.isArray(saved?.[index]) ? saved[index].filter((id) => cards.has(id)) : null
      );
    } catch {
      return Array(5).fill(null);
    }
  }
  function ownershipError(ids, inventory) {
    const remaining = new Map(inventory.map(({card, quantity}) => [card, quantity]));
    for (const id of ids) {
      const count = remaining.get(id) || 0;
      if (count < 1) return "보유하지 않거나 보유 수량을 초과한 카드가 있습니다.";
      remaining.set(id, count - 1);
    }
    return "";
  }
  function inspect(ids, cards, inventory) {
    const groups = { Idol: [], Broadcast: [], Main: [] };
    const counts = new Map();
    for (const id of ids) {
      const card = cards.get(id);
      if (!card || !groups[groupOf(card)]) return { groups, error: "알 수 없는 카드가 있습니다." };
      groups[groupOf(card)].push(card);
      counts.set(card, (counts.get(card) ?? 0) + 1);
    }
    for (const [group, limit] of Object.entries(limits)) {
      if (groups[group].length !== limit) {
        return { groups, error: `${names[group]} ${groups[group].length}/${limit}장 · 미완성 덱` };
      }
    }
    const [idol] = groups.Idol;
    for (const [card, count] of counts) {
      if (count > 3 || (card.kind !== "Idol" && !compatible(card, idol))) {
        return { groups, error: `${card.name}의 수량 또는 속성을 확인하세요.` };
      }
    }
    return { groups, error: inventory ? ownershipError(ids, inventory) : "" };
  }
  function reviewDeck(id, cards, catalog) {
    const idol = cards.get(id);
    const group = (candidates, limit) => {
      const eligible = candidates.filter((card) => deckRules.compatible(card, idol));
      return [...eligible, ...eligible, ...eligible].slice(0, limit);
    };
    return { Idol: [idol], Broadcast: group(catalog.broadcasts, 9),
      Main: group([...catalog.characters, ...catalog.contents], 40) };
  }
  return { ownershipError, reviewDeck, limits, names, key, groupOf, compatible, readPresets, inspect };
})();

if (typeof module !== "undefined" && module.exports) module.exports = deckRules;

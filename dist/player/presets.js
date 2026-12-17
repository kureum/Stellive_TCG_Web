"use strict";
// Keep account decks in memory only. Static builds continue using local presets.
(async (entry) => {
  const params = new URLSearchParams(location.search);
  const accountPage = !entry.endsWith("battle.js") || (params.get("tutorial") !== "1" && params.get("online") !== "1");
  if (accountPage && location.protocol !== "file:") {
    if (typeof BroadcastChannel === "function") {
      const channel = new BroadcastChannel("player-session");
      channel.onmessage = () => location.reload();
    }
    try {
      const r = await fetch("/api/player/presets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        signal: AbortSignal.timeout(4000),
      });
      if (r.status === 401) return location.replace("../player/");
      if (r.ok && r.headers.get("content-type")?.includes("application/json")) {
        const data = await r.json();
        if (!data.starter) return location.replace("../player/");
        window.playerDecks = data;
        if (entry.endsWith("battle.js")) {
          const deck = data.presets.find(p => p.slot === Number(params.get("preset")) - 1);
          const map = new Map(Object.values(catalog).filter(Array.isArray).flat().map(c => [c.id,c]));
          if (!deck || deckRules.inspect(deck.ids, map, data.inventory).error)
            return location.replace("../lobby/");
        }
      } else if (r.status !== 404) throw Error();
    } catch {
      document.querySelector("main").textContent = "보유 카드를 확인하지 못했습니다. 새로고침해 주세요.";
      return;
    }
  }
  const script = document.createElement("script");
  script.src = entry;
  document.head.append(script);
})(document.currentScript.dataset.entry);
window.addEventListener("pageshow", (event) => {
  if (event.persisted && window.playerDecks) location.reload();
});

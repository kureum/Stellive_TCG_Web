"use strict";
// Keep account decks in memory only. Static builds continue using local presets.
(async (entry) => {
  const params = new URLSearchParams(location.search);
  const accountPage = !entry.endsWith("battle.js") || params.has("preset");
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
      if (r.ok && r.headers.get("content-type")?.includes("application/json")) {
        const { id, presets, inventory } = await r.json();
        window.playerDecks = { id, presets, inventory };
      }
    } catch {}
  }
  const script = document.createElement("script");
  script.src = entry;
  document.head.append(script);
})(document.currentScript.dataset.entry);
window.addEventListener("pageshow", (event) => {
  if (event.persisted && window.playerDecks) location.reload();
});

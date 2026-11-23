"use strict";

const effectTimingLabels = new Map([
  ["Passive", "상시"],
  ["Always", "상시"],
  ["Active", "액티브"],
  ["IdolActive", "액티브"],
  ["CharacterActive", "액티브"],
  ["Content", "콘텐츠"],
  ["OnAppear", "출연"],
  ["Rest", "휴식"],
  ["OnRest", "휴식"],
  ["PreCollab", "합방 전"],
  ["PostCollab", "합방 후"],
  ["Collab", "합방"],
]);

function formatEffectText({ timing, description }) {
  const label = timing?.trim();
  const text = description ?? "";
  const display = label ? `[${effectTimingLabels.get(label) ?? label}] ${text}` : text;
  return display.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

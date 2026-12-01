"use strict";

const battleTutorial = (() => {
  const ids = {
    guest: "CHTR-STR007", rival: "CHTR-PST007", broadcast: "BRST-STL001",
    instant: "CNTS-STR012", lasting: "CNTS-STR015", collab: "CNTS-STR008",
  };
  const ownSlot = (x) => `[data-side="player"][data-x="${x}"][data-y="2"]`;
  const action = (name, x) => `[data-action="${name}"]${ownSlot(x)}`;
  const source = (x) => `[data-slot-side="player"][data-x="${x}"][data-y="2"]`;
  const hand = (id) => `#hand [data-card="${id}"]`;
  const enemyCollab = '[data-action="collab"][data-side="enemy"][data-x="2"][data-y="2"]';
  const next = "#tutorial-next";
  const useCard = (id) => `#detail[data-tutorial-card="${id}"] [data-use-detail]`;
  const used = (match, id) => match.players.player.rest.some((card) => card.id === id);
  const center = (match) => match.slot("player", 2, 2);
  const open = (id) => document.getElementById(id).open;
  const steps = [
    { title: "덱을 이루는 네 가지 카드", text: "아이돌은 팀의 규칙과 시청자 수입을 정합니다. 방송 카드는 출연 자리를 만들고, 캐릭터는 그 자리에서 이동하고 합방합니다. 콘텐츠는 비용을 내고 쓰는 효과 카드입니다.", allow: next, examples: [["IDOL-STL10", "아이돌"], [ids.broadcast, "방송"], [ids.guest, "캐릭터"], [ids.instant, "콘텐츠"]] },
    { title: "중앙에 첫 방송 설치", text: "첫 방송은 내 앞줄 중앙에 설치합니다. 중앙의 방송 설치를 누르고 저스트 채팅을 설치하세요.", allow: [action("setup", 2), '[data-install-card]', '[data-broadcast-preview]'], done: (m) => m.installed("player") === 1 },
    { title: "옆 슬롯에 방송 확장", text: "다음 방송은 설치한 방송에 상하좌우로 인접해야 합니다. 왼쪽 앞줄에 저스트 채팅을 설치하세요. 이 연습에서는 양쪽이 방송을 두 장씩 설치합니다.", allow: [action("setup", 1), '[data-install-card]', '[data-broadcast-preview]'], done: (m) => m.phase === "main" },
    { title: "손패에서 뒷면 출연", text: "아오쿠모 사카밤바스피스 린을 선택하고 카드 상세의 뒷면 출연을 누르세요. 왼쪽에 출연합니다. 뒷면 출연은 턴마다 한 번, 출연 코스트가 10,000 미만인 캐릭터에만 할 수 있으며 시청자를 쓰지 않습니다.", allow: [hand(ids.guest), '[data-appearance-mode="back"]', action("face-down", 1)], done: (m) => Boolean(m.slot("enemy", 2, 2).guest) },
    { title: "행동권과 패스", text: "내 출연이 끝나자 행동권이 상대에게 넘어갔고, 상대도 캐릭터를 뒷면으로 출연시켰습니다. 출연·이동·합방·액티브 또는 콘텐츠 사용이 끝나면 행동권이 넘어갑니다. 양쪽이 연속으로 패스하면 다음 턴이 시작됩니다. 패스를 눌러 보세요.", allow: "#end", done: (m) => m.turn >= 2 },
    { title: "시청자 증가와 플립 출연", text: "2턴 준비 단계에 양쪽이 한 장씩 뽑고 시청자를 얻었습니다. 내 뒷면 카드를 고르고 플립 출연을 누르세요. 린이 앞면이 되면서 출연 코스트인 시청자 5,000명을 씁니다.", allow: [source(1), action("flip", 1)], done: (m) => m.slot("player", 1, 2).guest?.faceDown === false && m.slot("enemy", 2, 2).guest?.faceDown === false },
    { title: "패시브와 액티브", text: "패시브는 조건이 맞으면 자동으로 적용됩니다. 액티브는 카드 상세에서 효과 사용을 눌러 발동합니다. 카드 문구에서 타이밍과 비용을 확인할 수 있습니다. 방금 출연한 캐릭터는 일반적으로 그 턴에 이동하거나 합방할 수 없습니다.", allow: next, examples: [["CHTR-PST001", "패시브 · 표독한 뿡댕이"], [ids.guest, "액티브 · 아오쿠모 사카밤바스피스 린"]] },
    { title: "다음 턴으로", text: "패스해서 준비 단계를 진행하고 린이 이동할 수 있게 하세요.", allow: "#end", done: (m) => m.turn >= 3 },
    { title: "인접한 방송으로 이동", text: "왼쪽의 린을 고르고 파란색으로 표시된 중앙 방송을 누르세요. 이동도 행동권을 소모합니다.", allow: [source(1), action("move", 2)], done: (m) => Boolean(center(m).guest) },
    { title: "캐릭터 액티브 사용", text: "중앙의 린을 고르고 효과 사용을 누르세요. 시청자 5,000명을 써서 인접한 상대 캐릭터의 합방 텐션을 이번 턴 1 낮춥니다.", allow: [source(2), useCard(ids.guest)], done: (m) => center(m).guest?.activeUsedTurn === m.turn },
    { title: "콘텐츠의 세 가지 종류", text: "즉시형은 사용 후 휴식 존으로 갑니다. 지속형은 방송에 설치되어 효과를 유지합니다. 합방형은 카드에 적힌 합방 전이나 후에 사용할 기회가 열립니다.", allow: next, examples: [[ids.instant, "즉시형 · 뇨오오오"], [ids.lasting, "지속형 · 빠빠 빠빠빠빠 빠빠빠빠"], [ids.collab, "합방형 · 누룽지"]] },
    { title: "즉시형 콘텐츠 사용", text: "손패의 뇨오오오를 열고 카드 사용을 누르세요. 두 장을 뽑고, 연습을 위해 강조된 손패 두 장을 순서대로 휴식 존에 보냅니다.", allow: [hand(ids.instant), useCard(ids.instant), '[data-confirm-content]', '[data-content-choice="2"]'], done: (m) => used(m, ids.instant) && !m.contentChoice },
    { title: "합방 준비", text: "같은 캐릭터로 이동한 턴에는 다시 일반 합방을 시작할 수 없습니다. 패스로 다음 턴을 준비하세요.", allow: "#end", done: (m) => m.turn >= 4 },
    { title: "지속형 콘텐츠 설치", text: "빠빠 빠빠빠빠 빠빠빠빠를 골라 카드 사용을 누른 뒤 린이 있는 내 중앙 방송에 설치하세요. 같은 슬롯의 #린 캐릭터의 체력과 텐션이 오릅니다.", allow: [hand(ids.lasting), useCard(ids.lasting), action("content", 2)], done: (m) => center(m).content?.card.id === ids.lasting },
    { title: "상대와 합방", text: "중앙의 린을 선택하고 붉게 강조된 상대 중앙 방송을 선택하세요. 텐션만큼 상대 체력을 깎고, 상대가 생존하면 반격이 들어옵니다.", allow: [source(2), enemyCollab], done: (m) => Boolean(m.afterCollab) },
    { title: "합방형 콘텐츠 사용", text: "합방 창에서 누룽지를 사용하세요. 이번 합방에 참여한 내 린의 체력을 3 회복합니다.", allow: '[data-post-collab]', done: (m) => used(m, ids.collab) },
    { title: "합방 결과 확인", text: "결과창에서 양쪽 체력 변화를 보고 합방을 종료하세요. 사용한 콘텐츠는 휴식 존으로 갑니다.", allow: "#close-collab", done: (m) => !m.afterCollab },
    { title: "다음 합방 준비", text: "패스해서 다음 턴으로 넘어가세요. 이번에는 체력이 얼마 남지 않은 상대를 퇴장시킬 수 있습니다.", allow: "#end", done: (m) => m.turn >= 5 },
    { title: "캐릭터 퇴장시키기", text: "중앙의 린을 선택해 상대 중앙 방송에서 다시 합방하세요.", allow: [source(2), enemyCollab], done: (m) => Boolean(m.afterCollab) },
    { title: "휴식 존으로 이동", text: "상대 캐릭터의 체력이 0이 되어 휴식 존으로 갔습니다. 합방을 종료하세요.", allow: "#close-collab", done: (m) => !m.afterCollab },
    { title: "휴식 존 열기", text: "상대 휴식 존을 열어 퇴장한 카드와 사용을 마친 카드가 놓이는 곳을 확인하세요.", allow: ['[data-side="enemy"][data-zone="rest"]', "#close-zone"], done: () => open("zone") },
    { title: "대전 기록 확인", text: "휴식 존 창을 닫고 오른쪽 대전 기록 탭을 여세요. 방송 설치, 출연, 효과, 합방과 턴 진행을 최신순으로 확인할 수 있습니다.", allow: ["#close-zone", "#log-tab"], done: () => document.getElementById("log-tab").getAttribute("aria-pressed") === "true" && !open("zone") },
    { title: "시청자 100,000명 달성", text: "승리하려면 시청자 100,000명을 달성하세요. 방송 이어가기를 누르면 양쪽이 패스를 반복하고, 매 턴 준비 단계의 수입으로 목표에 도달합니다.", allow: next, final: true },
  ];
  let index = 0;
  let progressing = false;
  let waitingForRival = false;
  const guide = () => document.getElementById("tutorial-guide");
  const selectors = () => Array.isArray(steps[index].allow) ? steps[index].allow.join(",") : steps[index].allow;

  function matchFor(cards, BroadcastMatch) {
    const makeDeck = (idol, opening) => ({
      Idol: [{ ...cards.get(idol), maxBroadcastSlots: 2 }],
      Broadcast: Array.from({ length: 2 }, () => cards.get(ids.broadcast)),
      Main: [...opening, ...Array.from({ length: 35 }, () => "CHTR-PST005")].map((id) => cards.get(id)),
    });
    // Returning a value just below 1 preserves deck order during Fisher–Yates.
    const fixedOrder = () => 1 - Number.EPSILON;
    const match = new BroadcastMatch(
      makeDeck("IDOL-STL10", [ids.guest, ids.instant, ids.lasting, ids.collab, "CHTR-PST005"]),
      makeDeck("IDOL-STL04", [ids.rival, "CHTR-PST005", "CHTR-PST005", "CHTR-PST005", "CHTR-PST005"]), fixedOrder);
    match.first = match.actor = "player";
    return match;
  }

  function opponent(match) {
    if (match.phase === "setup") return match.install("enemy", match.slot("enemy", match.installed("enemy") ? 1 : 2, 2), 0);
    const slot = match.slot("enemy", 2, 2);
    if (match.turn === 1 && !slot.guest) return match.appear("enemy", 0, slot, true) && match.completeAction();
    if (match.turn === 2 && slot.guest?.faceDown) return match.flip("enemy", slot) && match.completeAction();
    return match.finishAction("enemy");
  }

  function highlight() {
    document.querySelectorAll("[data-tutorial-target]").forEach((node) => delete node.dataset.tutorialTarget);
    if (progressing || waitingForRival) return;
    document.querySelectorAll(selectors()).forEach((node) => {
      if (!node.disabled && !node.closest("[hidden]")) node.dataset.tutorialTarget = "";
    });
  }

  function sync(match) {
    waitingForRival = match.phase !== "finished" && match.actor === "enemy" && !match.afterCollab;
    document.getElementById("tutorial-next").disabled = waitingForRival || progressing;
    const previous = index;
    while (steps[index].done?.(match)) index++;
    if (index !== previous || guide().hidden) {
      const step = steps[index];
      guide().hidden = false;
      guide().querySelector("small").textContent = `튜토리얼 · ${index + 1} / ${steps.length}`;
      guide().querySelector("h2").textContent = step.title;
      guide().querySelector("p").textContent = step.text;
      const examples = guide().querySelector("ul");
      examples.hidden = !step.examples;
      examples.innerHTML = step.examples?.map(([id, label]) =>
        `<li><img src="../assets/${id}.webp" alt=""><span>${label}</span></li>`).join("") ?? "";
      const button = document.getElementById("tutorial-next");
      button.hidden = step.allow !== next;
      button.textContent = step.final ? "방송 이어가기" : "계속";
    }
    highlight();
  }

  function reset() {
    index = 0;
    progressing = false;
    waitingForRival = false;
    guide().hidden = true;
    document.getElementById("tutorial-next").disabled = false;
  }

  function start(getMatch, render, stopOpponent) {
    document.body.classList.add("tutorial-battle");
    document.getElementById("reset").textContent = "튜토리얼 다시 시작";
    document.title = "Dreamers’ Stage · 튜토리얼";
    const controls = '[data-action], [data-install-card], [data-use-detail], [data-appearance-mode], [data-confirm-content], [data-content-choice], [data-effect-slot], [data-post-collab], #end, #close-collab, #log-tab, [data-zone], #hand [data-card], [data-slot-side]';
    document.addEventListener("click", (event) => {
      const node = event.target.closest(controls);
      if (node && (progressing || waitingForRival || !node.matches(selectors()))) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
    document.getElementById("collab-window").addEventListener("cancel", (event) => {
      if (!selectors().includes("#close-collab")) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
    document.getElementById("tutorial-next").addEventListener("click", () => {
      if (!steps[index].final) {
        index++;
        guide().hidden = true;
        render();
        return;
      }
      if (progressing) return;
      progressing = true;
      const match = getMatch();
      const button = document.getElementById("tutorial-next");
      button.disabled = true;
      const advance = () => {
        if (getMatch() !== match || match.phase !== "main") return;
        match.finishAction(match.actor);
        render();
        if (match.phase === "main") setTimeout(advance, 390);
      };
      stopOpponent();
      advance();
    });
  }

  return { matchFor, opponent, sync, reset, highlight, start };
})();

if (typeof module !== "undefined" && module.exports) module.exports = battleTutorial;

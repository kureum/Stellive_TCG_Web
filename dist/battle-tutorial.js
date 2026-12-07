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
    { title: "덱을 이루는 네 가지 카드", text: "덱에는 네 종류의 카드가 있어요! 아이돌은 팀의 규칙과 시청자 수입을 정하고, 방송은 출연 자리를 열어요. 캐릭터는 방송 사이를 이동하며 합방하고, 콘텐츠는 다양한 효과를 발휘해요.", allow: next, examples: [["IDOL-STL10", "아이돌"], [ids.broadcast, "방송"], [ids.guest, "캐릭터"], [ids.instant, "콘텐츠"]] },
    {
      title: "아이돌 카드 읽기",
      text: "아이돌 카드는 대전에서 많은 요소를 결정해요! 린과 함께 어떤 요소들이 있는지 알아볼까요?",
      allow: next,
      anatomy: ["IDOL-STL10", "아오쿠모 린", [
        ["방송 슬롯 수", [28, 7], "아이돌마다 내 방송 플랫폼에 설치할 수 있는 방송 카드의 최대 수가 정해져 있어요.", "아오쿠모 린은 최대 5칸을 설치할 수 있어요. 이번 실습에서는 2칸을 사용해요."],
        ["기초 시청자", [28, 15], "준비 단계의 기본 수입입니다. 내가 컨트롤하는 출연 캐릭터의 추가 수입을 계산할 때도 이 수치를 기준으로 삼아요.", "아오쿠모 린의 기초 시청자는 5,000명이에요."],
        ["매력 속성", [91, 6], "아이돌의 매력 속성은 덱에 편성할 수 있는 카드의 속성을 판단하는 기준이에요.", "아오쿠모 린의 매력 속성은 Pure예요."],
        ["해시태그", [18, 27], "카드에 붙은 #표시예요. 효과가 특정 태그를 지정하면 그 태그가 있는 카드가 조건을 만족해요.", "아오쿠모 린에는 #린, #클리셰, #접대가 붙어 있어요."],
        ["패시브", [27, 88], "조건이 맞을 때 자동으로 적용되는 효과예요.", "아오쿠모 린은 자기 방송에서 합방하는 #린 캐릭터의 현재 체력을 합방 텐션에 더해요."],
        ["액티브", [27, 74], "내 행동권에 효과 사용을 눌러 발동해요. 비용과 횟수 제한은 카드마다 달라요.", "아오쿠모 린은 턴당 한 번, 시청자 10,000명을 써서 아군 캐릭터의 체력을 완전히 회복해요."],
      ]],
    },
    {
      title: "방송 카드 읽기",
      text: "캐릭터가 출연하려면 방송이 필요해요! 생존게임 카드를 보면서 방송마다 어떤 차이가 있는지 살펴봐요.",
      allow: next,
      anatomy: ["BRST-STL004", "생존게임", [
        ["카드명", [75, 77], "어떤 방송을 설치하는지 나타내요. 같은 이름의 카드도 덱 제한 안에서 여러 장 넣을 수 있어요.", "이 카드의 이름은 생존게임이에요."],
        ["시청자 보정", [35, 90], "해당 방송에서 출연 중인 캐릭터의 준비 단계 수입에 적용돼요.", "생존게임의 시청자 보정은 +2,000명이에요."],
        ["상시 효과", [29, 85], "방송에 명시된 조건이 충족되는 동안 자동으로 적용돼요.", "생존게임에 출연 중인 캐릭터는 체력이 1 줄어요."],
        ["해시태그", null, "다른 카드가 특정 방송을 찾거나 대상으로 삼을 때 확인하는 표시예요.", "생존게임에는 해시태그가 지정되어 있지 않습니다."],
      ]],
    },
    {
      title: "캐릭터 카드 읽기",
      text: "곧 손패에서 직접 출연시킬 아오쿠모 사카밤바스피스 린이에요! 이 카드로 코스트, 텐션, 체력을 읽어 볼까요?",
      allow: next,
      anatomy: [ids.guest, "아오쿠모 사카밤바스피스 린", [
        ["출연 코스트", [8, 53], "앞면 출연이나 플립 출연에 지불하는 시청자 수예요.", "아오쿠모 사카밤바스피스 린의 출연 코스트는 5,000명이에요."],
        ["합방 텐션", [11, 6], "합방에서 상대 캐릭터에게 주는 피해의 기준이에요.", "이 캐릭터의 기본 합방 텐션은 3이에요."],
        ["체력", [11, 15], "캐릭터가 피해를 버틸 수 있는 수치예요. 체력이 0이 되면 일반적으로 퇴장해요.", "이 캐릭터의 기본 최대 체력은 6이에요."],
        ["효과와 발동 비용", [44, 81], "효과는 출연·상시·액티브·휴식 등 카드에 적힌 시점에 적용돼요. 액티브는 발동 비용도 확인해요.", "이 캐릭터의 액티브는 시청자 5,000명을 써서 인접한 상대 캐릭터의 합방 텐션을 낮춰요."],
        ["매력 속성", [91, 6], "아이돌과 호환되는 매력 속성의 카드를 덱에 넣을 수 있어요.", "이 카드의 매력 속성은 Pure예요."],
        ["해시태그", [19, 27], "캐릭터의 #표시는 효과의 대상이나 조건을 판단할 때 쓰여요.", "이 캐릭터의 #린 태그는 #린을 지정하는 효과의 조건에 해당해요."],
      ]],
    },
    {
      title: "콘텐츠 카드 읽기",
      text: "콘텐츠는 언제 쓰고 어디에 놓는지가 종류마다 달라요. 뇨오오오를 보면서 카드 한 장을 어떻게 읽는지 알아봐요!",
      allow: next,
      anatomy: [ids.instant, "뇨오오오", [
        ["종류와 타이밍", [26, 80], "즉시형과 지속형은 내 행동권에 써요. 합방형은 카드에 명시된 합방 전후에 써요.", "뇨오오오는 즉시형 콘텐츠예요."],
        ["사용 코스트", [8, 57], "콘텐츠를 발동하기 위해 지불하는 시청자 수예요.", "뇨오오오의 사용 코스트는 3,000명이에요."],
        ["효과와 처리 순서", [47, 85], "카드 설명에 적힌 순서대로 효과를 처리해요.", "뇨오오오는 두 장을 먼저 뽑은 뒤, 손패에서 두 장을 골라 휴식 존으로 보내요."],
        ["효과 처리 후", null, "즉시형과 합방형은 사용 후 휴식 존으로 가요. 지속형은 방송에 설치돼요.", "뇨오오오는 효과 처리가 끝나면 휴식 존에 놓여요."],
        ["매력 속성", [91, 6], "콘텐츠도 매력 속성에 따라 덱에 편성할 수 있는지가 달라요.", "뇨오오오의 매력 속성은 Pure예요."],
        ["해시태그", [23, 27], "콘텐츠의 #표시는 다른 효과의 검색 대상이나 조건을 판정할 때 사용해요.", "뇨오오오의 #말버릇 태그는 #말버릇 콘텐츠를 찾는 효과에 쓰여요."],
      ]],
    },
    { title: "중앙에 첫 방송 설치", text: "첫 방송을 열어 볼까요? 내 앞줄 중앙에서 방송 설치를 누르고 저스트 채팅을 설치해요.", allow: [action("setup", 2), `[data-install-card="${ids.broadcast}"]`, '[data-broadcast-preview]'], done: (m) => m.installed("player") === 1 },
    { title: "옆 슬롯에 방송 확장", text: "이번에는 방송을 옆으로 넓혀 봐요! 새 방송은 설치한 방송의 상하좌우에 붙여야 해요. 왼쪽 앞줄에 저스트 채팅을 놓아 주세요. 이번 실습에서는 양쪽이 두 장씩 설치해요.", allow: [action("setup", 1), `[data-install-card="${ids.broadcast}"]`, '[data-broadcast-preview]'], done: (m) => m.phase === "main" },
    { title: "손패에서 뒷면 출연", text: "손패에서 아오쿠모 사카밤바스피스 린을 고르고, 카드 상세에서 뒷면 출연을 누른 뒤 왼쪽 방송에 놓아 봐요! 뒷면 출연은 턴마다 한 번, 코스트가 10,000 미만인 캐릭터에만 가능해요. 시청자는 쓰지 않아요.", allow: [hand(ids.guest), '[data-appearance-mode="back"]', action("face-down", 1)], done: (m) => Boolean(m.slot("enemy", 2, 2).guest) },
    { title: "행동권과 패스", text: "이번엔 상대 차례! 내가 뒷면 출연을 마치자 행동권이 넘어갔고, 상대도 뒷면으로 출연했어요. 출연·이동·합방·액티브·콘텐츠 사용을 마치면 상대에게 행동권이 넘어가요. 양쪽이 연속으로 패스하면 다음 턴이 시작돼요. 패스를 눌러 볼까요?", allow: "#end", done: (m) => m.turn >= 2 },
    { title: "시청자 증가와 플립 출연", text: "2턴이 시작됐어요! 준비 단계에 양쪽이 한 장씩 뽑고 시청자를 얻었어요. 내 뒷면 카드를 고르고 플립 출연을 눌러 보세요. 시청자 5,000명을 쓰면 아오쿠모 사카밤바스피스 린이 앞면으로 등장해요!", allow: [source(1), action("flip", 1)], done: (m) => m.slot("player", 1, 2).guest?.faceDown === false && m.slot("enemy", 2, 2).guest?.faceDown === false },
    { title: "패시브와 액티브", text: "패시브와 액티브, 둘의 차이를 알아봐요! 패시브는 조건이 맞으면 자동으로 적용되고, 액티브는 카드 상세에서 효과 사용을 눌러 발동해요. 타이밍과 비용은 카드에서 확인할 수 있어요. 출연한 턴에는 보통 이동이나 합방을 할 수 없어요.", allow: next, examples: [["CHTR-PST001", "패시브 · 표독한 뿡댕이"], [ids.guest, "액티브 · 아오쿠모 사카밤바스피스 린"]] },
    { title: "다음 턴으로", text: "패스를 눌러 다음 턴으로 가 볼까요? 준비 단계가 지나면 아오쿠모 사카밤바스피스 린이 이동할 수 있어요.", allow: "#end", done: (m) => m.turn >= 3 },
    { title: "인접한 방송으로 이동", text: "아오쿠모 사카밤바스피스 린을 옆 방송으로 옮겨 볼까요? 왼쪽의 아오쿠모 사카밤바스피스 린을 고르고 파랗게 표시된 중앙 방송을 눌러 주세요. 이동을 마치면 행동권이 상대에게 넘어가요.", allow: [source(1), action("move", 2)], done: (m) => Boolean(center(m).guest) },
    { title: "캐릭터 액티브 사용", text: "이번에는 아오쿠모 사카밤바스피스 린의 액티브를 써 봐요! 중앙의 아오쿠모 사카밤바스피스 린을 고르고 효과 사용을 눌러 주세요. 시청자 5,000명을 쓰면 인접한 상대 캐릭터의 합방 텐션이 이번 턴에 1 낮아져요.", allow: [source(2), useCard(ids.guest)], done: (m) => center(m).guest?.activeUsedTurn === m.turn },
    { title: "콘텐츠의 세 가지 종류", text: "콘텐츠 세 종류를 만나 볼까요? 즉시형은 사용을 마치면 휴식 존으로 가고, 지속형은 방송에 설치돼 효과가 이어져요. 합방형은 카드에 적힌 합방 전후 타이밍에 쓸 수 있어요.", allow: next, examples: [[ids.instant, "즉시형 · 뇨오오오"], [ids.lasting, "지속형 · 빠빠 빠빠빠빠 빠빠빠빠"], [ids.collab, "합방형 · 누룽지"]] },
    { title: "즉시형 콘텐츠 사용", text: "손패의 뇨오오오를 열고 카드 사용을 눌러 볼까요? 먼저 두 장을 뽑아요. 이번 실습에서는 강조된 손패 두 장을 차례로 골라 휴식 존에 보내 봐요.", allow: [hand(ids.instant), useCard(ids.instant), '[data-confirm-content]', '[data-content-choice="2"]'], done: (m) => used(m, ids.instant) && !m.contentChoice },
    { title: "합방 준비", text: "아오쿠모 사카밤바스피스 린은 이번 턴에 이미 이동했어요. 같은 캐릭터로 일반 합방을 시작하려면 다음 턴까지 기다려야 해요. 패스를 눌러 다음 턴을 준비해요!", allow: "#end", done: (m) => m.turn >= 4 },
    { title: "지속형 콘텐츠 설치", text: "빠빠 빠빠빠빠 빠빠빠빠를 골라 카드 사용을 누르고, 아오쿠모 사카밤바스피스 린이 있는 내 중앙 방송에 설치해 봐요. 그 방송에 출연 중인 #린 캐릭터의 체력과 텐션이 올라가요!", allow: [hand(ids.lasting), useCard(ids.lasting), action("content", 2)], done: (m) => center(m).content?.card.id === ids.lasting },
    { title: "상대와 합방", text: "드디어 합방이에요! 중앙의 아오쿠모 사카밤바스피스 린을 고르고 붉게 강조된 상대 중앙 방송을 눌러요. 내 텐션만큼 상대 체력이 줄고, 상대가 살아남으면 반격해요.", allow: [source(2), enemyCollab], done: (m) => Boolean(m.afterCollab) },
    { title: "합방형 콘텐츠 사용", text: "합방 창에서 누룽지를 써 볼까요? 방금 합방한 내 아오쿠모 사카밤바스피스 린의 체력을 3 회복해요.", allow: '[data-post-collab]', done: (m) => used(m, ids.collab) },
    { title: "합방 결과 확인", text: "양쪽 체력이 어떻게 바뀌었는지 확인하고 합방을 종료해요. 방금 쓴 누룽지는 휴식 존으로 가요.", allow: "#close-collab", done: (m) => !m.afterCollab },
    { title: "다음 합방 준비", text: "한 번 더 합방할 준비를 해 볼까요? 패스로 다음 턴에 들어가요. 이번에는 체력이 얼마 남지 않은 상대를 퇴장시킬 수 있어요.", allow: "#end", done: (m) => m.turn >= 5 },
    { title: "캐릭터 퇴장시키기", text: "다시 합방할 차례예요! 중앙의 아오쿠모 사카밤바스피스 린을 고르고 상대 중앙 방송을 눌러 봐요.", allow: [source(2), enemyCollab], done: (m) => Boolean(m.afterCollab) },
    { title: "휴식 존으로 이동", text: "상대 체력이 0이 됐어요! 퇴장한 카드는 휴식 존으로 이동해요. 이제 합방을 종료해 주세요.", allow: "#close-collab", done: (m) => !m.afterCollab },
    { title: "휴식 존 열기", text: "퇴장한 카드는 어디로 갔을까요? 상대 휴식 존을 열어 확인해 봐요. 사용을 마친 콘텐츠도 해당 플레이어의 휴식 존으로 가요.", allow: ['[data-side="enemy"][data-zone="rest"]', "#close-zone"], done: () => open("zone") },
    { title: "대전 기록 확인", text: "이번 대전을 되짚어 볼까요? 휴식 존 창을 닫고 오른쪽 대전 기록 탭을 열어요. 방송 설치부터 효과·합방·턴 진행까지 최신순으로 볼 수 있어요.", allow: ["#close-zone", "#log-tab"], done: () => document.getElementById("log-tab").getAttribute("aria-pressed") === "true" && !open("zone") },
    { title: "시청자 100,000명 달성", text: "승리까지 얼마 남지 않았어요! 방송 이어가기를 누르면 양쪽이 패스를 반복해요. 준비 단계마다 시청자가 늘어나고, 100,000명을 달성하면 승리예요!", allow: next, final: true },
  ];
  let index = 0;
  let progressing = false;
  let waitingForRival = false;
  const guide = () => document.getElementById("tutorial-guide");
  const selectors = () => Array.isArray(steps[index].allow) ? steps[index].allow.join(",") : steps[index].allow;

  function matchFor(cards, BroadcastMatch) {
    const repeatCards = (entries) => entries.flatMap(([id, count]) => Array(count).fill(id));
    const makeDeck = (idol, broadcasts, main) => ({
      Idol: [{ ...cards.get(idol), maxBroadcastSlots: 2 }],
      Broadcast: broadcasts.map((id) => cards.get(id)),
      Main: main.map((id) => cards.get(id)),
    });
    const starter = repeatCards([
      ["CHTR-PST005", 3], ["CHTR-PST007", 3], ["CHTR-PST006", 3], ["CHTR-STR005", 3],
      [ids.guest, 2], ["CHTR-STR006", 2], ["CHTR-STR008", 3], ["CHTR-STR009", 2],
      ["CHTR-STR010", 1], ["CNTS-STR016", 3], [ids.lasting, 2], ["CNTS-STR014", 1],
      ["CNTS-STR011", 3], [ids.instant, 3], ["CNTS-STR013", 3], ["CNTS-STR009", 2],
      [ids.collab, 1], // Tutorial loan replaces one copy of 빙하기 to preserve the healing exercise.
    ]);
    const opening = [ids.guest, ids.instant, ids.lasting, ids.collab, "CHTR-PST005",
      "CHTR-STR005", "CHTR-PST006", "CHTR-STR010", "CNTS-STR016"];
    for (const id of opening) starter.splice(starter.indexOf(id), 1);
    // The tutorial uses the real engine with the opening and draw order fixed.
    const fixedOrder = () => 1 - Number.EPSILON;
    const match = new BroadcastMatch(
      makeDeck("IDOL-STL10", repeatCards([[ids.broadcast, 3], ["BRST-STL007", 3], ["BRST-STL010", 3]]), [...opening, ...starter]),
      makeDeck("IDOL-STL04", Array(2).fill(ids.broadcast), [ids.rival, ...Array(39).fill("CHTR-PST005")]), fixedOrder);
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

  let frame;
  let manualPosition;

  function setGuidePosition(panel, x, y) {
    panel.style.setProperty("--tutorial-x", `${x}px`);
    panel.style.setProperty("--tutorial-y", `${y}px`);
  }
  function placeGuide() {
    frame = undefined;
    const panel = guide();
    if (panel.hidden || panel.classList.contains("behind-dialog")) return;
    drawAnatomyLink();
    const { clientWidth: width, clientHeight: height } = document.documentElement;
    const { width: panelWidth, height: panelHeight } = panel.getBoundingClientRect();
    if (!panelWidth) return;
    const inset = 12;
    const right = Math.max(inset, width - panelWidth - inset);
    const bottom = Math.max(inset, height - panelHeight - inset);
    if (manualPosition) {
      const x = Math.max(inset, Math.min(right, manualPosition.x));
      const y = Math.max(inset, Math.min(bottom, manualPosition.y));
      setGuidePosition(panel, x, y);
      return;
    }
    const middleX = Math.round((inset + right) / 2);
    const middleY = Math.round((inset + bottom) / 2);
    const targets = [...document.querySelectorAll("[data-tutorial-target], #broadcast-setup:not([hidden])")].filter((node) => !panel.contains(node))
      .map((node) => node.getBoundingClientRect())
      .filter((rect) => rect.bottom > 0 && rect.top < height && rect.right > 0 && rect.left < width);
    const positions = [
      [middleX, middleY], [inset, middleY], [right, middleY],
      [middleX, inset], [middleX, bottom], [inset, inset], [right, inset], [inset, bottom], [right, bottom],
    ];
    const overlap = ([x, y]) => targets.reduce((area, rect) => area +
      Math.max(0, Math.min(x + panelWidth, rect.right + 10) - Math.max(x, rect.left - 10)) *
      Math.max(0, Math.min(y + panelHeight, rect.bottom + 10) - Math.max(y, rect.top - 10)), 0);
    setGuidePosition(panel, ...positions.reduce((best, point) => overlap(point) < overlap(best) ? point : best));
  }

  function schedulePosition() {
    if (frame === undefined) frame = requestAnimationFrame(placeGuide);
  }

  function highlight() {
    document.querySelectorAll("[data-tutorial-target]").forEach((node) => delete node.dataset.tutorialTarget);
    const modal = document.querySelector("dialog:modal");
    const picker = document.querySelector("#broadcast-setup:not([hidden])");
    guide().classList.toggle("behind-dialog", Boolean(modal || picker));
    const instructionHost = picker ?? modal;
    if (instructionHost && ["broadcast-setup", "zone", "collab-window"].includes(instructionHost.id)) {
      let note = instructionHost.querySelector(".tutorial-dialog-note");
      if (!note) {
        note = document.createElement("p");
        note.className = "tutorial-dialog-note";
        instructionHost.querySelector("header").after(note);
      }
      const message = picker
        ? "카드 이름이나 이미지를 누르면 카드 상세를 볼 수 있어요. 준비되면 설치를 눌러 주세요!"
        : steps[index].text;
      if (note.textContent !== message) note.textContent = message;
    }
    if (!progressing && !waitingForRival) {
      document.querySelectorAll(selectors()).forEach((node) => {
        if (!node.disabled && !node.closest("[hidden]")) node.dataset.tutorialTarget = "";
      });
    }
    schedulePosition();
  }

  function selectAnatomyPart(anatomy, index) {
    anatomy.querySelectorAll("[data-anatomy-part]").forEach((button) => {
      button.setAttribute("aria-pressed", button.dataset.anatomyPart === index ? "true" : "false");
    });
    drawAnatomyLink(anatomy);
  }

  function drawAnatomyLink(anatomy = guide().querySelector(".tutorial-anatomy")) {
    if (anatomy.hidden) return;
    const marker = anatomy.querySelector(".tutorial-anatomy-marker[aria-pressed=true]");
    const row = anatomy.querySelector("dt button[aria-pressed=true]")?.closest("dl > div");
    if (!marker || !row) return;
    const bounds = anatomy.getBoundingClientRect();
    const dot = marker.getBoundingClientRect();
    const art = anatomy.querySelector(".tutorial-anatomy-art").getBoundingClientRect();
    const target = row.getBoundingClientRect();
    const x = dot.right - bounds.left;
    const y = dot.top + dot.height / 2 - bounds.top;
    const endY = target.top + 18 - bounds.top;
    const stacked = target.left < art.right;
    const endX = (stacked ? target.right : target.left) - bounds.left;
    const bendX = stacked ? endX + 9 : (art.right - bounds.left + endX) / 2;
    anatomy.querySelector("path").setAttribute("d", `M ${x} ${y} H ${bendX} V ${endY} H ${endX}`);
  }

  function renderAnatomy(anatomy, [id, name, parts]) {
    anatomy.querySelector("img").src = `../assets/${id}.webp`;
    anatomy.querySelector("img").alt = name;
    const markers = [];
    let number = 0;
    anatomy.querySelector("dl").innerHTML = parts.map(([part, point, rule, example], index) => {
      if (point) {
        number++;
        markers.push(`<button type="button" class="tutorial-anatomy-marker" data-anatomy-part="${index}" aria-label="${part}" style="--part-x:${point[0]}%;--part-y:${point[1]}%">${number}</button>`);
      }
      const label = point ? `<button type="button" data-anatomy-part="${index}"><span aria-hidden="true">${number}</span> ${part}</button>` : part;
      return `<div><dt>${label}</dt><dd>${rule}<span class="tutorial-card-example"><strong>예시</strong> ${example}</span></dd></div>`;
    }).join("");
    anatomy.querySelector(".tutorial-anatomy-markers").innerHTML = markers.join("");
    selectAnatomyPart(anatomy, String(parts.findIndex(([, point]) => point)));
  }

  function chapter() {
    if (index < 5) return "카드 읽기";
    if (index < 10) return "방송 설치와 출연";
    if (index < 14) return "이동과 효과";
    if (index < 23) return "콘텐츠와 합방";
    return "기록과 승리";
  }

  function sync(match) {
    waitingForRival = match.phase !== "finished" && match.actor === "enemy" && !match.afterCollab;
    document.getElementById("tutorial-next").disabled = waitingForRival || progressing;
    const previous = index;
    while (steps[index].done?.(match)) index++;
    if (index !== previous || guide().hidden) {
      const step = steps[index];
      guide().hidden = false;
      guide().querySelector("small").textContent = `${chapter()} · ${index + 1} / ${steps.length}`;
      guide().querySelector("h2").textContent = step.title;
      guide().querySelector("p").textContent = step.text;
      const body = guide().querySelector(".tutorial-body");
      body.scrollTop = 0;
      body.classList.toggle("can-scroll", Boolean(step.anatomy));
      body.tabIndex = step.anatomy ? 0 : -1;
      const anatomy = body.querySelector(".tutorial-anatomy");
      anatomy.hidden = !step.anatomy;
      if (step.anatomy) renderAnatomy(anatomy, step.anatomy);
      const examples = guide().querySelector("ul");
      examples.hidden = !step.examples;
      examples.innerHTML = step.examples?.map(([id, label]) =>
        `<li><img src="../assets/${id}.webp" alt=""><span>${label}</span></li>`).join("") ?? "";
      document.getElementById("tutorial-review-open").hidden = !steps.slice(0, index + 1).some(({ anatomy }) => anatomy);
      const button = document.getElementById("tutorial-next");
      button.hidden = step.allow !== next;
      button.textContent = step.final ? "방송 이어가기" : "계속";
    }
    highlight();
  }

  function reset() {
    manualPosition = undefined;
    index = 0;
    progressing = false;
    waitingForRival = false;
    guide().hidden = true;
    document.getElementById("tutorial-next").disabled = false;
  }

  function enableGuideMovement() {
    const handle = document.getElementById("tutorial-move");
    let drag;
    handle.addEventListener("pointerdown", (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      const { left, top } = guide().getBoundingClientRect();
      drag = { id: event.pointerId, offsetX: event.clientX - left, offsetY: event.clientY - top };
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener("pointermove", (event) => {
      if (drag?.id !== event.pointerId) return;
      manualPosition = { x: event.clientX - drag.offsetX, y: event.clientY - drag.offsetY };
      schedulePosition();
    });
    handle.addEventListener("lostpointercapture", (event) => {
      if (drag?.id === event.pointerId) drag = undefined;
    });
    handle.addEventListener("keydown", (event) => {
      const offset = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[event.key];
      if (!offset) return;
      event.preventDefault();
      const { left, top } = guide().getBoundingClientRect();
      manualPosition = { x: left + offset[0], y: top + offset[1] };
      schedulePosition();
    });
  }

  function bindAnatomy(anatomy, position) {
    anatomy.querySelector("img").addEventListener("load", position);
    anatomy.addEventListener("click", (event) => {
      const button = event.target.closest("[data-anatomy-part]");
      if (!button) return;
      selectAnatomyPart(anatomy, button.dataset.anatomyPart);
      if (button.matches(".tutorial-anatomy-marker")) {
        anatomy.querySelector(`dt [data-anatomy-part="${button.dataset.anatomyPart}"]`).scrollIntoView({ block: "nearest" });
      }
    });
  }

  function start(getMatch, render, stopOpponent) {
    document.body.classList.add("tutorial-battle");
    document.getElementById("reset").textContent = "튜토리얼 다시 시작";
    document.title = "Dreamers’ Stage · 튜토리얼";
    enableGuideMovement();
    const anatomy = guide().querySelector(".tutorial-anatomy");
    bindAnatomy(anatomy, schedulePosition);
    const review = document.getElementById("tutorial-review");
    const reviewAnatomy = anatomy.cloneNode(true);
    reviewAnatomy.hidden = false;
    review.querySelector(".tutorial-body").append(reviewAnatomy);
    const positionReview = () => drawAnatomyLink(reviewAnatomy);
    bindAnatomy(reviewAnatomy, positionReview);
    const nav = review.querySelector("nav");
    let reviewedStep = 0;
    const showReview = (stepIndex) => {
      reviewedStep = stepIndex;
      for (const button of nav.querySelectorAll("button")) {
        button.setAttribute("aria-pressed", Number(button.dataset.lesson) === stepIndex);
      }
      review.querySelector(".tutorial-body").scrollTop = 0;
      renderAnatomy(reviewAnatomy, steps[stepIndex].anatomy);
    };
    document.getElementById("tutorial-review-open").addEventListener("click", () => {
      const lessons = steps.slice(0, index + 1).flatMap((step, stepIndex) => step.anatomy ? [stepIndex] : []);
      nav.replaceChildren(...lessons.map((stepIndex) => {
        const button = document.createElement("button");
        button.className = "quiet";
        button.type = "button";
        button.textContent = steps[stepIndex].title.replace(" 읽기", "");
        button.dataset.lesson = stepIndex;
        return button;
      }));
      review.showModal();
      showReview(lessons.includes(reviewedStep) ? reviewedStep : lessons[0]);
    });
    nav.addEventListener("click", (event) => {
      const button = event.target.closest("[data-lesson]");
      if (button) showReview(Number(button.dataset.lesson));
    });
    review.addEventListener("scroll", positionReview, { passive: true });
    window.addEventListener("resize", () => { if (review.open) positionReview(); });
    window.addEventListener("resize", schedulePosition);
    window.addEventListener("scroll", schedulePosition, { capture: true, passive: true });
    document.querySelectorAll("dialog").forEach((dialog) => dialog.addEventListener("close", highlight));
    document.addEventListener("click", () => queueMicrotask(highlight));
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

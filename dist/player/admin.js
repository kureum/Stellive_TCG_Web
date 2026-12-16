"use strict";
const form = document.querySelector("form");
form.onsubmit = async (event) => {
  event.preventDefault();
  const button = form.querySelector("button"),
    field = form.querySelector("input"),
    notice = document.querySelector("#notice");
  button.disabled = true;
  try {
    const r = await fetch("/api/player/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: field.value }),
    });
    if (!r.ok) {
      notice.textContent =
        r.status === 429
          ? "시도 횟수를 초과했습니다. 1분 후 다시 시도하세요."
          : r.status === 503
            ? "계정 서버가 설정되지 않았습니다."
            : "관리자 코드 또는 서버 설정을 확인하세요.";
      return;
    }
    if (typeof BroadcastChannel === "function") new BroadcastChannel("player-session").postMessage("login");
    location.replace("../player/");
  } catch {
    notice.textContent = "연결 상태를 확인하세요.";
  } finally {
    field.value = "";
    button.disabled = false;
  }
};

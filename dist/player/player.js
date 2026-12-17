"use strict";
const el = (id) => document.getElementById(id);
const mini = new URLSearchParams(location.search).has("game");
document.title = (mini ? "카드 짝 맞추기" : "내 계정") + " · Dreamers’ Stage";
el(mini ? "game-link" : "account-link").setAttribute("aria-current", "page");
el("profile").hidden = mini;
el("intro").hidden = !mini;
const notify = (text) => (el("notice").textContent = text);
async function api(action, body = {}) {
  const r = await fetch("/api/player/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const code = (await r.json().catch(() => ({}))).error;
    if (code === "account_changed" || code === "session") location.reload();
    if (code === "mail_disabled") throw Error("메일 설정 후 이용할 수 있습니다.");
    if (code === "security") throw Error("현재 비밀번호와 입력 내용을 확인하세요.");
    if (code === "already_claimed") return location.reload();
    if (code === "taken") throw Error("이미 사용 중인 닉네임입니다.");
    if (code === "nickname") throw Error("목록에서 닉네임을 선택하세요.");
    if (r.status === 401) {
      el("game").hidden = el("result").hidden = true;
      el("home").hidden = true;
      mode("login");
    }
    throw Error(
      {
        401: "로그인이 필요합니다.",
        429: "잠시 후 다시 시도하세요.",
        503: "계정 서버가 설정되지 않았습니다.",
        404: "계정 서버에 연결할 수 없습니다.",
      }[r.status] || "입력 내용이나 인증 링크를 확인하세요. 가입 후 이메일 인증이 필요합니다.",
    );
  }
  return r.json();
}
const labels = {
  login: "로그인",
  signup: "회원가입",
  forgot: "비밀번호 찾기",
  resend: "인증 메일 재발송",
  verify: "이메일 인증",
  reset: "새 비밀번호 저장",
};
const link = new URLSearchParams(location.hash.slice(1));
window.addEventListener("hashchange", () => location.reload());
history.replaceState(null, "", location.pathname + (mini ? "?game" : ""));
const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("player-session") : null;
if (channel) channel.onmessage = () => location.reload();
let action;
let mailEnabled = true;
fetch("/api/player/config")
  .then((r) => r.json())
  .then((config) => {
    if (config.mailEnabled === false) {
      mailEnabled = false;
      el("mail-note").textContent = "메일 준비 중입니다. 기존 계정과 관리자만 로그인할 수 있습니다.";
      if (action === "login") mode("login");
    }
  })
  .catch(() => {});
function mode(next) {
  el("starter").hidden = true;
  action = next;
  el("auth").hidden = false;
  el("heading").textContent = el("submit").textContent = labels[next];
  el("address").hidden = el("email").disabled = ["verify", "reset"].includes(next);
  el("pass").hidden = el("password").disabled = ["forgot", "resend", "verify"].includes(next);
  el("password").value = "";
  el("password").autocomplete = next === "login" ? "current-password" : "new-password";
  el("modes").replaceChildren(
    ...(mailEnabled ? ["login", "signup", "forgot", "resend"] : ["login"])
      .filter((x) => x !== next)
      .map((x) => {
        const b = document.createElement("button");
        b.textContent = labels[x];
        b.onclick = () => {
          notify("");
          mode(x);
        };
        return b;
      }),
  );
}
let owner;
const selects = [el("adjective"), el("noun")];
el("shuffle").onclick = () =>
  selects.forEach((s) => (s.selectedIndex = Math.floor(Math.random() * s.length)));
el("settings").onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    const p = await api("nickname", { owner, adjective: selects[0].value, noun: selects[1].value });
    el("nickname").textContent = p.nickname;
    notify("닉네임을 저장했습니다.");
  });
};
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
async function load() {
  const me = await api("me");
  el("auth").hidden = true;
  owner = me.id;
  el("starter").hidden = !!me.starter;
  el("home").hidden = !me.starter;
  if (!me.starter) {
    notify("");
    return;
  }
  notify("");
  el("nickname").textContent = me.nickname;
  el("balance").textContent = me.balance;
  el("security").hidden = !!me.admin;
  el("admin-summary").hidden = mini || !me.admin;
  el("overview").textContent = me.admin
    ? "플레이어 " + me.admin.players + "명 · 진행 중인 짝 맞추기 " + me.admin.active + "건"
    : "";
  el("guide").textContent = "10초 동안 카드 위치를 기억한 뒤 20초 안에 12쌍을 찾으세요. 한 쌍당 30점, 8~11쌍은 80점, 12쌍은 140점을 추가로 받아요. 최대 500점!";
  if (mini && me.game && (!me.game.done || sessionStorage.getItem("memory") === me.game.id)) await start("state");
  selects.forEach((s) => {
    s.replaceChildren(
      ...me.words[s.id + "s"].map(
        (v) => new Option(v, v),
      ),
    );
    s.value = me[s.id];
  });
}
for (const id of ["change-password", "delete-account"]) {
  const form = el(id);
  form.onsubmit = (event) => {
    event.preventDefault();
    const fields = new FormData(form);
    const deleting = id === "delete-account";
    if (deleting && !confirm("계정과 모든 게임 데이터를 영구 삭제할까요?")) return;
    if (!deleting && fields.get("next") !== fields.get("repeat")) return notify("새 비밀번호가 일치하지 않습니다.");
    const button = form.querySelector("button");
    button.disabled = true;
    run(async () => {
      await api(id, {owner, password: fields.get("current"), newPassword: fields.get("next"), confirm: fields.get("confirm")});
      form.reset();
      form.parentElement.open = false;
      channel?.postMessage(id);
      if (deleting) {
        sessionStorage.removeItem("memory");
        el("home").hidden = true;
        mode("login");
      }
      notify(deleting ? "계정을 삭제했습니다." : "비밀번호를 변경했습니다. 다른 기기에서는 로그아웃됩니다.");
      el("notice").scrollIntoView({block: "nearest"});
    }).finally(() => { button.disabled = false; });
  };
}
async function run(fn) {
  try {
    await fn();
  } catch (e) {
    notify(e.message);
  }
}
el("credentials").onsubmit = (e) => {
  e.preventDefault();
  const op = action;
  el("submit").disabled = true;
  run(async () => {
    const body = {};
    if (!el("email").disabled) body.email = el("email").value;
    if (!el("password").disabled) body.password = el("password").value;
    if (link.has(op)) body.token = link.get(op);
    await api(op, body);
    el("password").value = "";
    if (op === "login") {
      channel?.postMessage("login");
      return load();
    }
    if (op === "reset") channel?.postMessage("reset");
    mode("login");
    notify(
      ["verify", "reset"].includes(op)
        ? "완료했습니다. 로그인하세요."
        : "메일함을 확인하세요. 이미 가입한 경우 로그인하세요.",
    );
  }).finally(() => (el("submit").disabled = false));
};
let choice;
const options = document.querySelectorAll("[data-choice]");
for (const button of options) button.onclick = () => {
  choice = button.dataset.choice;
  for (const option of options) option.setAttribute("aria-pressed", String(option === button));
  el("claim").disabled = false;
  el("claim").textContent = button.querySelector("b").textContent + " 덱 받기";
};
el("claim").onclick = () => {
  if (!choice || !confirm(el("claim").textContent + "를 확정할까요? 지급 후에는 변경할 수 없습니다.")) return;
  for (const button of [...options, el("claim")]) button.disabled = true;
  run(async () => {
    const result = await api("starter", { owner, choice });
    channel?.postMessage("starter");
    await load();
    notify(result.slot === null ? "50장을 받았습니다. 덱 편집에서 스타터 불러오기를 이용하세요." :
      "50장을 받았습니다. 프리셋 " + (result.slot + 1) + "에 저장했습니다.");
  }).finally(() => {
    for (const button of [...options, el("claim")]) button.disabled = false;
  });
};
el("switch").onclick = el("logout").onclick = () =>
  run(async () => {
    await api("logout");
    channel?.postMessage("logout");
    location.replace("./");
  });
if (link.has("verify") || link.has("reset")) mode(link.has("verify") ? "verify" : "reset");
else run(load);

const names = new Map(
  Object.values(catalog)
    .filter(Array.isArray)
    .flat()
    .map((c) => [c.id, c.name]),
);
const images = new Map();
function preload(id) {
  if (!images.has(id)) {
    const image = new Image();
    image.src = "../assets/" + id + ".webp";
    images.set(id, image);
  }
  return images
    .get(id)
    .decode()
    .catch(() => images.delete(id));
}
let game,
  busy = false,
  end = 0,
  locked = 0,
  hideTimer,
  lastClick = 0,
  queued = null,
  acceptSecond = false;
let cells = [];
function buildBoard(length) {
  el("board").replaceChildren();
  cells = Array.from({ length }, (_, i) => {
  const cell = document.createElement("button");
  cell.onclick = () => {
    if (acceptSecond && queued === null) {
      queued = i;
      return;
    }
    if (
      busy ||
      performance.now() < locked ||
      performance.now() >= end ||
      game.done ||
      performance.now() - lastClick < 70
    )
      return;
    lastClick = performance.now();
    run(() => move("flip", i));
  };
  el("board").append(cell);
  return cell;
});
}
function renderFaces(faces) {
  cells.forEach((cell, index) => {
    const face = faces.find((f) => f.index === index);
    const id = face?.id;
    cell.disabled = !!face;
    cell.className = !face ? "" : "face " + (face.matched ? "hit" : game.lock ? "miss" : "");
    cell.setAttribute("aria-label", index + 1 + " " + (id ? names.get(id) : "뒤집기"));
    if (cell.dataset.card === (id || "")) return;
    cell.dataset.card = id || "";
    cell.replaceChildren();
    if (images.has(id)) cell.append(images.get(id).cloneNode());
    else if (id) cell.textContent = names.get(id) + " " + id;
  });
}
function show(panel) {
  for (const id of ["home", "game", "result"]) el(id).hidden = id !== panel;
}
async function start(action) {
  if (busy) return;
  busy = true;
  try {
    notify("카드 준비 중…");
    game = await api(action, { owner });
    sessionStorage.setItem("memory", game.id);
    buildBoard(game.pairs * 2);
    if (!game.done)
      await Promise.all(["Card_Backside", ...game.assets.filter((id) => availableArt.has(id))].map(preload));
    await update(game.remaining === null ? "ready" : "state");
  } finally {
    busy = false;
  }
}
async function move(action, index) {
  if (busy) return;
  busy = true;
  acceptSecond = action === "flip" && !game.faces.some((f) => !f.matched && game.lock === 0);
  try {
    await update(action, index);
    acceptSecond = false;
    // Buffer only the second selection while the first response is in flight.
    if (
      queued !== null &&
      queued !== index &&
      !game.done &&
      !game.lock &&
      game.faces.some((f) => !f.matched)
    ) {
      const second = queued;
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, 75 - (performance.now() - lastClick))));
      lastClick = performance.now();
      await update("flip", second);
    }
  } catch (e) {
    if (el("auth").hidden && action === "flip") await update("state");
    else throw e;
  } finally {
    busy = false;
    queued = null;
    acceptSecond = false;
  }
}
async function update(action, index) {
  const sent = performance.now();
  game = await api(action, { owner, id: game.id, version: game.version, index });
  const now = performance.now();
  notify("");
  clearTimeout(hideTimer);
  if (game.done) {
    show("result");
    el("score").textContent = game.count + " / " + game.pairs + "쌍 성공";
    el("breakdown").textContent = "기본 " + game.base + "점 + 보너스 " + game.bonus + "점";
    el("total").textContent = "획득 재화 +" + game.total;
    el("wallet").textContent = "최종 보유 재화 " + game.balance;
    return;
  }
  show("game");
  end = now + game.remaining + game.preview - (now - sent) / 2;
  locked = now + game.lock;
  el("count").textContent = game.count + " / " + game.pairs + "쌍";
  el("estimate").textContent = game.total + "점";
  el("gauge").max = game.preview ? 10000 : game.duration;
  renderFaces(game.faces);
  if (game.lock) hideTimer = setTimeout(() => renderFaces(game.faces.filter((f) => f.matched)), game.lock);
}
let nextCheck = 0;
function tick() {
  if (!el("game").hidden) {
    const now = performance.now(),
      left = Math.max(0, end - now);
    if (game.preview && left <= game.duration) {
      game.preview = 0;
      game.faces = [];
      renderFaces([]);
      el("gauge").max = game.duration;
    }
    const display = game.preview ? left - game.duration : left;
    el("time").textContent = (game.preview ? "기억 " : "") + (display / 1000).toFixed(1) + "초";
    el("game").classList.toggle("urgent", left < 5000);
    el("gauge").value = display;
    if (!left && !busy && now >= nextCheck) {
      nextCheck = now + 800;
      run(() => move("state"));
    }
  }
  requestAnimationFrame(tick);
}
tick();
el("start").onclick = el("retry").onclick = () => run(() => start("start"));
el("back").onclick = () => {
  sessionStorage.removeItem("memory");
  location.reload();
};
window.addEventListener("online", () => {
  if (!el("game").hidden) run(() => move("state"));
});

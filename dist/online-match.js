"use strict";

const onlineMatch = (() => {
  const activeKey = "stellive.online.active";
  const prefix = "stellive.online.seat.";
  const base = "/api/matches";
  const read = (storage, key) => JSON.parse(storage.getItem(key) ?? "null");

  async function request(path, { token, body, signal } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers["Content-Type"] = "application/json";
    const response = await fetch(base + path, {
      method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body),
      signal: signal ?? AbortSignal.timeout(6000),
    });
    if (!response.ok) throw Object.assign(new Error("match_request_failed"), { status: response.status });
    return response.json();
  }

  const pathFor = ({ id }) => "/" + encodeURIComponent(id);
  const activate = (session) => sessionStorage.setItem(activeKey, JSON.stringify(session));
  const sessions = () => Object.keys(localStorage).filter((key) => key.startsWith(prefix))
    .map((key) => read(localStorage, key)).filter(Boolean);

  async function enter(deck, code) {
    const { token, state } = await request(code ? "/" + encodeURIComponent(code) + "/join" : "", { body: { deck } });
    const session = { id: state.matchId, seat: state.selfId, token,
      idol: state.participants.find(({ id }) => id === state.selfId).idol.cardId };
    localStorage.setItem(prefix + session.seat, JSON.stringify(session));
    activate(session);
    return { session, state };
  }

  function forget(session) {
    localStorage.removeItem(prefix + session.seat);
    const current = read(sessionStorage, activeKey);
    if (current?.seat === session.seat) sessionStorage.removeItem(activeKey);
  }

  return {
    enter, activate, sessions, forget,
    active: () => read(sessionStorage, activeKey),
    state: (session) => request(pathFor(session), { token: session.token }),
    act: (session, command) => request(pathFor(session) + "/actions", { token: session.token, body: command }),
  };
})();

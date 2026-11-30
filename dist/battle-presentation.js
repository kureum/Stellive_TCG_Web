"use strict";

const battlePresentation = (() => {
  const el = (id) => document.getElementById(id);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const sides = ["player", "enemy"];
  const back = "../assets/Card_Backside.webp";
  let audio;
  let handoffMotion;
  let introOpen = false;

  async function enableSound() {
    if (!window.AudioContext) return;
    try {
      audio ??= new AudioContext();
      if (audio.state === "suspended") await audio.resume();
    } catch {
      // Sound is optional when the browser or device blocks playback.
    }
  }

  function sound(type) {
    if (audio?.state !== "running") return;
    const frequencies = { draw: [340, 530], appear: [250, 420, 630], rest: [190, 95], destroy: [125, 54] }[type];
    frequencies.forEach((frequency, index) => {
      const start = audio.currentTime + index * .035;
      const tone = audio.createOscillator();
      const level = audio.createGain();
      tone.type = type === "destroy" ? "triangle" : "sine";
      tone.frequency.setValueAtTime(frequency, start);
      level.gain.setValueAtTime(.001, start);
      level.gain.exponentialRampToValueAtTime(.05, start + .012);
      level.gain.exponentialRampToValueAtTime(.001, start + .11);
      tone.connect(level).connect(audio.destination);
      tone.start(start);
      tone.stop(start + .12);
    });
  }

  document.addEventListener("pointerdown", enableSound);
  document.addEventListener("keydown", enableSound);

  function capture() {
    const bounds = (element) => {
      const box = element?.getBoundingClientRect();
      return box?.height && box?.width ? box : undefined;
    };
    const result = {};
    for (const side of sides) {
      const area = el(side);
      result[side] = {
        deck: bounds(area.querySelector('[data-zone="deck"]')),
        broadcastDeck: bounds(area.querySelector('[data-zone="broadcastDeck"]')),
        rest: bounds(area.querySelector('[data-zone="rest"]')),
        hand: bounds(side === "player" ? el("hand") : area.querySelector(".identity small")),
        handCards: side === "player" ? [...el("hand").children].map(bounds) : [],
        slots: Object.fromEntries([...area.querySelectorAll(".slot")].map((slot) => [
          `${slot.dataset.x}:${slot.dataset.y}`,
          {
            guest: bounds(slot.querySelector(".slot-character-card")) ?? bounds(slot),
            content: bounds(slot.querySelector(".slot-content-card")) ?? bounds(slot),
            broadcast: bounds(slot.querySelector(".slot-broadcast-card")) ?? bounds(slot),
          },
        ])),
      };
    }
    return result;
  }

  function flight(src, start, end, order) {
    if (!start || !end || reduced.matches || introOpen) return;
    const layer = el("battle-flights");
    if (!layer.matches(":popover-open")) layer.showPopover();
    const image = new Image();
    image.className = "battle-flight";
    image.src = src;
    const height = Math.max(46, Math.min(115, Math.max(start.height, end.height)));
    const width = height * .71;
    image.style.width = width + "px";
    image.style.height = height + "px";
    const transform = (rect, scale) => `translate(${rect.left + (rect.width - width) / 2}px,${rect.top + (rect.height - height) / 2}px) scale(${scale})`;
    layer.append(image);
    const motion = image.animate([
      { transform: transform(start, .72), opacity: .55 },
      { transform: transform(end, 1), opacity: 1, offset: .86 },
      { transform: transform(end, .78), opacity: 0 },
    ], { delay: order * 55, duration: 440, easing: "cubic-bezier(.22,.68,.28,1)", fill: "both" });
    const cleanup = () => {
      image.remove();
      if (!layer.childElementCount && layer.matches(":popover-open")) layer.hidePopover();
    };
    motion.finished.then(cleanup, cleanup);
  }

  function handoff(frame, previous) {
    if (frame.phase !== "main" || previous.phase !== "main" ||
        (frame.turn === previous.turn && frame.actor === previous.actor)) return;
    const modal = document.querySelector("dialog[open]");
    if (modal) {
      modal.addEventListener("close", () => {
        if (!document.querySelector("#battle-result[open]")) handoff(frame, previous);
      }, { once: true });
      return;
    }
    const banner = el("battle-handoff");
    banner.dataset.side = frame.actor;
    const turn = frame.turn !== previous.turn ? `TURN ${String(frame.turn).padStart(2, "0")} · ` : "";
    banner.textContent = turn + (frame.actor === "player" ? "내 행동권" : "상대 행동권");
    banner.hidden = false;
    handoffMotion?.cancel();
    const motion = banner.animate(reduced.matches ? [{ opacity: 1 }, { opacity: 1 }] : [
      { opacity: 0, transform: "translateY(-9px)" },
      { opacity: 1, transform: "translateY(0)", offset: .18 },
      { opacity: 1, offset: .78 },
      { opacity: 0 },
    ], { duration: 1100 });
    handoffMotion = motion;
    motion.finished.then(() => { if (handoffMotion === motion) banner.hidden = true; }, () => {});
  }

  function update(previous, next, before) {
    if (!previous || introOpen) return;
    handoff(next, previous);
    const after = capture();
    const cues = new Set();
    let order = 0;
    const animate = (type, card, start, end) => {
      cues.add(type);
      flight(card?.id ? card.image : back, start, end, order++);
    };
    const priorSlots = sides.flatMap((side) => previous.sides[side].slots.map((slot) => ({ ...slot, side })));
    const hasNewCollab = Boolean(next.collab && next.collab !== previous.collab);
    const moveTarget = next.move && next.move.version !== previous.move?.version ? next.move.slotId : undefined;
    for (const side of sides) {
      const old = previous.sides[side];
      const current = next.sides[side];
      const deckDraws = Math.max(0, Math.min(current.handCount - old.handCount, old.deck - current.deck, 4));
      for (let i = 0; i < deckDraws; i++) {
        animate("draw", null, before[side].deck, after[side].handCards[current.handCount - deckDraws + i] ?? after[side].hand);
      }
      for (const slot of current.slots) {
        const prior = old.slots.find(({ key }) => key === slot.key);
        for (const kind of ["guest", "content", "broadcast"]) {
          const card = slot[kind];
          if (!card) continue;
          const flipped = kind === "guest" && prior?.faceDown && !slot.faceDown;
          if (!flipped && prior?.[kind]?.key === card.key) continue;
          if (kind === "guest" && (hasNewCollab || (moveTarget && moveTarget === slot.id) ||
              (!flipped && slot.guestRef && priorSlots.some((entry) => entry.guestRef === slot.guestRef)))) continue;
          if (flipped) {
            cues.add("appear");
            continue;
          }
          const source = kind === "broadcast" ? before[side].broadcastDeck : before[card.side].handCards[
            previous.sides[card.side].hand.findIndex((entry) => entry.key === card.key)
          ] ?? before[card.side].hand;
          animate("appear", card, source, after[side].slots[slot.key]?.[kind]);
        }
      }
      const oldRest = old.rest.map(({ key }) => key);
      const usedSources = new Set();
      for (const card of current.rest) {
        const index = oldRest.indexOf(card.key);
        if (index !== -1) {
          oldRest.splice(index, 1);
          continue;
        }
        const source = priorSlots.find((slot) => !usedSources.has(slot) &&
          (slot.guest?.key === card.key || slot.content?.key === card.key));
        if (source) usedSources.add(source);
        const kind = source?.content?.key === card.key ? "content" : "guest";
        const hand = old.hand.findIndex((entry) => entry.key === card.key);
        const defeated = hasNewCollab && next.defeated.find((entry) => entry.key === card.key);
        const defeatedSlot = defeated?.slotId && priorSlots.find(({ id }) => id === defeated.slotId);
        animate(source || defeated ? "destroy" : "rest", card,
          defeatedSlot ? before[defeatedSlot.side].slots[defeatedSlot.key]?.guest
            : source ? before[source.side].slots[source.key]?.[kind]
            : before[side].handCards[hand] ?? before[side].hand, after[side].rest);
      }
    }
    for (const type of cues) sound(type);
  }

  function intro() {
    const screen = el("broadcast-intro");
    introOpen = true;
    const url = new URL(location.href);
    url.searchParams.delete("intro");
    history.replaceState(null, "", url);
    screen.addEventListener("cancel", (event) => event.preventDefault());
    screen.showModal();
    setTimeout(() => {
      screen.close();
      introOpen = false;
    }, reduced.matches ? 200 : 2450);
  }

  return { capture, update, intro };
})();

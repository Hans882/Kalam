// timer.js — exam countdown with warnings at 10 and 2 minutes.
export function createTimer({ seconds, onTick = () => {}, onWarn = () => {}, onEnd = () => {}, warnAt = [600, 120] }) {
  let remaining = seconds;
  let lastTs = null;
  let iv = null;
  const pendingWarnings = warnAt.filter((w) => seconds > w);

  function tick() {
    const now = Date.now();
    remaining = Math.max(0, remaining - (now - lastTs) / 1000);
    lastTs = now;
    while (pendingWarnings.length && remaining <= pendingWarnings[0]) onWarn(Math.round(pendingWarnings.shift() / 60));
    onTick(remaining);
    if (remaining <= 0) { stop(); onEnd(); }
  }
  function start() { if (iv) return; lastTs = Date.now(); iv = setInterval(tick, 250); onTick(remaining); }
  function stop() { clearInterval(iv); iv = null; }

  return {
    start,
    pause: () => { if (iv) { tick(); stop(); } },
    resume: start,
    stop,
    get remaining() { return remaining; },
  };
}

export const formatTime = (sec) => {
  const s = Math.ceil(sec);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

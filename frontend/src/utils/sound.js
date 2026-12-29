let audioCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function beep(freq, duration = 0.08, type = 'triangle', gainPeak = 0.08, slideTo = null) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export const sound = {
  move: () => beep(210, 0.055, 'triangle', 0.07, 130),
  capture: () => {
    beep(170, 0.075, 'sawtooth', 0.055, 85);
    beep(420, 0.035, 'triangle', 0.03, 240);
  },
  check: () => beep(520, 0.11, 'sine', 0.07, 390),
  blunder: () => beep(190, 0.18, 'sawtooth', 0.05, 110),
  success: () => {
    beep(523.25, 0.09, 'triangle', 0.06);
    setTimeout(() => beep(659.25, 0.12, 'triangle', 0.06), 75);
  },
};

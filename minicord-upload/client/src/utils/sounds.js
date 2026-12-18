// Lightweight synthesized Discord-like UI sound effects using Web Audio API (no external mp3 files)

let audioCtx = null;

function getCtx() {
  if (!audioCtx && typeof window !== 'undefined') {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, duration, startOffset = 0, type = 'sine', gainValue = 0.08) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
    gain.gain.exponentialRampToValueAtTime(gainValue, ctx.currentTime + startOffset + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + startOffset);
    osc.stop(ctx.currentTime + startOffset + duration + 0.02);
  } catch {
    // Ignore autoplay errors
  }
}

export function playJoinSound() {
  playTone(440, 0.12, 0, 'triangle', 0.09);
  playTone(659.25, 0.16, 0.09, 'triangle', 0.09);
}

export function playLeaveSound() {
  playTone(523.25, 0.12, 0, 'triangle', 0.08);
  playTone(349.23, 0.18, 0.09, 'triangle', 0.08);
}

export function playMuteSound(muted) {
  if (muted) {
    playTone(320, 0.09, 0, 'sine', 0.07);
  } else {
    playTone(540, 0.09, 0, 'sine', 0.07);
  }
}

export function playMessageSound() {
  playTone(740, 0.08, 0, 'sine', 0.05);
}

export function playRingSound() {
  playTone(587.33, 0.16, 0, 'sine', 0.08);
  playTone(880, 0.22, 0.14, 'sine', 0.08);
}

export function playReactionSound(emoji) {
  const map = {
    '❤️': [523, 659],
    '😂': [698, 880],
    '🔥': [440, 587],
    '👏': [600, 720],
    '🎉': [523, 784],
    '✋': [493, 622]
  };
  const notes = map[emoji] || [520, 660];
  playTone(notes[0], 0.09, 0, 'sine', 0.05);
  playTone(notes[1], 0.12, 0.07, 'sine', 0.05);
}

// Synthesised chess sounds (Web Audio, no files). The audio context is created on the first user gesture.
let ctx = null, master = null, noiseBuf = null;
let muted = false;
try { muted = localStorage.getItem('gma.muted') === '1'; } catch {}

export function isMuted() { return muted; }
export function setMuted(m) { muted = !!m; try { localStorage.setItem('gma.muted', m ? '1' : '0'); } catch {} }

export function unlock() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.9;
      const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.25, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  } catch {}
}

function env(g, t, a, peak, dec) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
// wooden "tock": short noise click through a band-pass + a falling sine body
function tock(t, vol = 1, pitch = 1) {
  const n = ctx.createBufferSource(); n.buffer = noiseBuf; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800 * pitch; bp.Q.value = 1.1;
  const ng = ctx.createGain(); env(ng, t, 0.002, 0.55 * vol, 0.05); n.connect(bp); bp.connect(ng); ng.connect(master); n.start(t, 0, 0.08);
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(220 * pitch, t); o.frequency.exponentialRampToValueAtTime(90 * pitch, t + 0.09);
  const og = ctx.createGain(); env(og, t, 0.003, 0.7 * vol, 0.11); o.connect(og); og.connect(master); o.start(t); o.stop(t + 0.2);
}
function tone(t, freq, dur, vol = 0.3, type = 'sine', slideTo = null) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  const g = ctx.createGain(); env(g, t, 0.01, vol, dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}

const SOUNDS = {
  move: (t) => tock(t, 0.9, 1),
  capture: (t) => { tock(t, 1.25, 0.85); tock(t + 0.045, 0.8, 1.15); },
  castle: (t) => { tock(t, 0.9, 1); tock(t + 0.12, 0.9, 0.9); },
  check: (t) => { tock(t, 1, 1); tone(t + 0.05, 988, 0.16, 0.22, 'triangle'); tone(t + 0.13, 1318, 0.2, 0.2, 'triangle'); },
  promote: (t) => { tock(t, 1, 1); [523, 659, 784, 1046].forEach((f, i) => tone(t + 0.07 + i * 0.07, f, 0.18, 0.2, 'triangle')); },
  mate: (t) => { tock(t, 1.2, 0.8); tone(t + 0.08, 196, 0.6, 0.25, 'sawtooth'); tone(t + 0.08, 294, 0.6, 0.18, 'sawtooth'); },
  win: (t) => { [523, 659, 784, 1046].forEach((f, i) => tone(t + i * 0.11, f, 0.5, 0.22, 'triangle')); },
  lose: (t) => { [392, 330, 262, 196].forEach((f, i) => tone(t + i * 0.16, f, 0.55, 0.2, 'triangle')); },
  draw: (t) => { tone(t, 440, 0.4, 0.2, 'triangle'); tone(t + 0.18, 440, 0.5, 0.2, 'triangle'); },
  correct: (t) => { tone(t, 880, 0.35, 0.28); tone(t + 0.09, 1320, 0.5, 0.22); },
  wrong: (t) => { tone(t, 170, 0.22, 0.22, 'square', 120); tone(t + 0.12, 140, 0.28, 0.2, 'square', 95); },
  good: (t) => { tone(t, 740, 0.18, 0.18); },
  warn: (t) => { tone(t, 330, 0.22, 0.2, 'triangle', 260); },
  hint: (t) => { tone(t, 660, 0.14, 0.18, 'triangle'); tone(t + 0.1, 880, 0.2, 0.16, 'triangle'); },
};

export function play(kind) {
  if (muted) return; unlock(); if (!ctx || ctx.state !== 'running') return;
  try { (SOUNDS[kind] || SOUNDS.move)(ctx.currentTime + 0.005); } catch {}
}
// choose a sound from SAN text, e.g. "Nxe5+", "O-O", "e8=Q#"
export function playSan(san) {
  if (!san) return play('move');
  if (san.includes('#')) return play('mate');
  if (san.includes('+')) return play('check');
  if (san.includes('=')) return play('promote');
  if (san.startsWith('O-O')) return play('castle');
  if (san.includes('x')) return play('capture');
  return play('move');
}

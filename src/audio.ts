// Day 24 — all-synth SFX: fuse hiss, launch whoosh, distance-delayed boom, crackle,
// misfire thud, and a wind bed. WebAudio only, no samples (workspace audio lessons:
// snapshot params before cancelling, cap voices, nothing here can trip a mic).
let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let bedGain: GainNode | null = null;

export function audio(): AudioContext {
  if (ctx === null) ctx = new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

export function wakeAudio(): void {
  audio();
}

function noiseBuffer(ac: AudioContext): AudioBuffer {
  if (noise === null) {
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02; // brown-ish
      d[i] = last * 3.5;
    }
  }
  return noise;
}

function whiteBuffer(ac: AudioContext): AudioBuffer {
  const b = ac.createBuffer(1, ac.sampleRate * 1, ac.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/** Fuse hiss: bandpassed white noise, slow attack, slight rise. */
export function sfxHiss(dur = 1.5): void {
  const ac = audio();
  const src = ac.createBufferSource();
  src.buffer = whiteBuffer(ac);
  src.loop = true;
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(2400, ac.currentTime);
  bp.frequency.linearRampToValueAtTime(3200, ac.currentTime + dur);
  bp.Q.value = 0.8;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.05, ac.currentTime + 0.12);
  g.gain.setValueAtTime(0.05, ac.currentTime + dur - 0.2);
  g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
  src.connect(bp).connect(g).connect(ac.destination);
  src.start();
  src.stop(ac.currentTime + dur + 0.05);
}

/** Launch whoosh: bandpass sweep up-then-down on noise. */
export function sfxWhoosh(): void {
  const ac = audio();
  const t = ac.currentTime;
  const src = ac.createBufferSource();
  src.buffer = whiteBuffer(ac);
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(300, t);
  bp.frequency.exponentialRampToValueAtTime(1400, t + 0.25);
  bp.frequency.exponentialRampToValueAtTime(500, t + 0.7);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.12, t + 0.08);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
  src.connect(bp).connect(g).connect(ac.destination);
  src.start(t);
  src.stop(t + 0.8);
}

/** Boom: sub sine glide + lowpassed noise, delayed by distance (sound is slow). */
export function sfxBoom(distM: number, size = 1): void {
  const ac = audio();
  const delay = Math.min(1.2, distM / 343);
  const t = ac.currentTime + delay;
  const sub = ac.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(64 * size, t);
  sub.frequency.exponentialRampToValueAtTime(28, t + 0.5);
  const sg = ac.createGain();
  sg.gain.setValueAtTime(0.0001, t);
  sg.gain.exponentialRampToValueAtTime(0.5 * size, t + 0.02);
  sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
  sub.connect(sg).connect(ac.destination);
  sub.start(t);
  sub.stop(t + 1);
  const src = ac.createBufferSource();
  src.buffer = whiteBuffer(ac);
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(900, t);
  lp.frequency.exponentialRampToValueAtTime(120, t + 0.6);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.3 * size, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
  src.connect(lp).connect(g).connect(ac.destination);
  src.start(t);
  src.stop(t + 0.8);
  // soft field tail: a delayed, darker echo
  const echo = ac.createBufferSource();
  echo.buffer = whiteBuffer(ac);
  const lp2 = ac.createBiquadFilter();
  lp2.type = 'lowpass';
  lp2.frequency.value = 220;
  const g2 = ac.createGain();
  const t2 = t + 0.35;
  g2.gain.setValueAtTime(0.0001, t2);
  g2.gain.exponentialRampToValueAtTime(0.08 * size, t2 + 0.05);
  g2.gain.exponentialRampToValueAtTime(0.0001, t2 + 1.1);
  echo.connect(lp2).connect(g2).connect(ac.destination);
  echo.start(t2);
  echo.stop(t2 + 1.2);
}

/** Crackle: a handful of tiny highpassed bursts decaying over ~1.2 s. */
export function sfxCrackle(distM: number): void {
  const ac = audio();
  const delay = Math.min(1.2, distM / 343);
  for (let i = 0; i < 14; i++) {
    const t = ac.currentTime + delay + i * 0.06 + Math.random() * 0.05;
    const src = ac.createBufferSource();
    src.buffer = whiteBuffer(ac);
    const hp = ac.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2500;
    const g = ac.createGain();
    const amp = 0.06 * Math.exp(-i / 6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(amp, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    src.connect(hp).connect(g).connect(ac.destination);
    src.start(t);
    src.stop(t + 0.06);
  }
}

/** Misfire thud + grey puff. */
export function sfxThud(): void {
  const ac = audio();
  const t = ac.currentTime;
  const sub = ac.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(90, t);
  sub.frequency.exponentialRampToValueAtTime(40, t + 0.25);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  sub.connect(g).connect(ac.destination);
  sub.start(t);
  sub.stop(t + 0.4);
  const src = ac.createBufferSource();
  src.buffer = whiteBuffer(ac);
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 500;
  const g2 = ac.createGain();
  g2.gain.setValueAtTime(0.0001, t);
  g2.gain.exponentialRampToValueAtTime(0.05, t + 0.05);
  g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
  src.connect(lp).connect(g2).connect(ac.destination);
  src.start(t);
  src.stop(t + 0.55);
}

/** Wind bed: looping brown noise, very low, gentle LFO. On during the show. */
export function windOn(): void {
  const ac = audio();
  if (bedGain !== null) return;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac);
  src.loop = true;
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 400;
  const g = ac.createGain();
  g.gain.value = 0.035;
  const lfo = ac.createOscillator();
  lfo.frequency.value = 0.13;
  const lfoG = ac.createGain();
  lfoG.gain.value = 0.015;
  lfo.connect(lfoG).connect(g.gain);
  src.connect(lp).connect(g).connect(ac.destination);
  src.start();
  lfo.start();
  bedGain = g;
}

export function windOff(): void {
  if (bedGain === null) return;
  bedGain.gain.value = 0;
  bedGain = null;
}
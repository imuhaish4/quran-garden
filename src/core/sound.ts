/**
 * أصوات مولدة بالكامل (لا ملفات): قطرة عند اجتياز فرع، ونقرة ورقة، ونبضتان للخطأ،
 * وخلفية هادئة من ريح وماء وطيور. صمت تام أثناء فتح الميكروفون. لا موسيقى.
 */
let ctx: AudioContext | null = null;
let enabled = true;
let ambient: { stop(): void } | null = null;

function ac(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export function setSoundEnabled(on: boolean) {
  enabled = on;
  if (!on) stopAmbient();
}

function tone(freq: number, to: number, dur: number, gain = 0.15, type: OscillatorType = "sine", delay = 0) {
  const c = ac();
  if (!c || !enabled) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const sfx = {
  drop: () => {
    tone(1400, 380, 0.22, 0.18);
    tone(900, 1500, 0.08, 0.05, "sine", 0.12);
  },
  leaf: () => tone(2200, 1700, 0.05, 0.03, "triangle"),
  error: () => {
    tone(220, 160, 0.12, 0.12, "triangle");
    tone(220, 160, 0.12, 0.12, "triangle", 0.18);
  },
};

export function vibrate(pattern: number | number[], on: boolean) {
  if (on && "vibrate" in navigator) navigator.vibrate(pattern);
}

export function startAmbient() {
  const c = ac();
  if (!c || !enabled || ambient) return;
  const len = c.sampleRate * 2;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    d[i] = last * 3;
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = 500;
  const g = c.createGain();
  g.gain.value = 0.05;
  src.connect(f).connect(g).connect(c.destination);
  src.start();
  const birds = setInterval(() => {
    if (Math.random() < 0.5) return;
    const base = 2400 + Math.random() * 1600;
    for (let k = 0; k < 2 + Math.floor(Math.random() * 3); k++) tone(base, base * 1.25, 0.07, 0.012, "sine", k * 0.11);
  }, 3500);
  ambient = {
    stop() {
      clearInterval(birds);
      g.gain.setTargetAtTime(0, c.currentTime, 0.3);
      setTimeout(() => src.stop(), 800);
    },
  };
}

export function stopAmbient() {
  ambient?.stop();
  ambient = null;
}

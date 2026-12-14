'use client';

// Projector sounds, made in the browser with the Web Audio API: no audio files to load.
// Browsers keep audio off until the page is clicked, so the host page calls unlockSound() on its first click.
let ctx: AudioContext | null = null;
const MUTE_KEY = 'poll-muted';

export const isMuted = () => localStorage.getItem(MUTE_KEY) === '1';
export const setMuted = (muted: boolean) => localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
export function unlockSound() {
  ctx ??= new AudioContext();
  void ctx.resume();
}
const ready = () => (ctx && ctx.state === 'running' && !isMuted() ? ctx : null);

// One soft note with a quick attack and a gentle fade, so nothing clicks.
function note(a: AudioContext, freq: number, at: number, length: number, volume: number, type: OscillatorType = 'sine') {
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  const t = a.currentTime + at;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(a.destination);
  osc.start(t);
  osc.stop(t + length + 0.05);
}

// A short woodblock tick for each of the last five seconds.
export function tick() {
  const a = ready();
  if (a) note(a, 1250, 0, 0.07, 0.06, 'triangle');
}

// Two bright notes when the answer is shown.
export function chime() {
  const a = ready();
  if (!a) return;
  note(a, 784, 0, 0.6, 0.12);
  note(a, 1175, 0.12, 0.8, 0.1);
}

// About two seconds of applause: lots of tiny noise claps, swelling and then fading.
export function applause(at = 0) {
  const a = ready();
  if (!a) return;
  const seconds = 2.4, rate = a.sampleRate;
  const buffer = a.createBuffer(1, Math.floor(seconds * rate), rate);
  const data = buffer.getChannelData(0);
  for (let c = 0; c < 260; c++) {
    const start = Math.floor(Math.random() * (seconds - 0.1) * rate);
    const swell = Math.sin(Math.PI * (start / data.length));   // quiet at the ends, loudest in the middle
    for (let i = 0; i < 0.03 * rate && start + i < data.length; i++) {
      data[start + i] += (Math.random() * 2 - 1) * Math.exp(-i / (0.006 * rate)) * 0.35 * swell;
    }
  }
  const source = a.createBufferSource();
  source.buffer = buffer;
  const band = a.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1800;
  band.Q.value = 0.6;
  source.connect(band).connect(a.destination);
  source.start(a.currentTime + at);
}

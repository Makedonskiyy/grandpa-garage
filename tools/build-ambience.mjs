/** Исходный синтез фоновых петель и сигналов старта. Нужен FFmpeg. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RATE = 24000;
const TAU = Math.PI * 2;

function backdrop(seconds, { wind = 0.08, hum = 0, traffic = 0 } = {}) {
  const samples = new Float32Array(seconds * RATE);
  let state = 27491;
  let slow = 0;
  let fast = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / RATE;
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const noise = state / 2 ** 31 - 1;
    slow += (noise - slow) * 0.035;
    fast += (noise - fast) * 0.15;
    const gust = 0.72 + Math.sin((TAU * t) / 8.7) * 0.13 + Math.sin((TAU * t) / 3.7) * 0.09;
    samples[i] =
      (slow * 1.5 + fast * 0.38) * wind * gust +
      slow * traffic * 0.38 +
      (Math.sin(TAU * 50 * t) * 0.36 + Math.sin(TAU * 100 * t) * 0.12) * hum;
  }
  return samples;
}

function add(samples, start, seconds, render) {
  const offset = Math.round(start * RATE);
  const length = Math.min(Math.round(seconds * RATE), samples.length - offset);
  for (let i = 0; i < length; i++) samples[offset + i] += render(i / RATE);
}

function birds(samples, phrases) {
  for (const [at, pitch, gain, count] of phrases) {
    for (let call = 0; call < count; call++) {
      const duration = 0.095 + (call % 3) * 0.027;
      const hz = pitch * (1 + (call % 3) * 0.12);
      add(samples, at + call * 0.176, duration, (t) => {
        const progress = t / duration;
        const envelope = Math.sin(Math.PI * progress) ** 1.5;
        const phase = TAU * (hz * t + 440 * t * progress) + 3.7 * Math.sin(4 * progress);
        return (Math.sin(phase) + 0.11 * Math.sin(phase * 2)) * envelope * gain;
      });
    }
  }
}

function cars(samples, events) {
  for (const [at, pitch, gain] of events) {
    add(samples, at, 4.6, (t) => {
      const phase = TAU * (pitch * t - 2.6 * t * t);
      const envelope = Math.sin((Math.PI * t) / 4.6) ** 3;
      const motor = Math.sin(phase) + 0.16 * Math.sin(phase * 2) + 0.08 * Math.sin(phase * 3);
      return motor * gain * envelope * (0.85 + 0.15 * Math.sin(TAU * 4.2 * t));
    });
  }
}

function save(group, key, samples, edgeSeconds) {
  const buffer = Buffer.alloc(samples.length * 4);
  const edge = edgeSeconds * RATE;
  for (let i = 0; i < samples.length; i++) {
    const fade = Math.min(1, i / edge, (samples.length - 1 - i) / edge);
    buffer.writeFloatLE(Math.tanh(samples[i]) * fade, i * 4);
  }
  const path = fileURLToPath(new URL(`../src/assets/audio/${group}/${key}.mp3`, import.meta.url));
  const result = spawnSync(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-y',
      '-f',
      'f32le',
      '-ar',
      String(RATE),
      '-ac',
      '1',
      '-i',
      'pipe:0',
      '-c:a',
      'libmp3lame',
      '-q:a',
      '5',
      path,
    ],
    { input: buffer, stdio: ['pipe', 'inherit', 'inherit'] },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('FFmpeg: ' + key);
}

for (const [key, seconds, mix, calls, passing] of [
  [
    'amb_coop_day',
    27,
    { wind: 0.045 },
    [
      [6.2, 1600, 0.13, 2],
      [20.6, 2350, 0.11, 3],
    ],
    [[12.2, 73, 0.08]],
  ],
  ['amb_garage_inside', 23, { wind: 0.026, hum: 0.11 }, [], [[12.8, 58, 0.034]]],
  [
    'amb_road',
    28,
    { wind: 0.14 },
    [
      [5.7, 900, 0.12, 2],
      [18.1, 1300, 0.1, 2],
    ],
    [],
  ],
  [
    'amb_bypass',
    34,
    { wind: 0.075 },
    [
      [2.2, 2100, 0.25, 3],
      [10.8, 2800, 0.18, 2],
      [18.3, 1730, 0.22, 4],
      [29.8, 2470, 0.17, 3],
    ],
    [],
  ],
  [
    'amb_town',
    31,
    { wind: 0.05, traffic: 0.12 },
    [[23, 1950, 0.078, 2]],
    [
      [1.1, 82, 0.15],
      [11.6, 69, 0.12],
      [25.4, 89, 0.1],
    ],
  ],
  [
    'amb_night',
    30,
    { wind: 0.062, traffic: 0.14 },
    [],
    [
      [3.6, 86, 0.12],
      [16.4, 64, 0.1],
      [24.8, 77, 0.07],
    ],
  ],
  [
    'amb_dawn',
    26,
    { wind: 0.034 },
    [
      [2.6, 2200, 0.17, 2],
      [12.6, 2700, 0.14, 3],
      [22.1, 1500, 0.12, 2],
    ],
    [],
  ],
]) {
  const samples = backdrop(seconds, mix);
  birds(samples, calls);
  cars(samples, passing);
  save('ambience', key, samples, 0.22);
}

for (const [key, hz, duration] of [
  ['light_beep', 675, 0.13],
  ['light_go', 965, 0.2],
  ['light_foul', 252, 0.22],
]) {
  const samples = new Float32Array(Math.round(duration * RATE));
  add(samples, 0, duration, (t) => {
    const phase = TAU * hz * t;
    const envelope = Math.min(1, t / 0.012) * Math.exp((-2.0 * t) / duration);
    return (Math.sin(phase) + 0.12 * Math.sin(phase * 2)) * envelope * 0.6;
  });
  save('race', key, samples, 0.018);
}

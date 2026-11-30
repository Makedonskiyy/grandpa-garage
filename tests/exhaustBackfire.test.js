import { expect, it, vi } from 'vitest';
import { createEngineVoice } from '../src/systems/engineVoice.js';
import { backfireSample } from '../src/systems/exhaustBackfire.js';

it('хлопок короткий, затухает и отдаёт основную энергию в низкие частоты', () => {
  const sampleRate = 48000;
  const samples = backfireSample(sampleRate);
  const energy = (hz) => {
    let re = 0;
    let im = 0;
    for (let i = 0; i < samples.length; i++) {
      const phase = (2 * Math.PI * hz * i) / sampleRate;
      re += samples[i] * Math.cos(phase);
      im += samples[i] * Math.sin(phase);
    }
    return re * re + im * im;
  };
  expect(samples.length / sampleRate).toBe(0.24);
  expect(Math.max(...samples)).toBeGreaterThan(0.4);
  expect(Math.max(...samples.map(Math.abs))).toBeLessThan(1);
  expect(Math.abs(samples.at(-1))).toBeLessThan(0.002);
  expect(energy(125)).toBeGreaterThan(energy(1200) * 100);
});

it('движок воспроизводит хлопок при сбросе и повышении передачи, без повтора накатом', () => {
  const started = [];
  const param = () => ({ setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn() });
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
  const context = {
    currentTime: 0,
    sampleRate: 48000,
    createGain: () => ({ ...node(), gain: param() }),
    createBiquadFilter: () => ({ ...node(), Q: param(), frequency: param() }),
    createOscillator: () => ({
      ...node(),
      frequency: param(),
      setPeriodicWave: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    }),
    createPeriodicWave: vi.fn(),
    createBuffer: (_channels, length) => {
      const data = new Float32Array(length);
      return { getChannelData: () => data, copyToChannel: (samples) => data.set(samples) };
    },
    createBufferSource() {
      return {
        ...node(),
        playbackRate: param(),
        start() {
          started.push(this);
        },
        stop: vi.fn(),
      };
    },
  };
  const voice = createEngineVoice(context, node(), { engine: 'engine_turbo' });
  const run = { started: true, gear: 2, rpm: 5000, shiftTimer: 0, stats: { redline: 7000 } };
  const update = (t, gas) => voice.update(Object.assign(run, { t }), { gas });

  update(0, 0);
  expect(started).toHaveLength(1); // Постоянный шум впуска.
  update(0.1, 1);
  update(0.3, 0.1);
  update(0.8, 0);
  expect(started).toHaveLength(2);

  update(1, 1);
  Object.assign(run, { gear: 3, rpm: 3400, shiftTimer: 0.12 });
  update(1.1, 1);
  update(1.12, 1);
  expect(started).toHaveLength(3);
  expect(started[2].buffer).toBe(started[1].buffer);

  run.started = false;
  update(2, 0);
  expect(started).toHaveLength(3);
  voice.stop();
});

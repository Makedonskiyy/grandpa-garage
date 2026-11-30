import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import config from '../data/config.json';
import { SFX } from '../src/config/constants.js';
import { audio } from '../src/systems/AudioManager.js';
import { getSettings, updateSettings } from '../src/systems/settings.js';
import { slider } from '../src/ui/components.js';

it('обновляет процент и сохраняет точное значение при перемещении ползунка', () => {
  // Минимальная модель DOM для проверки обработчиков нативного input.
  class Element extends EventTarget {
    children = [];
    style = new Map();

    constructor() {
      super();
      this.style.setProperty = this.style.set.bind(this.style);
    }

    setAttribute(key, value) {
      this[key] = value;
    }

    append(child) {
      this.children.push(child);
    }
  }

  const settings = getSettings();
  const storage = { setItem: vi.fn() };
  const onCommit = vi.fn();
  vi.stubGlobal('Node', Element);
  vi.stubGlobal('document', { createElement: () => new Element() });
  try {
    const control = slider(37, (music) => updateSettings({ music }, storage), {
      label: 'Музыка',
      suffix: '%',
      step: 1,
      onCommit,
    });
    const [input, output] = control.children;
    expect(input.step).toBe('1');
    expect(output.textContent).toBe('37%');
    for (const value of [38, 0, 100]) {
      input.value = String(value);
      input.dispatchEvent(new Event('input'));
      expect(output.textContent).toBe(`${value}%`);
      expect(getSettings().music).toBe(value);
      expect(JSON.parse(storage.setItem.mock.lastCall[1]).music).toBe(value);
    }
    expect(onCommit).not.toHaveBeenCalled();
    input.dispatchEvent(new Event('change'));
    expect(onCommit).toHaveBeenCalledWith(100);
  } finally {
    updateSettings(settings);
    vi.unstubAllGlobals();
  }
});

it('применяет громкость и беззвучный режим в том числе во время смены дорожек', () => {
  const settings = getSettings();
  const events = new EventEmitter();
  const sound = {
    add: () => ({
      volume: 0,
      play: vi.fn(),
      destroy: vi.fn(),
      setVolume(value) {
        this.volume = value;
      },
    }),
    play: vi.fn(),
  };
  vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  try {
    audio.init({ events, sound, cache: { audio: { exists: () => true } } });
    updateSettings({ music: 100, sfx: 100, shiftVolume: 100, muted: false });
    const step = () => events.emit('step', 0, config.audio.musicCrossfadeMs / 2);
    audio.playMusic('first');
    step();
    const first = audio.music;
    expect(first.volume).toBeCloseTo(0.5);
    audio.playMusic('second');
    step();
    expect(first.volume).toBeCloseTo(0.25);
    expect(audio.music.volume).toBeCloseTo(0.5);

    audio.playAmbience('ambient');
    updateSettings({ muted: true });
    step();
    expect(first.volume).toBe(0);
    expect(first.destroy).toHaveBeenCalledOnce();
    expect(audio.music.volume).toBe(0);
    expect(audio.amb.volume).toBe(0);
    expect(audio.playSfx(SFX.SHIFT)).toBeNull();

    updateSettings({ muted: false, music: 37, sfx: 50, shiftVolume: 25 });
    step();
    expect(audio.music.volume).toBeCloseTo(0.37);
    expect(audio.amb.volume).toBeCloseTo(0.5);
    audio.playSfx(SFX.SHIFT);
    const shiftVolume = sound.play.mock.lastCall[1].volume;
    updateSettings({ shiftVolume: 50 });
    audio.playSfx(SFX.SHIFT);
    expect(sound.play.mock.lastCall[1].volume).toBeCloseTo(shiftVolume * 2);
  } finally {
    events.emit('destroy');
    updateSettings(settings);
    vi.unstubAllGlobals();
  }
});

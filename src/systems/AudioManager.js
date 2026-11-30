/**
 * AudioManager — музыка и звуки (ТЗ 7.5).
 * Одна музыкальная дорожка за раз с плавной сменой; громкость из настроек;
 * звук начинается только после первого клика (экран «Нажмите, чтобы начать»).
 * Если файла ещё нет в кэше — молча пропускаем: каркас работает без ассетов.
 */
import { SFX } from '../config/constants.js';
import { createEngineVoice } from './engineVoice.js';
import config from '../../data/config.json';
import catalog from '../../data/sounds.json';

/** Громкость каждого звука из каталога (data/sounds.json). */
const BASE = Object.fromEntries(catalog.sounds.map((x) => [x.key, x.volume ?? 1]));
const MUSIC_LOOPS = Object.fromEntries(
  catalog.sounds.filter((x) => x.group === 'music').map((x) => [x.key, x.loop]),
);
const BUTTON_CLICKS = [SFX.CLICK, 'ui_click_2', 'ui_click_3'];

/**
 * Файлы звуков: src/assets/audio/<группа>/<ключ>.mp3. Vite кладёт в сборку только те,
 * что есть, — недостающие звуки просто не играют, без ошибок загрузки.
 */
const FILES = import.meta.glob('../assets/audio/**/*.mp3', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** Ставит все найденные звуки в очередь загрузчика (BootScene). */
export function preloadSounds(scene) {
  for (const [path, url] of Object.entries(FILES)) {
    scene.load.audio(path.split('/').pop().replace(/.mp3$/, ''), url);
  }
}
import { effectiveVolume, onSettingsChange } from './settings.js';

class AudioManager {
  constructor() {
    this.game = null;
    this.music = null;
    this.musicKey = null;
    this.amb = null;
    this.ambKey = null;
    this.fades = new Map();
    this.warned = new Set();
    this.lastClick = -1;
  }

  init(game) {
    this.game = game;
    const click = (event) => {
      const button = event.target.closest?.('button, [role="button"]');
      if (button && !button.matches(':disabled, [aria-disabled="true"], .pedal, .shift, .gcard')) {
        const cue = button.dataset.clickSfx;
        if (cue !== undefined) {
          if (cue) this.playSfx(cue);
          return;
        }
        const offset = 1 + Math.floor(Math.random() * (BUTTON_CLICKS.length - 1));
        this.lastClick = (this.lastClick + offset) % BUTTON_CLICKS.length;
        this.playSfx(BUTTON_CLICKS[this.lastClick]);
      }
    };
    document.addEventListener('click', click, true);
    const unsubscribe = onSettingsChange(() => this.applyVolume());
    game.events.once('destroy', () => {
      document.removeEventListener('click', click, true);
      unsubscribe();
    });
    game.events.on('step', (_time, delta) => this.#tickFades(delta));
  }

  #has(key) {
    const ok = this.game?.cache.audio.exists(key);
    if (!ok && !this.warned.has(key)) {
      this.warned.add(key);
      if (import.meta.env?.DEV) console.warn(`[audio] нет файла: ${key}`);
    }
    return ok;
  }

  playMusic(key) {
    if (!this.game || this.musicKey === key) return;
    const old = this.music;
    if (old) this.#fade(old, 'music', this.musicKey, 0, () => old.destroy());
    this.musicKey = key;
    this.music = null;
    if (!this.#has(key)) return;
    this.music = this.game.sound.add(key, { loop: MUSIC_LOOPS[key] ?? true, volume: 0 });
    this.music.setVolume(0);
    this.music.play();
    this.#fade(this.music, 'music', key, 1);
  }

  stopMusic() {
    if (this.music) {
      const m = this.music;
      this.#fade(m, 'music', this.musicKey, 0, () => m.destroy());
    }
    this.music = null;
    this.musicKey = null;
  }

  /** Атмосфера под сценой (петля) — отдельный канал, плавная смена; null — тишина. */
  playAmbience(key) {
    if (!this.game || this.ambKey === key) return;
    const old = this.amb;
    if (old) this.#fade(old, 'sfx', this.ambKey, 0, () => old.destroy());
    this.ambKey = key;
    this.amb = null;
    if (!key || !this.#has(key)) return;
    this.amb = this.game.sound.add(key, { loop: true, volume: 0 });
    this.amb.setVolume(0);
    this.amb.play();
    this.#fade(this.amb, 'sfx', key, 1);
  }

  playSfx(key, extra = {}) {
    if (!this.game || !this.#has(key)) return null;
    const shiftLevel = key === SFX.PADDLE || key === SFX.SHIFT ? effectiveVolume('shiftVolume') : 1;
    const volume = effectiveVolume('sfx') * shiftLevel * (BASE[key] ?? 1) * (extra.volume ?? 1);
    if (volume <= 0) return null;
    this.game.sound.play(key, { ...extra, volume });
    return true;
  }

  stopSfx(key) {
    this.game?.sound.stopByKey(key);
  }

  startEngine(build, run) {
    this.playSfx(SFX.CAR_START);
    const sound = this.game?.sound;
    if (!sound?.context || !sound.destination) return null;
    const output = sound.context.createGain();
    const applyLevel = () => {
      output.gain.value = effectiveVolume('sfx');
    };
    applyLevel();
    output.connect(sound.destination);
    let voice = createEngineVoice(sound.context, output, build);
    voice.update(run);
    const unsubscribe = onSettingsChange(applyLevel);
    return {
      update: (run, input) => voice?.update(run, input),
      stop() {
        if (!voice) return;
        unsubscribe();
        voice.stop();
        voice = null;
        output.disconnect();
      },
    };
  }

  /** Общая громкость звуков 0–1 (настройки), для петель, которые сцена ведёт сама. */
  sfxLevel() {
    return effectiveVolume('sfx');
  }

  applyVolume() {
    if (this.music && !this.fades.has(this.music))
      this.music.setVolume(effectiveVolume('music') * (BASE[this.musicKey] ?? 1));
    if (this.amb && !this.fades.has(this.amb))
      this.amb.setVolume(effectiveVolume('sfx') * (BASE[this.ambKey] ?? 1));
    for (const fade of this.fades.values()) this.#applyFade(fade);
  }

  #fade(sound, channel, key, to, onDone) {
    const from = this.fades.get(sound)?.gain ?? 1 - to;
    this.fades.set(sound, { sound, channel, key, from, to, gain: from, t: 0, onDone });
  }

  #applyFade(fade) {
    fade.sound.setVolume(fade.gain * effectiveVolume(fade.channel) * (BASE[fade.key] ?? 1));
  }

  #tickFades(delta) {
    const dur = config.audio.musicCrossfadeMs;
    for (const f of this.fades.values()) {
      f.t = Math.min(1, f.t + delta / dur);
      f.gain = f.from + (f.to - f.from) * f.t;
      this.#applyFade(f);
      if (f.t >= 1) {
        this.fades.delete(f.sound);
        f.onDone?.();
      }
    }
  }
}

export const audio = new AudioManager();

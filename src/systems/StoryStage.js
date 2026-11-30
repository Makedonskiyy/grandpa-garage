/**
 * StoryStage — сцены истории как в визуальной новелле (ТЗ 3.5, 7.5).
 *
 * Что на экране:
 *   • фон истории (Phaser) — сменяется плавным наплывом, камера медленно едет по нему
 *     (каждый новый фон — в другую сторону); поверх — атмосфера: снег на улице, пыль в луче
 *     света в гараже;
 *     у реплик без фона остаётся сцена, поверх которой идёт разговор (гараж, заезд);
 *   • персонажи (HTML) — слева и справа, по пояс; говорящий ярче, второй приглушён;
 *     плавный выход, моргание и смена кадров рта по ходу реплики;
 *     дед — старая выцветшая фотография в рамке (по ТЗ он уехал, его голос — записка);
 *   • окно реплики с именем говорящего; записка деда — бумага и почерк;
 *     дата — на чёрном экране, надпись — по центру.
 *
 * Сценарий — data/story.json: у реплики `bg` (фон), `cast` (кто слева и справа);
 * если поле не указано, остаётся как в предыдущей реплике.
 * Клик / Пробел / Enter: первое нажатие допечатывает реплику, второе — следующая.
 */
import Phaser from 'phaser';
import story from '../../data/story.json';
import config from '../../data/config.json';
import characters from '../../data/characters.json';
import storyBackgrounds from '../../data/story-backgrounds.json';
import { SFX, WORLD } from '../config/constants.js';
import { audio } from './AudioManager.js';
import { playVoice, stopVoice } from './voice.js';
import { charDelayMs } from './settings.js';
import { createLayer, isModalOpen } from '../ui/overlay.js';
import { el, clear } from '../ui/dom.js';
import { t } from './strings.js';

const cfg = config.dialog;
const byId = new Map(story.lines.map((l) => [l.id, l]));
const FRAME = Object.fromEntries(characters.frames.map((f, i) => [f, i]));
const MOUTH_MS = 90;
const MOUTH_FRAMES = [
  FRAME.talkSoft,
  FRAME.talk,
  FRAME.talkSoft,
  FRAME.idle,
  FRAME.talkSoft,
  FRAME.idle,
];
const BG_FADE_MS = 800;
const KEN_BURNS_MS = 18000;
const NOTE_OPEN_MS = 640;
const NOTE_CLOSE_MS = 360;

export function getSequenceStart(name) {
  const id = story.sequences[name];
  if (id === undefined) throw new Error(`Нет последовательности диалога: ${name}`);
  return id;
}

/** Реплики последовательности по порядку. */
export function getSequenceLines(name) {
  const lines = [];
  let id = getSequenceStart(name);
  while (id !== null) {
    const line = byId.get(id);
    lines.push(line);
    id = line.next;
  }
  return lines;
}

/**
 * Временные фоны — пока для сцены нет своего (data/story-backgrounds.json → fallback).
 * Свой фон — пиксельная картинка story_<ключ>, её собирает npm run art.
 */
const FALLBACKS = {
  black: (scene, c) =>
    c.add(scene.add.rectangle(0, 0, WORLD.width, WORLD.height, 0x000000).setOrigin(0)),
  // Гараж деда: машина под чехлом в свете лампы.
  garage_cover: (scene, c) =>
    c.add(scene.add.image(0, 0, 'bg_menu').setOrigin(0).setDisplaySize(WORLD.width, WORLD.height)),
  // Тот же гараж общим планом.
  garage_room: (scene, c) =>
    c.add(
      scene.add.image(0, 0, 'bg_garage').setOrigin(0).setDisplaySize(WORLD.width, WORLD.height),
    ),
  // Верстак со стеллажом крупнее — здесь лежит записка.
  workbench: (scene, c) => {
    c.add(
      scene.add
        .image(0, 0, 'bg_garage')
        .setOrigin(0)
        .setDisplaySize(WORLD.width * 1.8, WORLD.height * 1.8),
    );
    c.add(scene.add.rectangle(0, 0, WORLD.width, WORLD.height, 0x000000, 0.25).setOrigin(0));
  },
};

/** Текстуры частиц атмосферы — один раз на игру. */
function ensureFxTextures(scene) {
  if (scene.textures.exists('fx_snow')) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0xffffff, 1).fillRect(0, 0, 2, 2);
  g.generateTexture('fx_snow', 2, 2);
  g.clear().fillStyle(0xffffff, 1).fillRect(0, 0, 1, 1);
  g.generateTexture('fx_dust', 1, 1);
  g.destroy();
}

/**
 * Снег или пыль поверх фона; эмиттер живёт в контейнере фона и исчезает вместе с ним.
 * Второй аргумент — полоса по горизонтали в координатах мира (ambienceArea фона), например
 * проём ворот, если снаружи идёт снег, а камера в гараже.
 */
const AMBIENCE = {
  snow: (scene, [x0, x1] = [-60, WORLD.width + 20]) =>
    scene.add.particles(0, -6, 'fx_snow', {
      x: { min: x0, max: x1 },
      lifespan: 11000,
      speedY: { min: 14, max: 34 },
      speedX: { min: 2, max: 14 },
      scale: { min: 0.75, max: 1.5 },
      alpha: { min: 0.35, max: 0.85 },
      frequency: 32,
    }),
  dust: (scene, [x0, x1] = [120, 520]) =>
    scene.add.particles(0, 0, 'fx_dust', {
      x: { min: x0, max: x1 },
      y: { min: 30, max: 300 },
      lifespan: { min: 5000, max: 9000 },
      speedX: { min: -4, max: 4 },
      speedY: { min: -3, max: 2 },
      tint: 0xffe2b0,
      blendMode: 'ADD',
      alpha: { onEmit: () => 0, onUpdate: (p, k, t) => Math.sin(t * Math.PI) * 0.75 },
      frequency: 140,
    }),
};

export class StoryStage {
  /** @param {Phaser.Scene} scene */
  constructor(scene, { sceneBackground } = {}) {
    this.scene = scene;
    this.sceneBackground = sceneBackground;
    this.layer = createLayer(scene);
    this.layer.classList.add('story-layer');
    this.line = null;
    this.bgKey = undefined;
    this.panDir = 1;
    this.cast = { left: null, right: null };
    this.actors = { left: null, right: null };
    this.resolve = null;
    this.voice = null;

    this.$shade = el('div', { class: 'ui-abs story__shade' });
    this.$actors = el('div', { class: 'ui-abs story__actors' });
    this.$box = el('div', { class: 'ui-abs story__box' });
    this.$center = el('div', { class: 'ui-abs story__center' });
    this.$controls = el('div', { class: 'ui-abs story__controls' });
    // Записка деда: сложенный листок на верстаке — игрок сам его разворачивает.
    this.$note = el('div', { class: 'ui-abs story-note', hidden: true });
    this.$note.style.setProperty('--note-open-time', `${NOTE_OPEN_MS}ms`);
    this.$note.style.setProperty('--note-close-time', `${NOTE_CLOSE_MS}ms`);
    this.$note.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.$note.addEventListener('click', () => this.advance());
    this.note = null;
    this.layer.append(
      this.$shade,
      this.$actors,
      this.$box,
      this.$center,
      this.$note,
      this.$controls,
    );

    this.onPointer = () => this.advance();
    this.onKey = (e) => {
      if (
        isModalOpen() ||
        this.$controls.contains(document.activeElement) ||
        document.activeElement === this.$next ||
        this.$note.contains(document.activeElement)
      )
        return;
      if (!e.repeat && ['Space', 'Enter', 'NumpadEnter'].includes(e.code)) {
        e.preventDefault();
        this.advance();
      }
    };
    this.$box.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.advance();
    });
    scene.input.on('pointerdown', this.onPointer);
    window.addEventListener('keydown', this.onKey);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  /** Кнопка управления в правом верхнем углу сцены (например, «Пропустить»). */
  addControl(node) {
    this.$controls.append(node);
    return node;
  }

  /** Проигрывает последовательность; промис завершается после последней реплики. */
  play(sequenceName) {
    this.finish(false);
    audio.stopMusic();
    this.layer.classList.add('is-open');
    return new Promise((resolve) => {
      this.resolve = resolve;
      this.#show(getSequenceStart(sequenceName));
    });
  }

  advance() {
    if (!this.line || this.voice) return;
    if (this.note) return this.#advanceNote();
    if (this.typing) {
      this.#completeTyping();
      return;
    }
    if (this.line.kind === 'date') return;
    const next = this.line.next;
    if (next === null) this.finish();
    else this.#show(next);
  }

  /** Немедленно закрывает историю (кнопка «Пропустить»). */
  finish(callResolve = true) {
    stopVoice();
    if (this.line?.sfx) audio.stopSfx(this.line.sfx);
    this.voice = null;
    this.$next = null;
    this.#stopTyping();
    this.holdTimer?.remove();
    this.noteTimer?.remove();
    this.line = null;
    this.note = null;
    this.$note.hidden = true;
    this.layer.classList.remove('is-open');
    for (const side of ['left', 'right']) this.#setActor(side, null);
    // После истории — снова атмосфера самой сцены.
    if (this.bgKey !== undefined) audio.playAmbience(this.scene.ambience ?? null);
    this.bg?.destroy();
    this.bg = null;
    this.bgKey = undefined;
    clear(this.$box);
    clear(this.$center);
    this.boxLook = null;
    const r = this.resolve;
    this.resolve = null;
    if (callResolve) r?.();
  }

  destroy() {
    this.finish(false);
    this.scene.input?.off('pointerdown', this.onPointer);
    window.removeEventListener('keydown', this.onKey);
    this.layer.remove();
  }

  // ---------- Реплика ----------

  #show(id) {
    stopVoice();
    if (this.line?.sfx) audio.stopSfx(this.line.sfx);
    const line = byId.get(id);
    if (!line) throw new Error(`Нет реплики ${id}`);
    this.line = line;
    if (line.kind === 'note') return this.#openNoteGroup(line);
    if (line.bg === 'workbench') this.#showFoldedNote(false);
    else this.$note.hidden = true;
    audio.playSfx(SFX.DLG_NEXT, { volume: 0.6 });
    if (line.sfx) audio.playSfx(line.sfx);
    if (line.bg !== undefined) this.#setBackground(line.bg);
    if (line.cast) {
      for (const side of ['left', 'right']) {
        if (side in line.cast) this.#setActor(side, line.cast[side]);
      }
    }
    this.#focus(line.who);
    this.layer.dataset.kind = line.kind;
    this.#layout(line);
    this.#speak(line);
    this.#startTyping();
  }

  #speak(line) {
    this.voice = playVoice(`story-${line.id}`, () => {
      this.voice = null;
      this.#completeTyping();
    });
  }

  #updateAdvance() {
    if (this.note?.phase === 'open') {
      const button = this.$note.querySelector('.story-note__hint');
      button.hidden = this.typing;
      button.textContent = t(
        this.note.shown === this.note.lines.length ? 'story.noteClose' : 'story.noteNext',
      );
    }
    if (!this.$next) return;
    this.$next.hidden = this.typing;
    this.$next.textContent = t(this.line.next === null ? 'story.finish' : 'story.next');
  }

  // ---------- Записка ----------

  /**
   * Подряд идущие реплики-записки — один листок. Сначала он лежит сложенным на верстаке
   * (фон остаётся прежним), по клику разворачивается; каждый следующий клик дописывает
   * строку почерком деда, после последней листок складывается и история идёт дальше.
   */
  #openNoteGroup(first) {
    const lines = [];
    for (let l = first; l && l.kind === 'note'; l = byId.get(l.next)) lines.push(l);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.note = { lines, shown: 0, phase: 'folded', reducedMotion };
    this.#stopTyping();
    this.$next = null;
    clear(this.$box);
    this.$box.className = 'ui-abs story__box is-hidden';
    this.layer.dataset.kind = 'note';
    this.#showFoldedNote(true);
    audio.playSfx(SFX.NOTE_APPEAR, { volume: 0.7 });
  }

  #showFoldedNote(interactive) {
    this.$note.className = `ui-abs story-note is-folded${interactive ? ' is-interactive' : ''}`;
    this.$note.hidden = false;
    clear(this.$note).append(
      el(
        interactive ? 'button' : 'div',
        {
          class: 'story-note__folded',
          type: interactive ? 'button' : undefined,
          'aria-label': interactive ? t('story.noteOpen') : undefined,
        },
        el('span', { class: 'story-note__seal', text: t('story.noteFrom') }),
      ),
    );
    if (interactive)
      this.$note.append(el('div', { class: 'story-note__hint', text: t('story.noteOpen') }));
  }

  #advanceNote() {
    const n = this.note;
    if (n.phase === 'folded') {
      n.phase = 'opening';
      this.$note.className = 'ui-abs story-note is-open is-interactive';
      this.$paper = el('div', { class: 'story-note__paper' });
      clear(this.$note).append(
        el('div', { class: 'story-note__reading' }, [
          this.$paper,
          el('div', { class: 'story-note__lift', 'aria-hidden': 'true' }, [
            el('span', { class: 'story-note__seal', text: t('story.noteFrom') }),
          ]),
        ]),
        el('button', { class: 'story-note__hint', type: 'button', text: t('story.noteNext') }),
      );
      const unfold = () => audio.playSfx(SFX.NOTE_UNFOLD);
      this.noteTimer = this.scene.time.delayedCall(n.reducedMotion ? 0 : NOTE_OPEN_MS, () => {
        n.phase = 'open';
        this.$note.classList.add('is-reading');
        this.#noteLine();
      });
      if (n.reducedMotion) unfold();
      else this.holdTimer = this.scene.time.delayedCall(NOTE_OPEN_MS * 0.27, unfold);
      return;
    }
    if (this.typing) return this.#completeTyping();
    if (n.phase === 'open' && n.shown < n.lines.length) return this.#noteLine();
    if (n.phase === 'open') {
      stopVoice();
      n.phase = 'closing';
      this.$note.classList.add('is-closing');
      audio.playSfx(SFX.NOTE_FOLD);
      const next = n.lines[n.lines.length - 1].next;
      this.noteTimer = this.scene.time.delayedCall(n.reducedMotion ? 0 : NOTE_CLOSE_MS, () => {
        this.note = null;
        this.$note.hidden = true;
        if (next === null) this.finish();
        else this.#show(next);
      });
    }
  }

  #noteLine() {
    const n = this.note;
    const line = n.lines[n.shown];
    n.shown += 1;
    this.line = line;
    if (line.cast)
      for (const side of ['left', 'right'])
        if (side in line.cast) this.#setActor(side, line.cast[side]);
    this.$text = el('p', { class: 'story-note__line' });
    this.$paper.append(this.$text);
    this.#speak(line);
    this.#startTyping();
    audio.playSfx(SFX.NOTE_WRITE, { volume: 0.6 });
  }

  #layout(line) {
    clear(this.$box);
    clear(this.$center);
    this.$text = el('div', { class: 'story__text' });
    const copy = el('div', { class: 'story__copy' }, [
      el('div', {
        class: 'story__text story__text--measure',
        'aria-hidden': 'true',
        text: line.text,
      }),
      this.$text,
    ]);
    this.$next =
      line.kind === 'date'
        ? null
        : el('button', {
            type: 'button',
            class: 'story__next',
            'data-click-sfx': '',
            onpointerdown: (e) => e.stopPropagation(),
            onclick: () => this.advance(),
          });
    if (line.kind === 'date' || line.kind === 'caption') {
      this.$center.append(el('div', { class: `story__${line.kind}` }, [copy, this.$next]));
      return;
    }
    const speaker = story.speakers[line.who];
    const side = this.#sideOf(line.who) ?? 'left';
    const look = `${side}:${line.kind}`;
    this.$box.className = `ui-abs story__box story__box--${side}${line.kind === 'note' ? ' is-note' : ''}`;
    if (look !== this.boxLook) {
      // Другой говорящий или вид реплики — окно въезжает заново.
      this.$box.style.animation = 'none';
      void this.$box.offsetWidth;
      this.$box.style.animation = '';
      this.boxLook = look;
    }
    this.$box.append(
      el('div', {
        class: 'story__name',
        text: line.kind === 'note' ? (speaker.noteTitle ?? speaker.name) : speaker.name,
      }),
      copy,
      this.$next,
    );
  }

  // ---------- Фон ----------

  /** Как нарисовать фон: своя картинка, иначе временный фон, иначе null — поверх сцены. */
  #resolveBackground(key) {
    if (key === null) return null;
    const own = `story_${key}`;
    if (this.scene.textures.exists(own)) {
      return (scene, c) => c.add(scene.add.image(0, 0, own).setOrigin(0));
    }
    const def = storyBackgrounds.backgrounds[key];
    if (!def) throw new Error(`Нет фона истории: ${key}`);
    return def.fallback === null ? null : FALLBACKS[def.fallback];
  }

  #setBackground(key) {
    if (key === this.bgKey) return;
    this.bgKey = key;
    this.layer.classList.toggle('has-workbench', key === 'workbench');
    // Атмосфера фона (птицы, ветер, гул лампы) — из data/story-backgrounds.json.
    const sound = storyBackgrounds.backgrounds[key]?.sound;
    if (sound) audio.playAmbience(sound);
    const old = this.bg;
    const staged = key !== null && key === this.sceneBackground;
    const draw = staged ? null : this.#resolveBackground(key);
    if (draw === null) {
      // Без своего фона: разговор поверх сцены, сцена приглушена.
      this.bg = null;
      this.$shade.classList.toggle('is-on', !staged);
    } else {
      this.$shade.classList.remove('is-on');
      const c = this.scene.add.container(0, 0).setDepth(900).setAlpha(0);
      const art = this.scene.add.container(0, 0);
      draw(this.scene, art);
      c.add(art);
      const { ambience, ambienceArea } = storyBackgrounds.backgrounds[key] ?? {};
      if (ambience) {
        ensureFxTextures(this.scene);
        const fx = AMBIENCE[ambience](this.scene, ambienceArea);
        fx.fastForward(8000); // снег уже идёт, а не начинается с верхнего края
        c.add(fx);
      }
      this.bg = c;
      this.scene.tweens.add({ targets: c, alpha: 1, duration: BG_FADE_MS, ease: 'Sine.easeOut' });
      // Камера медленно наезжает и едет вбок — каждый новый фон в другую сторону.
      if (key !== 'workbench') this.#panBackground(art);
    }
    if (old) {
      this.scene.tweens.add({
        targets: old,
        alpha: 0,
        duration: BG_FADE_MS,
        delay: draw === null ? 0 : BG_FADE_MS / 2,
        onComplete: () => old.destroy(),
      });
    }
  }

  #panBackground(art) {
    const dir = (this.panDir = -this.panDir);
    const pan = { t: 0 };
    const place = () => {
      const scale = 1.08 - 0.05 * pan.t;
      const drift = (pan.t - 0.5) * 0.04 * dir;
      art.setScale(scale);
      art.x = -((scale - 1) * WORLD.width) / 2 + drift * WORLD.width;
      art.y = -((scale - 1) * WORLD.height) / 2;
    };
    place();
    this.scene.tweens.add({
      targets: pan,
      t: 1,
      duration: KEN_BURNS_MS,
      ease: 'Sine.easeOut',
      onUpdate: place,
    });
  }

  // ---------- Персонажи ----------

  #sideOf(who) {
    if (this.cast.left === who) return 'left';
    if (this.cast.right === who) return 'right';
    return null;
  }

  #setActor(side, id) {
    if (this.cast[side] === id) return;
    const prev = this.actors[side];
    if (prev) {
      prev.root.classList.add('is-leaving');
      clearInterval(prev.blink);
      clearTimeout(prev.blinkReset);
      setTimeout(() => prev.root.remove(), 400);
    }
    this.cast[side] = id;
    this.actors[side] = null;
    if (!id) return;

    const sprite = el('div', {
      class: 'story__sprite',
      style: {
        backgroundImage: `url(assets/images/characters/${id}.png)`,
        backgroundSize: `${characters.frames.length * 100}% 100%`,
      },
    });
    const isPhoto = story.speakers[id]?.photo === true;
    // Корень — выход на сцену, тело — фокус говорящего, спрайт — кадры лица.
    const body = el(
      'div',
      { class: 'story__body' },
      isPhoto ? el('div', { class: 'story__photo' }, sprite) : sprite,
    );
    const root = el(
      'div',
      { class: `story__actor story__actor--${side}${isPhoto ? ' is-photo' : ''}` },
      body,
    );
    this.$actors.append(root);
    // Выход на сцену: со своей стороны, после кадра — чтобы сработал переход.
    requestAnimationFrame(() => root.classList.add('is-in'));
    const actor = { id, root, sprite, frame: FRAME.idle, isPhoto };
    // Моргание раз в несколько секунд.
    if (!isPhoto)
      actor.blink = setInterval(
        () => {
          if (actor.talking) return;
          this.#frame(actor, FRAME.blink);
          actor.blinkReset = setTimeout(() => {
            if (!actor.talking) this.#frame(actor, FRAME.idle);
          }, 130);
        },
        2800 + Math.random() * 2400,
      );
    this.actors[side] = actor;
  }

  #focus(who) {
    for (const side of ['left', 'right']) {
      const a = this.actors[side];
      if (!a) continue;
      a.root.classList.toggle('is-listening', a.id !== who);
    }
  }

  #frame(actor, index) {
    if (actor.frame === index) return;
    actor.frame = index;
    actor.sprite.style.backgroundPositionX = `${(index / (characters.frames.length - 1)) * 100}%`;
  }

  #speaker() {
    const side = this.#sideOf(this.line?.who);
    return side ? this.actors[side] : null;
  }

  // ---------- Печать ----------

  #startTyping() {
    this.typing = true;
    this.#updateAdvance();
    this.shown = 0;
    const actor = this.#speaker();
    if (actor && !actor.isPhoto && this.line.kind === 'speech') {
      actor.talking = true;
      let tick = 0;
      this.mouth = setInterval(() => {
        const voice = this.voice;
        if (voice && (voice.paused || voice.readyState < 2)) {
          this.#frame(actor, FRAME.idle);
          return;
        }
        const beat = voice ? Math.floor((voice.currentTime * 1000) / MOUTH_MS) : tick++;
        this.#frame(actor, MOUTH_FRAMES[beat % MOUTH_FRAMES.length]);
      }, MOUTH_MS);
    }
    // Скорость печати — из настроек; «Сразу» — реплика появляется целиком.
    const delay = charDelayMs();
    if (this.voice) {
      const voice = this.voice;
      const text = this.line.text;
      if (!delay) this.$text.textContent = text;
      else
        this.timer = this.scene.time.addEvent({
          delay: 30,
          loop: true,
          callback: () => {
            // Плеер служит часами и при загрузке записи, и при изменении её скорости.
            if (!(voice.duration > 0)) return;
            const shown = Math.min(
              text.length,
              Math.floor((voice.currentTime / voice.duration) * text.length),
            );
            if (shown === this.shown) return;
            this.shown = shown;
            this.$text.textContent = text.slice(0, shown);
          },
        });
      return;
    }
    if (!delay) {
      this.#completeTyping();
      return;
    }
    let lastTick = -Infinity;
    this.timer = this.scene.time.addEvent({
      delay,
      loop: true,
      callback: () => {
        this.shown += 1;
        this.$text.textContent = this.line.text.slice(0, this.shown);
        const now = this.scene.time.now;
        if (!this.note && this.shown % cfg.clickEveryChars === 0 && now - lastTick >= 120) {
          audio.playSfx(SFX.TYPE, { volume: 0.5, rate: 1.5 });
          lastTick = now;
        }
        if (this.shown >= this.line.text.length) this.#completeTyping();
      },
    });
  }

  #stopMouth() {
    clearInterval(this.mouth);
    this.mouth = null;
    for (const a of Object.values(this.actors)) {
      if (!a) continue;
      a.talking = false;
      this.#frame(a, FRAME.idle);
    }
  }

  #stopTyping() {
    this.timer?.remove();
    this.timer = null;
    this.typing = false;
    this.#stopMouth();
  }

  #completeTyping() {
    this.#stopTyping();
    this.$text.textContent = this.line.text;
    this.#updateAdvance();
    if (this.line.kind === 'date') {
      this.holdTimer = this.scene.time.delayedCall(cfg.dateHoldMs, () => this.#afterDate());
    }
  }

  #afterDate() {
    const next = this.line?.next ?? null;
    if (next === null) this.finish();
    else this.#show(next);
  }
}

import { BaseScene } from './BaseScene.js';
import { SCENES, SFX, AMB, config } from '../config/constants.js';
import { StoryStage } from '../systems/StoryStage.js';
import { audio } from '../systems/AudioManager.js';
import { formatSeconds, getTest } from '../systems/simulate.js';
import { gameState } from '../gameState.js';
import { el } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { webButton } from '../ui/components.js';
import { tidy } from '../ui/RunOverlay.js';
import { t } from '../systems/strings.js';
import { drawGarageRoom, placeGarageCar } from './garageBackdrop.js';

// Машина слева на бетонном полу, итог — справа.
const STAGE = { carX: 172, groundY: config.garage.groundY, scale: 1 };

/** Провал из-за езды: сборка годится, нужно проехать иначе. */
const DRIVING = ['driving', 'rough', 'jump', 'short', 'tireBurst', 'impactTire', 'engineImpact'];
/** Какая часть сборки виновата: значок и название вкладки гаража. */
const BUILD_FIX = {
  traction: { icon: 'tires', slot: 'wheels' },
  overshoot: { icon: 'tires', slot: 'wheels' },
  power: { icon: 'engine', slot: 'engine' },
  slow: { icon: 'engine', slot: 'engine' },
  incomplete: { icon: 'service', slot: 'garage' },
};

/**
 * Разбор заезда (ТЗ 3.10): почему не вышло — одной фразой, что делать — по шагам
 * (езда или какая деталь), и цифры заезда наглядно. Главная кнопка — по причине:
 * дело в езде — «Попробовать снова», в сборке — «В гараж».
 */
export class ResultScene extends BaseScene {
  constructor() {
    super(SCENES.RESULT);
  }

  async create() {
    this.enter();
    this.ambience = AMB.GARAGE;
    audio.playAmbience(this.ambience);
    this.car = null;
    const r = gameState.lastResult;
    if (!r) {
      this.goTo(SCENES.MENU);
      return;
    }
    const test = getTest(r.map ?? r.testId);

    drawGarageRoom(this, { lampX: STAGE.carX, groundY: STAGE.groundY });
    ({ car: this.car } = placeGarageCar(this, {
      x: STAGE.carX,
      groundY: STAGE.groundY,
      scale: STAGE.scale,
    }));

    // Поражение в заезде: сначала реплика Палыча (20), потом итог.
    if (!r.ok && r.testId === 'race') {
      await new StoryStage(this).play('raceLose');
      if (!this.scene.isActive()) return;
    }

    const driving = !r.ok && DRIVING.includes(r.reasonKey);
    const retryScene = r.testId === 'race' ? SCENES.RACE : SCENES.TRIAL;
    const retry = () => this.goTo(retryScene, r.testId === 'race' ? { retry: true } : undefined);
    const garage = () => this.goTo(SCENES.GARAGE);
    const next = r.testId === 'trial' ? SCENES.PALYCH : SCENES.ENDING;

    let actions;
    if (r.ok) {
      actions = [
        webButton(t('result.next'), () => this.goTo(next), { variant: 'primary', icon: 'play' }),
      ];
    } else if (driving) {
      actions = [
        webButton(t('result.retry'), retry, { variant: 'primary', icon: 'retry' }),
        webButton(t('result.toGarage'), garage, { icon: 'garage' }),
      ];
    } else {
      actions = [
        webButton(t('result.rebuild'), garage, { variant: 'primary', icon: 'tuning' }),
        webButton(t('result.retry'), retry, { icon: 'retry' }),
      ];
    }

    this.ui.append(
      el('section', { class: `ui-abs surface result-panel ${r.ok ? 'is-ok' : 'is-bad'}` }, [
        el('div', { class: 'rp-head' }, [
          el('div', { class: 'rp-badge', 'aria-hidden': 'true' }, [icon(r.ok ? 'check' : 'close')]),
          el('div', { class: 'rp-head__text' }, [
            el('div', { class: 'result-panel__eyebrow', text: test.map?.name ?? test.name }),
            el('h1', { class: 'rp-title', text: r.ok ? t('result.success') : t('result.fail') }),
          ]),
        ]),
        r.reason ? el('p', { class: 'rp-reason', text: tidy(r.reason) }) : null,
        r.ok ? null : this.#steps(r, test, driving),
        el('h2', { class: 'rp-section', text: t('result.numbers') }),
        el('div', { class: 'rp-metrics' }, this.#metrics(r, test)),
        el('div', { class: 'result-panel__actions rp-actions' }, [
          ...actions,
          el('button', {
            class: 'rp-link',
            type: 'button',
            text: t('result.toMenu'),
            onclick: () => this.goTo(SCENES.MENU),
          }),
        ]),
      ]),
    );
    audio.playSfx(r.ok ? SFX.SUCCESS : SFX.FAIL);
  }

  /** «Что делать»: 1–2 шага со значками — езда или деталь, плюс хрупкая деталь. */
  #steps(r, test, driving) {
    const steps = [];
    const weakest = r.stats?.weakestPart;
    const durOk = (r.stats?.durability ?? 0) >= test.minDurability;
    if (driving) {
      steps.push({
        icon: r.reasonKey === 'jump' ? 'timer' : 'speed',
        title: t(`result.fix.${r.reasonKey}`),
        text: r.hint,
      });
      if (!['jump', 'tireBurst', 'impactTire', 'engineImpact'].includes(r.reasonKey))
        steps.push({
          icon: 'check',
          title: t('result.fix.buildOk'),
          text: t('result.fix.buildOkText'),
        });
    } else if (r.reasonKey === 'broken') {
      steps.push({
        icon: weakest?.slot ?? 'durability',
        title: t('result.fix.broken', { part: weakest?.name ?? '' }),
        text: r.hint,
      });
    } else {
      const fix = BUILD_FIX[r.reasonKey] ?? { icon: 'service', slot: 'garage' };
      steps.push({
        icon: fix.icon,
        title: t(`result.fix.tab.${fix.slot}`),
        text: r.hint ?? t('result.fix.generic'),
      });
    }
    // Не хватает прочности — отдельный шаг, даже если провал из-за другого.
    if (!durOk && r.reasonKey !== 'broken' && weakest) {
      steps.push({
        icon: 'durability',
        title: t('result.fix.durability', { have: r.stats.durability, min: test.minDurability }),
        text: t('result.fix.durabilityText', { part: weakest.name }),
      });
    }
    return el('div', { class: 'rp-steps' }, [
      el('h2', { class: 'rp-section', text: t('result.whatToDo') }),
      ...steps.map((s) =>
        el('div', { class: 'rstep' }, [
          el('div', { class: 'rstep__icon', 'aria-hidden': 'true' }, [icon(s.icon)]),
          el('div', { class: 'rstep__body' }, [
            el('div', { class: 'rstep__title', text: tidy(s.title) }),
            s.text ? el('div', { class: 'rstep__text', text: tidy(s.text) }) : null,
          ]),
        ]),
      ),
    ]);
  }

  /** Цифры заезда в общей сетке. */
  #metrics(r, test) {
    const d = r.details;
    const tiles = [];
    const tile = (label, value, tone = '') =>
      el('div', { class: `rmetric ${tone}` }, [
        el('div', { class: 'rmetric__label', text: label }),
        el('div', { class: 'rmetric__value', text: tidy(value) }),
      ]);
    const sec = t('garage.units.sec');
    if (r.testId === 'race' && d) {
      tiles.push(
        tile(t('result.time'), `${formatSeconds(d.time)} ${sec}`),
        tile(t('result.rival'), `${formatSeconds(d.rivalTime)} ${sec}`),
        tile(t('result.diffLabel'), d.diffText, r.ok ? 'is-ok' : 'is-bad'),
        tile(t('result.topSpeed'), `${Math.round(d.topSpeedKmh)} ${t('race.kmh')}`),
      );
      if (d.spin > 0.3)
        tiles.push(
          tile(
            t('result.spin'),
            t('result.secValue', { v: d.spin.toFixed(1).replace('.', ',') }),
            d.spin > 1 ? 'is-bad' : '',
          ),
        );
      if (d.limiter > 0.3)
        tiles.push(
          tile(
            t('result.limiter'),
            t('result.secValue', { v: d.limiter.toFixed(1).replace('.', ',') }),
            d.limiter > 0.8 ? 'is-bad' : '',
          ),
        );
    } else if (d) {
      tiles.push(
        tile(
          t('result.distance'),
          t('result.distanceValue', { have: Math.round(d.distance), total: d.length }),
        ),
      );
      const left = Math.max(0, 1 - d.damage / d.capacity);
      tiles.push(
        tile(t('result.bodyLeft'), `${Math.round(left * 100)}%`, left > 0.35 ? '' : 'is-bad'),
        tile(t('result.topSpeed'), `${Math.round(d.topSpeedKmh)} ${t('race.kmh')}`),
      );
    }
    const have = r.stats.durability;
    const min = test.minDurability;
    const ok = have >= min;
    tiles.push(
      tile(t('result.durability'), t('result.durabilityValue', { have, min }), ok ? '' : 'is-bad'),
    );
    return tiles;
  }

  update(_time, delta) {
    if (!this.car) return;
    this.car.step(delta / 1000);
  }
}

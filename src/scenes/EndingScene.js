import partsData from '../../data/parts.json';
import { BaseScene } from './BaseScene.js';
import { SCENES, MUSIC, AMB, config } from '../config/constants.js';
import { drawGarageRoom, placeGarageCar } from './garageBackdrop.js';
import { StoryStage } from '../systems/StoryStage.js';
import { audio } from '../systems/AudioManager.js';
import { formatSeconds, getPart } from '../systems/simulate.js';
import { gameState } from '../gameState.js';
import { el } from '../ui/dom.js';
import { webButton } from '../ui/components.js';
import { t } from '../systems/strings.js';

// Победившая машина между заголовком и действиями.
const STAGE = { carX: 320, groundY: config.garage.groundY, scale: 1.3 };

/** Победившая машина, итог заезда и переход к титрам. */
export class EndingScene extends BaseScene {
  constructor() {
    super(SCENES.ENDING);
  }

  async create() {
    this.enter();
    this.ambience = AMB.DAWN;
    audio.playAmbience(this.ambience);
    drawGarageRoom(this, { lampX: STAGE.carX, groundY: STAGE.groundY });
    ({ car: this.car } = placeGarageCar(this, {
      x: STAGE.carX,
      groundY: STAGE.groundY,
      scale: STAGE.scale,
    }));

    await new StoryStage(this).play('ending');
    if (!this.scene.isActive()) return;
    audio.playMusic(MUSIC.ENDING);

    const win = gameState.winningResult;
    const parts = partsData.slots.map((s) => getPart(gameState.build[s.id])?.name).filter(Boolean);
    const stat = (label, value) =>
      el('div', {}, [
        el('div', { class: 'ending-stat__label', text: label }),
        el('div', { class: 'ending-stat__value', text: value }),
      ]);

    this.ui.append(
      el('header', { class: 'ui-abs ending-panel__header' }, [
        el('h1', { class: 'ending-panel__title', text: t('ending.title') }),
        el('div', { class: 'ending-panel__summary' }, [
          stat(
            t('ending.timeLabel'),
            win?.details?.time
              ? `${formatSeconds(win.details.time)} ${t('garage.units.sec')}`
              : '—',
          ),
          stat(t('ending.attemptsLabel'), t('ending.attemptsValue', gameState.attempts)),
        ]),
      ]),
      el('section', { class: 'ui-abs surface ending-panel' }, [
        el('div', { class: 'ending-panel__actions' }, [
          webButton(t('ending.credits'), () => this.goTo(SCENES.CREDITS), {
            variant: 'primary',
            icon: 'credits',
          }),
          webButton(t('ending.toGarage'), () => this.goTo(SCENES.GARAGE), { icon: 'garage' }),
        ]),
        el('details', { class: 'ending-panel__build' }, [
          el('summary', { text: t('ending.partsLabel') }),
          el(
            'ul',
            {},
            parts.map((name) => el('li', { text: name })),
          ),
        ]),
      ]),
    );
  }

  update(_time, delta) {
    if (!this.car) return;
    this.car.step(delta / 1000);
  }
}

import { BaseScene } from './BaseScene.js';
import { SCENES, MUSIC, AMB, WORLD } from '../config/constants.js';
import { buildCar } from '../systems/buildCar.js';
import { buildRivalCar, coupeLength } from '../systems/palychCar.js';
import { StoryStage } from '../systems/StoryStage.js';
import { audio } from '../systems/AudioManager.js';
import { gameState } from '../gameState.js';

const YARD = 'palych_arrival';
const GROUND = 278;
const SKYLINE_SCALE = 1.53;
// Замер от бампера до бампера у непрозрачной части car_base, без полей текстуры.
const SKYLINE_FRONT = 136;
const rivalHalfWidth = (coupeLength * SKYLINE_SCALE) / 2;
const CENTER_X = WORLD.width / 2;
const BUMPER_GAP = 48;

/**
 * Сцена знакомства с Палычем у ворот гаража №7.
 */
export class PalychScene extends BaseScene {
  constructor() {
    super(SCENES.PALYCH);
  }

  async create() {
    this.enter();
    audio.playMusic(MUSIC.GARAGE);
    this.ambience = AMB.COOP;
    audio.playAmbience(this.ambience);
    this.add.image(0, 0, `story_${YARD}`).setOrigin(0);

    this.player = buildCar(this, gameState.build, gameState.cosmetics, {
      x: CENTER_X - BUMPER_GAP / 2 - SKYLINE_FRONT * SKYLINE_SCALE,
      y: GROUND,
      scale: SKYLINE_SCALE,
      dirty: gameState.car.dirty,
    });
    const rival = buildRivalCar(this, {
      x: WORLD.width + rivalHalfWidth + 8,
      y: GROUND,
      scale: SKYLINE_SCALE,
    });
    rival.scaleX = -SKYLINE_SCALE;
    let previousX = rival.x;
    await new Promise((resolve) =>
      this.tweens.add({
        targets: rival,
        x: CENTER_X + BUMPER_GAP / 2 + rivalHalfWidth,
        duration: 2200,
        ease: 'Cubic.easeOut',
        onUpdate: () => {
          rival.stepDistance(
            this.game.loop.delta / 1000,
            (previousX - rival.x) / ((SKYLINE_SCALE * coupeLength) / 4.515),
          );
          previousX = rival.x;
        },
        onComplete: resolve,
      }),
    );

    await new StoryStage(this, { sceneBackground: YARD }).play('palych');
    gameState.flags.palychMet = true;
    this.goTo(SCENES.GARAGE);
  }

  update(_time, delta) {
    this.player?.step(delta / 1000);
  }
}

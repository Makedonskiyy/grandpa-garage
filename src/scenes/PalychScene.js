import { BaseScene } from './BaseScene.js';
import { SCENES, AMB, WORLD } from '../config/constants.js';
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
    this.parkedRival = null;
    audio.stopMusic();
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
    const arrival = { progress: 0 };
    const duration = 2.8;
    const stopX = CENTER_X + BUMPER_GAP / 2 + rival.front;
    const travel = rival.x - stopX;
    const metersPerUnit = 4.515 / (SKYLINE_SCALE * coupeLength);
    let previousX = rival.x;
    await new Promise((resolve) =>
      this.tweens.add({
        targets: arrival,
        progress: 1,
        duration: duration * 1000,
        onUpdate: () => {
          const t = arrival.progress;
          // Положение и его вторая производная. Ускорение равно нулю на обоих концах.
          const distance = t ** 3 * (10 + t * (-15 + 6 * t));
          const accel = (travel * metersPerUnit * 60 * t * (1 - t) * (1 - 2 * t)) / duration ** 2;
          rival.x = stopX + travel * (1 - distance);
          rival.stepDistance(
            this.game.loop.delta / 1000,
            (previousX - rival.x) * metersPerUnit,
            accel,
          );
          previousX = rival.x;
        },
        onComplete: () => {
          this.parkedRival = rival;
          resolve();
        },
      }),
    );

    await new StoryStage(this, { sceneBackground: YARD }).play('palych');
    gameState.flags.palychMet = true;
    this.goTo(SCENES.GARAGE);
  }

  update(_time, delta) {
    this.player?.step(delta / 1000);
    this.parkedRival?.stepDistance(delta / 1000, 0, 0);
  }
}

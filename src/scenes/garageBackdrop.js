/**
 * Комната гаража: пиксельный фон из фото (bg_garage, собирает tools/build-garage-bg.mjs) —
 * кирпичная стена и бетонный пол. Общая для тюнинга, результата и финала.
 */
import Phaser from 'phaser';
import { WORLD } from '../config/constants.js';
import { buildCar } from '../systems/buildCar.js';
import { gameState } from '../gameState.js';

const LIGHT = 0xfff1d0; // холодно-тёплый свет люминесцентной лампы

/** Фон гаража, приглушение к краям и мягкий свет на полу. */
export function drawGarageRoom(scene, { lampX, groundY, ceilingShade = 0 }) {
  const { width, height } = WORLD;
  scene.add.image(0, 0, 'bg_garage').setOrigin(0).setDisplaySize(width, height);

  const shade = scene.add.graphics();
  shade.fillStyle(0x17110e, 0.12).fillRect(0, 0, width, height);
  if (ceilingShade) {
    const dark = 0x120e0b;
    shade.fillGradientStyle(dark, dark, dark, dark, ceilingShade, ceilingShade, 0, 0);
    shade.fillRect(0, 0, width, 136);
  }
  const edge = 150;
  shade.fillGradientStyle(0x000000, 0x000000, 0x000000, 0x000000, 0.6, 0, 0.6, 0);
  shade.fillRect(0, 0, edge, height);
  shade.fillGradientStyle(0x000000, 0x000000, 0x000000, 0x000000, 0, 0.6, 0, 0.6);
  shade.fillRect(width - edge, 0, edge, height);

  const light = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
  // Пятно света на полу вокруг машины (тень машины лежит поверх).
  for (const [w, h, a] of [
    [420, 30, 0.05],
    [320, 20, 0.06],
    [220, 12, 0.07],
  ])
    light.fillStyle(LIGHT, a).fillEllipse(lampX, groundY + 2, w, h);
}

/**
 * Машина игрока в гараже. Пол бетонный и матовый — без отражения, только тень машины.
 * @returns {{ car: import('../systems/CarRig.js').CarRig, reflection: null }}
 */
export function placeGarageCar(scene, { x, groundY, scale = 1 }) {
  const car = buildCar(scene, gameState.build, gameState.cosmetics, {
    x,
    y: groundY,
    dirty: gameState.car.dirty,
    scale,
  });
  return { car, reflection: null };
}

/**
 * buildCar — единая точка сборки машины игрока для всех сцен (ТЗ 5.2).
 * Сама машина — CarRig (пиксельные слои из tools/build-car.mjs + физика показа).
 */
import { CarRig } from './CarRig.js';

/**
 * @param {Phaser.Scene} scene
 * @param {object} build сборка из gameState
 * @param {object} looks косметика из gameState
 * @param {{ x?: number, y?: number, scale?: number, night?: boolean, dirty?: boolean | 'dust' }} [opts]
 * @returns {CarRig}
 */
export function buildCar(scene, build, looks, opts = {}) {
  return new CarRig(scene, opts.x ?? 0, opts.y ?? 0, {
    build,
    looks,
    dirty: opts.dirty,
    night: opts.night,
    scale: opts.scale,
  });
}

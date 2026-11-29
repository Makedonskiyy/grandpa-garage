import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import car from '../data/car.json';
import config from '../data/config.json';
import { coupeLength } from '../src/systems/palychCar.js';

const sprite = (name) => new URL(`../public/assets/images/car/${name}.png`, import.meta.url);

async function opaqueWidthFraction(name) {
  const { data, info } = await sharp(fileURLToPath(sprite(name)))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let left = info.width;
  let right = -1;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] < 128) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }
  return (right - left + 1) / info.width;
}

describe('масштаб машин в гонке', () => {
  it('рисует купе Палыча на дальней полосе примерно на пятую часть короче', async () => {
    const [playerFraction, rivalFraction] = await Promise.all([
      opaqueWidthFraction('car_base'),
      opaqueWidthFraction('palych-coupe'),
    ]);
    const playerWidth = playerFraction * car.size.width * config.race.carScale;
    const rivalWidth =
      rivalFraction * coupeLength * config.race.carScale * config.race.rivalDepthScale;
    expect(rivalWidth / playerWidth).toBeGreaterThan(0.76);
    expect(rivalWidth / playerWidth).toBeLessThan(0.84);
  });
});

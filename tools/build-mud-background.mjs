/** Грунтовка из бокового фотоплейта. Запуск: node tools/build-mud-background.mjs [фото]. */
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url);
const path = (name) => fileURLToPath(new URL(name, root));
const source = process.argv[2] ?? path('грунтовка.jpg');
const photo = await sharp(source).rotate().toBuffer();
const { width, height } = await sharp(photo).metadata();
const shoulder = Math.round(height * 0.64);
const size = { width: 640, height: 360 };
const roadY = 264;
const resize = (top, sourceHeight, outputHeight) =>
  sharp(photo)
    .extract({ left: 0, top, width, height: sourceHeight })
    .resize(size.width, outputHeight, { fit: 'fill' })
    .png()
    .toBuffer();
const [yard, track] = await Promise.all([
  resize(0, shoulder, roadY),
  resize(shoulder, height - shoulder, size.height - roadY),
]);
const plate = await sharp({ create: { ...size, channels: 3, background: '#4a3827' } })
  .composite([
    { input: yard, top: 0, left: 0 },
    { input: track, top: roadY, left: 0 },
  ])
  .png()
  .toBuffer();
const mirror = await sharp(plate).flop().png().toBuffer();

await Promise.all([
  sharp({
    create: { width: size.width * 2, height: size.height, channels: 3, background: '#4a3827' },
  })
    .composite([
      { input: plate, top: 0, left: 0 },
      { input: mirror, top: 0, left: size.width },
    ])
    .png({ palette: true, colours: 128, dither: 0 })
    .toFile(path('public/assets/images/bg/mud_garages.png')),
  sharp(plate)
    .resize(480, 270)
    .webp({ quality: 84 })
    .toFile(path('src/assets/map-previews/mud.webp')),
]);

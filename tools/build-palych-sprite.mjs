/** Собирает игровой пиксельный спрайт из исходника с той же рамкой и точками крепления. */
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const folder = new URL('../public/assets/images/car/', import.meta.url);
const source = fileURLToPath(new URL('../art/source/car/palych-coupe.svg', import.meta.url));
const output = fileURLToPath(new URL('palych-coupe.png', folder));
const { data, info } = await sharp(source)
  .resize({ width: 336, kernel: 'lanczos3' })
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });

// Пиксель контура либо входит в спрайт, либо остаётся прозрачным.
for (let i = 0; i < data.length; i += 4) {
  if (data[i + 3] < 128) data.fill(0, i, i + 4);
  else data[i + 3] = 255;
}

await sharp(data, { raw: info }).png({ palette: true, colours: 42, dither: 0 }).toFile(output);

import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('..', import.meta.url);
// Единая сетка 16:9 для меню и гаража.
const SIZE = { width: 832, height: 468 };

export async function buildRoomBackground(source, filename, { brightness, fit = 'cover' }) {
  const output = fileURLToPath(new URL('public/assets/images/bg/' + filename, ROOT));
  // Ограниченная палитра сохраняет ступени и мелкие детали без крупного зерна.
  await sharp(source)
    .rotate()
    .resize(SIZE.width, SIZE.height, { fit, kernel: 'lanczos3' })
    .modulate({ brightness, saturation: 0.95 })
    .png({ palette: true, colours: 96, dither: 0.18, effort: 9 })
    .toFile(output);
  console.log(filename + ' — ' + SIZE.width + '×' + SIZE.height);
}

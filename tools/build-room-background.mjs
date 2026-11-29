import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('..', import.meta.url);
// Три точки на каждую точку прежнего арта 320×180.
const SIZE = { width: 960, height: 540 };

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

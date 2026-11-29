import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('..', import.meta.url);
// Три точки на каждую точку прежнего арта 320×180.
const SIZE = { width: 960, height: 540 };

export async function buildRoomBackground(source, filename, { brightness, cropTop = 0 }) {
  const image = await sharp(source)
    .rotate()
    .resize(SIZE.width, SIZE.height, { fit: 'cover', kernel: 'lanczos3' })
    .modulate({ brightness, saturation: 0.95 })
    .png()
    .toBuffer();

  let layout = image;
  if (cropTop) {
    const cut = SIZE.height - cropTop;
    const room = await sharp(image)
      .extract({ left: 0, top: cropTop, width: SIZE.width, height: cut })
      .png()
      .toBuffer();
    const floor = await sharp(image)
      .extract({ left: 0, top: cut, width: SIZE.width, height: cropTop })
      .png()
      .toBuffer();
    const extension = await sharp(floor).flip().png().toBuffer();
    layout = await sharp({
      create: { ...SIZE, channels: 3, background: '#141211' },
    })
      .composite([
        { input: room, left: 0, top: 0 },
        { input: extension, left: 0, top: cut },
      ])
      .png()
      .toBuffer();
  }

  const output = fileURLToPath(new URL('public/assets/images/bg/' + filename, ROOT));
  // Ограниченная палитра сохраняет ступени и мелкие детали без крупного зерна.
  await sharp(layout).png({ palette: true, colours: 96, dither: 0.18, effort: 9 }).toFile(output);
  console.log(filename + ' — ' + SIZE.width + '×' + SIZE.height);
}

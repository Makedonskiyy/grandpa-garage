import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildRoomBackground } from './build-room-background.mjs';

const root = new URL('..', import.meta.url);
const sources = ['гараж.jpg', 'garage.jpeg', 'garage.jpg'].map((name) =>
  fileURLToPath(new URL(name, root)),
);
const photo = process.argv[2] ?? sources.find(existsSync);
if (!photo) throw new Error('Укажите исходник: npm run garage-bg -- <путь-к-фото>');

// Сдвигаем стену вверх, чтобы колёса стояли на бетонном полу.
await buildRoomBackground(photo, 'garage_room.png', { brightness: 0.94, cropTop: 78 });

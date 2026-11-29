import { fileURLToPath } from 'node:url';
import { buildRoomBackground } from './build-room-background.mjs';

const photo = process.argv[2] ?? fileURLToPath(new URL('../фон.jpg', import.meta.url));
await buildRoomBackground(photo, 'menu_garage.png', { brightness: 0.95 });

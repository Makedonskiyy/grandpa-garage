#!/usr/bin/env node
/**
 * build-art — пересобирает все пиксельные арты.
 *
 * 1. Фоны меню и гаража из локальных фотографий, когда они доступны.
 * 2. Фоны сцен истории из data/story-backgrounds.json: если лежит исходник
 *    art/source/story/<ключ>.(jpg|jpeg|png|webp), из него собирается
 *    public/assets/images/story/<ключ>.png и фон прописывается в data/assets.json.
 *    Параметры по умолчанию — art.json → storyDefaults, для отдельного фона — story.<ключ>.
 *
 *   npm run art            — всё
 *   npm run art -- menu    — только то, где путь результата содержит «menu»
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { format } from 'prettier';

const root = fileURLToPath(new URL('..', import.meta.url));
const pixelize = fileURLToPath(new URL('./pixelize.mjs', import.meta.url));
const readJson = (p) => JSON.parse(readFileSync(`${root}${p}`, 'utf-8'));
const art = readJson('art/art.json');
const filter = process.argv[2];

const run = (source, output, args = {}) => {
  const flags = Object.entries(args).flatMap(([k, v]) => [`--${k}`, String(v)]);
  execFileSync(process.execPath, [pixelize, source, output, ...flags], {
    cwd: root,
    stdio: 'inherit',
  });
};

const roomBackgrounds = [
  { script: 'build-menu-bg.mjs', output: 'menu_garage.png', sources: ['фон.jpg'] },
  {
    script: 'build-garage-bg.mjs',
    output: 'garage_room.png',
    sources: ['гараж1.jpg', 'гараж.jpg', 'garage.jpeg', 'garage.jpg'],
  },
];
for (const { script, output, sources } of roomBackgrounds) {
  if (filter && !output.includes(filter)) continue;
  const source = sources.find((path) => existsSync(`${root}${path}`));
  if (source) {
    execFileSync(process.execPath, [`tools/${script}`, source], { cwd: root, stdio: 'inherit' });
  }
}

// ---------- Фоны сцен истории ----------
const { backgrounds } = readJson('data/story-backgrounds.json');
const EXT = ['jpg', 'jpeg', 'png', 'webp'];
const missing = [];
for (const key of Object.keys(backgrounds)) {
  const output = `public/assets/images/story/${key}.png`;
  if (filter && !output.includes(filter)) continue;
  const { source: customSource, ...args } = art.story?.[key] ?? {};
  const source =
    customSource ??
    EXT.map((e) => `art/source/story/${key}.${e}`).find((p) => existsSync(`${root}${p}`));
  if (!source || !existsSync(`${root}${source}`)) {
    missing.push(customSource ?? `art/source/story/${key}.jpg`);
    continue;
  }
  run(source, output, { ...art.storyDefaults, ...args });
}

// Манифест загрузки: фоны истории, у которых есть готовый файл.
const manifest = readJson('data/assets.json');
manifest.images = manifest.images.filter((i) => !i.key.startsWith('story_'));
for (const key of Object.keys(backgrounds)) {
  const path = `assets/images/story/${key}.png`;
  if (existsSync(`${root}public/${path}`)) manifest.images.push({ key: `story_${key}`, path });
}
writeFileSync(
  `${root}data/assets.json`,
  await format(JSON.stringify(manifest), { parser: 'json' }),
);

if (missing.length) {
  console.log(`\nИсходники, которых нет для пересборки: ${missing.join(', ')}`);
}

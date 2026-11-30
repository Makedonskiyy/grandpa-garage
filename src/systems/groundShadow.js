function shadowTexture(scene, key, width, height, flatCenter) {
  if (scene.textures.exists(key)) return key;
  const texture = scene.textures.createCanvas(key, width, height);
  const ctx = texture.getContext();
  const pixels = ctx.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    const dy = (2 * (y + 0.5)) / height - 1;
    for (let x = 0; x < width; x++) {
      const u = Math.abs((2 * (x + 0.5)) / width - 1);
      const dx = Math.max(0, u - flatCenter) / (1 - flatCenter);
      const falloff = Math.max(0, 1 - dx * dx - dy * dy);
      const i = (y * width + x) * 4;
      pixels.data[i + 3] = Math.round(255 * falloff ** 2);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  texture.refresh();
  // Phaser FilterMode.LINEAR сохраняет мягкий край при пиксельном режиме сцены.
  texture.setFilter(0);
  return key;
}

/** Тень кузова на плоскости дороги и пятна контакта в точках опоры (y = 0). */
export function groundShadow(scene, width, axles) {
  const bodyKey = shadowTexture(scene, 'vehicle_body_shadow', 256, 32, 0.58);
  const contactKey = shadowTexture(scene, 'vehicle_contact_shadow', 64, 32, 0.2);
  const image = (key, x, y, w, h, alpha) =>
    scene.add.image(x, y, key).setDisplaySize(w, h).setAlpha(alpha);

  const body = image(bodyKey, 0, -4, width * 1.02, width * 0.136, 0.26);
  const underside = image(bodyKey, 0, -1, width * 0.88, width * 0.065, 0.38);
  const contacts = axles.map((x) => image(contactKey, x, 0, width * 0.086, width * 0.029, 0.82));
  return { layer: scene.add.container(0, 0, [body, underside, ...contacts]), contacts };
}

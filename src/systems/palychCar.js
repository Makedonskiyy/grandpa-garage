import car from '../../data/car.json';
import { wheelFrame } from './carPhysics.js';
import { groundShadow } from './groundShadow.js';

const unitsPerMm = (car.wheels.front.x - car.wheels.rear.x) / 2665;
export const coupeLength = 4515 * unitsPerMm;
// Видимые края кузова внутри SVG. Поля сохраняют привязку колёс к осям.
const frontOverCenter = (0.981 - 0.5) * coupeLength;
const rearOverCenter = (0.5 - 0.017) * coupeLength;

export function buildRivalCar(scene, { x, y, scale = 1 }) {
  const rig = scene.add.container(x, y).setScale(scale);
  const axes = [1015, 3565].map((mm) => mm * unitsPerMm - coupeLength / 2);
  rig.add(groundShadow(scene, coupeLength, axes).layer);
  // Inner liners sit behind the tyres and follow the sprung body.
  const liners = scene.add.graphics().fillStyle(0x171b20);
  axes.forEach((x, i) => {
    const radius = (i ? 321.65 : 317.9) * unitsPerMm;
    liners.beginPath();
    liners.arc(x, -radius, radius + 2.2, Math.PI, 2 * Math.PI);
    liners.lineTo(x + radius, -radius + 7);
    liners.lineTo(x - radius, -radius + 7);
    liners.closePath().fillPath();
  });
  const wheels = axes.map((axle, i) => {
    const radiusMm = i ? 321.65 : 317.9;
    const radius = radiusMm * unitsPerMm;
    const size = radius / (car.wheels.radius * car.density);
    const layer = (key) => scene.add.sprite(axle, -radius, key, 0).setScale(size);
    const disc = layer('wheel_disc_m'),
      tire = layer('wheel_tire_sport_m'),
      rim = layer('wheel_rim_mesh').setTint(0xc99c74);
    rig.add([disc, layer('wheel_caliper_m'), tire, rim]);
    return { radiusMm, layers: [disc, tire, rim], angle: 0 };
  });
  const body = scene.add
    .image(0, 0, 'palych_coupe')
    .setOrigin(0.5, 1)
    .setDisplaySize(coupeLength, 1275 * unitsPerMm);
  // Общая ось поворота кузова и подкрылков проходит на высоте ступиц.
  const pivot = -319.775 * unitsPerMm;
  const sprung = scene.add.container(0, pivot, [liners]);
  liners.y = body.y = -pivot;
  rig.addAt(sprung, 1);
  // Кузов перед колёсами, подкрылки за ними, с тем же положением оси поворота.
  const shell = scene.add.container(0, pivot, [body]);
  rig.add(shell);
  rig.front = frontOverCenter * scale;
  rig.rear = rearOverCenter * scale;
  rig.stepDistance = (dt, meters, accel) => {
    if (dt <= 0) return;
    const pitch = -0.008 * Math.tanh(accel / 7);
    const angle = shell.rotation + (pitch - shell.rotation) * -Math.expm1(-dt / 0.22);
    sprung.rotation = shell.rotation = angle;
    for (const w of wheels) {
      w.angle = (w.angle + (meters * 1000) / w.radiusMm) % (2 * Math.PI);
      for (const layer of w.layers) layer.setFrame(wheelFrame(w.angle));
    }
  };
  return rig;
}

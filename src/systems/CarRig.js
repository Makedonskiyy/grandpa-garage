/**
 * CarRig — машина игрока из пиксельных слоёв (ТЗ 5.1, 5.2) с простой физикой показа.
 * Один класс для всех сцен: гараж, обкатка, заезд, финал — машина выглядит одинаково.
 *
 * Порядок слоёв снизу вверх:
 *   тень → неон → ниши колёс → колёса (шина + диск) / кирпичи → стойки крыла →
 *   основа → тонировка и отражения → краска → оттенки →
 *   накладка кузова → спойлер → фара → грязь → свет фар (ночь).
 * Кузов (всё, кроме тени и колёс) качается на подвеске; колёса стоят на земле и крутятся.
 *
 * Точка (0, 0) контейнера — земля под серединой машины.
 */
import Phaser from 'phaser';
import car from '../../data/car.json';
import cosmetics from '../../data/cosmetics.json';
import {
  createSuspension,
  stepSuspension,
  bodyPose,
  kick,
  rollAngle,
  wheelFrame,
} from './carPhysics.js';
import { getPart } from './simulate.js';
import { cosmeticHex } from '../gameState.js';
import { groundShadow } from './groundShadow.js';

const PATH = 'assets/images/car/';
const AX = car.anchor.x;
const AY = car.anchor.y;
const PIVOT_Y = car.wheels.rear.y - AY; // кузов качается вокруг высоты осей
const SIZES = [...new Set(Object.values(car.rims))];
const RIM_TYPES = Object.keys(car.rims);
/** Все колёсные листы: шины под каждый размер диска, тормозные диски и колёсные диски. */
const WHEEL_SHEETS = [
  ...car.tires.flatMap((t) => SIZES.map((s) => `wheel_tire_${t}_${s}`)),
  ...SIZES.map((s) => `wheel_disc_${s}`),
  ...RIM_TYPES.map((r) => `wheel_rim_${r}`),
];
/** Суппорты — по одному на размер диска, не крутятся. */
const CALIPERS = SIZES.map((s) => `wheel_caliper_${s}`);
const KIT_SLOTS = ['skirts', 'frontBumper', 'rearBumper'];
const OLD_RIM_COLOR = 0x9a9ea6;
const OLD_CALIPER_COLOR = 0x6a6e75;
// Текстуры машины в DENSITY раз детальнее мира: показываем в масштабе 1/DENSITY.
const DENSITY = car.density ?? 1;
const TEX = 1 / DENSITY;

const IMAGES = [
  'car_wells',
  'car_base',
  'car_glass_tint',
  'car_glass_reflection',
  'car_paint',
  'car_tone',
  'car_headlight',
  'car_brake',
  'car_dirt',
  'car_dust',
  'car_bricks',
  ...CALIPERS,
  ...Object.values(car.cleanPanels),
  ...Object.values(car.bodyKits).flatMap(Object.values),
  ...Object.values(car.overlays).map((k) => `car_overlay_${k}`),
  ...Object.values(car.spoilers).flatMap((s) => Object.values(s)),
];

/** Ставит все слои машины в очередь загрузчика (вызывается в BootScene). */
export function preloadCar(scene) {
  for (const key of new Set(IMAGES)) scene.load.image(key, `${PATH}${key}.png`);
  const frame = {
    frameWidth: car.wheelFrame.width * DENSITY,
    frameHeight: car.wheelFrame.height * DENSITY,
  };
  for (const key of WHEEL_SHEETS) scene.load.spritesheet(key, `${PATH}${key}.png`, frame);
  // Детальные текстуры сглаживаем при уменьшении: при любом размере окна машина остаётся
  // чёткой, а пиксельные фоны вокруг — крупными (у них остаётся фильтр NEAREST).
  scene.load.once(Phaser.Loader.Events.COMPLETE, () => {
    const keys = [...new Set(IMAGES), ...WHEEL_SHEETS];
    for (const key of keys) scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
  });
}

/** Цвет варианта внешнего вида (готового или своего) числом для setTint; null — выключено. */
const colorOf = (group, value) => {
  const hex = cosmeticHex(group, value);
  return hex ? Phaser.Display.Color.HexStringToColor(hex).color : null;
};

/** Ключи листов колеса по сборке; без шин — спущенное дедово на старых штампах. */
export function wheelKeys(build) {
  const tire = build.tires ? getPart(build.tires)?.sprite : car.noTires.tire;
  const rim = build.tires ? (getPart(build.rims)?.sprite ?? 'six') : car.noTires.rim;
  const size = car.rims[rim];
  return {
    disc: `wheel_disc_${size}`,
    caliper: `wheel_caliper_${size}`,
    tire: `wheel_tire_${tire}_${size}`,
    rim: `wheel_rim_${rim}`,
    spokes: car.spokes[rim] ?? 6,
  };
}

/** Во сколько раз текстуры свечения детальнее мира: размытие остаётся мягким при любом зуме. */
const GLOW_K = 4;

/**
 * Текстура свечения, нарисованная на canvas с настоящим размытием (filter: blur).
 * Белая — цвет задаёт setTint, режим ADD складывает её со сценой как свет.
 */
function glowTexture(scene, key, w, h, draw) {
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * GLOW_K);
  canvas.height = Math.ceil(h * GLOW_K);
  const ctx = canvas.getContext('2d');
  ctx.scale(GLOW_K, GLOW_K);
  draw(ctx);
  scene.textures.addCanvas(key, canvas);
  scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
  return key;
}

/** Размытие в единицах мира: canvas размывает в пикселях холста, а он в GLOW_K раз детальнее. */
const blur = (v) => `blur(${v * GLOW_K}px)`;

/**
 * Неон под днищем: широкое мягкое пятно на земле, ореол вокруг трубки и сама трубка,
 * которая к концам плавно гаснет — без резких обрезанных краёв.
 */
function neonTexture(scene) {
  const W2 = car.size.width + 80;
  const H2 = 48;
  return glowTexture(scene, 'fx_neon', W2, H2, (ctx) => {
    const x0 = 70;
    const x1 = W2 - 70;
    const len = x1 - x0;
    const fade = (a) => {
      const g = ctx.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, `rgba(255,255,255,0)`);
      g.addColorStop(0.12, `rgba(255,255,255,${a})`);
      g.addColorStop(0.88, `rgba(255,255,255,${a})`);
      g.addColorStop(1, `rgba(255,255,255,0)`);
      return g;
    };
    // Свет на земле: широкий, очень мягкий.
    ctx.filter = blur(10);
    ctx.fillStyle = fade(0.5);
    ctx.beginPath();
    ctx.ellipse(W2 / 2, 30, len / 2 + 20, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    // Ореол вокруг трубки.
    ctx.filter = blur(4);
    ctx.fillStyle = fade(0.75);
    ctx.beginPath();
    ctx.ellipse(W2 / 2, 22, len / 2, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Трубка: тонкая и яркая, к концам гаснет.
    ctx.filter = blur(0.8);
    ctx.fillStyle = fade(1);
    ctx.fillRect(x0, 21, len, 2);
  });
}

/**
 * Луч фары: направленный конус вперёд — узкое яркое ядро внутри широкого тусклого,
 * оба гаснут к концу и сильно размыты по краям.
 */
function beamTexture(scene) {
  const L = 220;
  const H2 = 96;
  const c = H2 / 2;
  return glowTexture(scene, 'fx_beam', L, H2, (ctx) => {
    const cone = (spread, a, b) => {
      const g = ctx.createLinearGradient(0, 0, L, 0);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.4, `rgba(255,255,255,${a * 0.45})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.filter = blur(b);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(2, c - 1.5);
      ctx.lineTo(L - 10, c - spread);
      ctx.lineTo(L - 10, c + spread);
      ctx.lineTo(2, c + 1.5);
      ctx.closePath();
      ctx.fill();
    };
    cone(34, 0.35, 9); // широкий тусклый
    cone(16, 0.6, 5); // ядро
  });
}

/** Один нейтральный ореол для всех цветов. Оттенок задаётся на спрайте. */
function headlightGlowTexture(scene) {
  return glowTexture(scene, 'fx_headlight_glow', 60, 36, (ctx) => {
    ctx.translate(30, 18);
    ctx.scale(1.8, 1);
    const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 15);
    light.addColorStop(0, 'rgba(255,255,255,0.72)');
    light.addColorStop(0.38, 'rgba(255,255,255,0.34)');
    light.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = light;
    ctx.fillRect(-15, -15, 30, 30);
  });
}

/**
 * Размытый во вращении вариант листа колеса: среднее всех кадров по каждому пикселю.
 * Нужен на скорости: за кадр экрана колесо проворачивается почти на период узора спиц,
 * и без размытия диск «стоит» или крутится назад (эффект колёс в кино).
 */
function spinBlurTexture(scene, key) {
  const blurKey = `${key}_blur`;
  if (scene.textures.exists(blurKey) || !scene.textures.exists(key)) return blurKey;
  const tex = scene.textures.get(key);
  const first = tex.get(0);
  const canvas = document.createElement('canvas');
  canvas.width = first.cutWidth;
  canvas.height = first.cutHeight;
  const ctx = canvas.getContext('2d');
  const n = car.wheelFrame.frames;
  // Честное среднее всех кадров по каждому пикселю (с учётом прозрачности):
  // спицы размазываются в равномерный диск, а не остаются резкими поверх.
  const w = canvas.width;
  const h = canvas.height;
  const sum = new Float32Array(w * h * 4);
  for (let i = 0; i < n; i++) {
    const fr = tex.get(i);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(fr.source.image, fr.cutX, fr.cutY, fr.cutWidth, fr.cutHeight, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    for (let p = 0; p < d.length; p += 4) {
      const a = d[p + 3] / 255;
      sum[p] += d[p] * a;
      sum[p + 1] += d[p + 1] * a;
      sum[p + 2] += d[p + 2] * a;
      sum[p + 3] += a;
    }
  }
  const out = ctx.createImageData(w, h);
  for (let p = 0; p < sum.length; p += 4) {
    const a = sum[p + 3];
    if (a <= 0) continue;
    out.data[p] = sum[p] / a;
    out.data[p + 1] = sum[p + 1] / a;
    out.data[p + 2] = sum[p + 2] / a;
    out.data[p + 3] = (a / n) * 255;
  }
  ctx.putImageData(out, 0, 0);
  scene.textures.addCanvas(blurKey, canvas);
  scene.textures.get(blurKey).setFilter(Phaser.Textures.FilterMode.LINEAR);
  return blurKey;
}

/** Шаг листа колеса, рад: 32 кадра на оборот. */
const FRAME_STEP = (Math.PI * 2) / car.wheelFrame.frames;
/**
 * Видимый поворот за кадр экрана — не больше этой доли периода спиц. Шаг больше половины
 * периода глаз читает как стоп или вращение назад (эффект колёс в кино), поэтому быстрее
 * диск не поворачиваем, а на скорости спицы плавно уходят в размытие.
 */
const TURN_OF_PERIOD = 0.45;
/** Размытие спиц: от какой и до какой доли периода за кадр, и насколько сильное в пределе. */
const BLUR_FROM = 0.2;
const BLUR_FULL = 0.55;
const BLUR_MAX = 0.55;

/** Слои колеса снизу вверх. */
const WHEEL_LAYERS = ['disc', 'caliper', 'tire', 'rim', 'rimBlur'];

export class CarRig extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {number} x
   * @param {number} y земля
   * @param {{ build: object, looks: object, dirty?: boolean | 'dust', night?: boolean, scale?: number }} opts
   */
  constructor(scene, x, y, opts) {
    super(scene, x, y);
    scene.add.existing(this);
    this.night = Boolean(opts.night);
    this.suspension = createSuspension();

    const img = (key, { x = 0, y = 0 } = {}) =>
      scene.add
        .image(x - AX, y - AY - PIVOT_Y, key)
        .setOrigin(0)
        .setScale(TEX);

    this.shadow = groundShadow(scene, car.size.width, [
      car.wheels.rear.x - AX,
      car.wheels.front.x - AX,
    ]);

    // Неон: трубка под порогом с размытым ореолом и пятном света на земле, медленно дышит.
    this.neon = scene.add
      .image(0, 2, neonTexture(scene))
      .setOrigin(0.5, 0.65)
      .setScale(1 / GLOW_K)
      .setBlendMode(Phaser.BlendModes.ADD);
    scene.tweens.add({
      targets: this.neon,
      alpha: { from: 1, to: 0.72 },
      duration: 1400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // Кузов делится на две группы: «за колёсами» (ниши) и «перед колёсами» (всё остальное).
    this.bodyBack = scene.add.container(0, PIVOT_Y, [img('car_wells')]);
    this.layers = {
      wingBase: img('car_spoiler_wing_base'),
      base: img('car_base'),
      paint: img('car_paint'),
      tone: img('car_tone'),
      overlay: img('car_overlay_rust'),
      windowTint: img('car_glass_tint', car.windows),
      windowReflection: img('car_glass_reflection', car.windows),
      ...Object.fromEntries(
        KIT_SLOTS.flatMap((slot) => [
          [`${slot}Paint`, img('car_kit_skirts_street_paint').setVisible(false)],
          [`${slot}Trim`, img('car_kit_skirts_street_trim').setVisible(false)],
        ]),
      ),
      spoiler: img('car_spoiler_lip_paint'),
      headlight: img('car_headlight'),
      // Стоп-сигнал: горящее кольцо фонаря, при торможении.
      brake: img('car_brake').setAlpha(0),
      dirt: img('car_dirt'),
    };
    this.beam = scene.add
      .image(car.headlight.x - AX - 6, car.headlight.y - AY - PIVOT_Y, beamTexture(scene))
      .setOrigin(0, 0.5)
      .setScale(1 / GLOW_K)
      .setAlpha(0.6)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.headlightGlow = scene.add
      .image(car.headlight.x - AX - 9, car.headlight.y - AY - PIVOT_Y, headlightGlowTexture(scene))
      .setScale(1 / GLOW_K)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.setHeadlightPreview(false);
    // Ореол стоп-сигнала: красное свечение вокруг фонаря поверх кузова.
    this.brakeGlow = scene.add
      .image(
        car.taillight.x - AX,
        car.taillight.y - AY - PIVOT_Y,
        glowTexture(scene, 'fx_brake2', 44, 56, (ctx) => {
          // Радиус меньше половины холста — ореол гаснет до края, без обрезанной рамки.
          const g = ctx.createRadialGradient(22, 28, 1, 22, 28, 20);
          g.addColorStop(0, 'rgba(255,255,255,0.9)');
          g.addColorStop(0.35, 'rgba(255,255,255,0.35)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 44, 56);
        }),
      )
      .setScale(1 / GLOW_K)
      .setTint(0xff2a1f)
      .setAlpha(0)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.brakeLevel = 0;
    this.bodyFront = scene.add.container(0, PIVOT_Y, [
      ...Object.values(this.layers),
      this.beam,
      this.headlightGlow,
      this.brakeGlow,
    ]);

    // Колёса и кирпичи — на земле, кузов над ними качается.
    const wheel = (w) => {
      const x = w.x - AX;
      const yy = w.y - AY;
      // Снизу вверх: тормозной диск (крутится) → суппорт (стоит) → шина → диск колеса и его
      // размытая копия. Все крутящиеся слои берут один и тот же кадр листа — никаких поворотов
      // спрайта, поэтому шина и диск всегда совпадают до точки.
      return {
        angle: 0,
        disc: scene.add.sprite(x, yy, 'wheel_disc_m', 0).setScale(TEX),
        caliper: scene.add.image(x, yy, 'wheel_caliper_m').setScale(TEX),
        tire: scene.add.sprite(x, yy, 'wheel_tire_stock_m', 0).setScale(TEX),
        rim: scene.add.sprite(x, yy, 'wheel_rim_six', 0).setScale(TEX),
        rimBlur: scene.add.image(x, yy, 'wheel_rim_six').setScale(TEX).setAlpha(0),
      };
    };
    this.wheels = { rear: wheel(car.wheels.rear), front: wheel(car.wheels.front) };
    this.bricks = scene.add.image(-AX, -AY, 'car_bricks').setOrigin(0).setScale(TEX);

    this.add([
      this.shadow,
      this.neon,
      this.bodyBack,
      this.bricks,
      ...['rear', 'front'].flatMap((k) => WHEEL_LAYERS.map((p) => this.wheels[k][p])),
      this.bodyFront,
    ]);

    this.setScale(opts.scale ?? 1);
    this.apply(opts.build, opts.looks, opts.dirty);
  }

  /** true — брызги грязи, dust — сухая дорожная пыль. */
  setRoadDirt(dirty) {
    this.layers.dirt
      .setTexture(dirty === 'dust' ? 'car_dust' : 'car_dirt')
      .setVisible(Boolean(dirty));
  }

  setWindowTint(looks) {
    const strength = looks.windowTintStrength ?? cosmetics.defaultWindowTintStrength;
    const color = colorOf('windowTint', looks.windowTint);
    this.layers.windowTint.setAlpha(strength / 100);
    if (this.scene.game.renderer.type === Phaser.CANVAS) this.#tintCanvasGlass(color);
    else this.layers.windowTint.setTint(color);
  }

  #tintCanvasGlass(color) {
    if (this.windowTintColor === color) return;
    this.windowTintColor = color;
    const { textures } = this.scene;
    const source = textures.get('car_glass_tint').getSourceImage();
    if (!this.windowTintCanvas) {
      const key = `window_tint_${Phaser.Utils.String.UUID()}`;
      this.windowTintCanvas = textures.createCanvas(key, source.width, source.height);
      this.layers.windowTint.setTexture(key);
      this.once(Phaser.GameObjects.Events.DESTROY, () => textures.remove(key));
    }
    const ctx = this.windowTintCanvas.getContext();
    ctx.clearRect(0, 0, source.width, source.height);
    ctx.drawImage(source, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    const { r, g, b } = Phaser.Display.Color.IntegerToRGB(color);
    const rgb = [r, g, b].map((channel) => Math.round((channel * 119) / 255));
    ctx.fillStyle = `rgb(${rgb.join(',')})`;
    ctx.fillRect(0, 0, source.width, source.height);
    ctx.restore();
  }

  /** Применяет сборку, внешний вид и грязь — без пересоздания объектов. */
  apply(build, looks, dirty = false) {
    const L = this.layers;
    const paint = colorOf('paint', looks.paint);

    this.#applyBodyShell(build);
    L.paint.setTint(paint);
    this.setWindowTint(looks);

    for (const slot of KIT_SLOTS) {
      const kit = car.bodyKits[build[slot]];
      const panel = L[`${slot}Paint`].setVisible(Boolean(kit));
      const trim = L[`${slot}Trim`].setVisible(Boolean(kit));
      if (kit) {
        panel.setTexture(kit.paint).setTint(paint);
        trim.setTexture(kit.trim);
      }
    }

    const spoiler = build.spoiler ? car.spoilers[build.spoiler] : null;
    L.spoiler.setVisible(Boolean(spoiler)).setTint(paint);
    if (spoiler) L.spoiler.setTexture(spoiler.paint);
    L.wingBase.setVisible(Boolean(spoiler?.base));

    const lightColor = colorOf('headlight', looks.headlight);
    this.#tintHeadlight(lightColor);
    this.beam.setTint(lightColor);
    this.headlightGlow.setTint(lightColor);

    const neon = colorOf('neon', looks.neon);
    this.neon.setVisible(neon !== null);
    if (neon !== null) this.neon.setTint(neon);

    this.setRoadDirt(dirty);

    // Колёса: без шин в сборке — спущенное дедово сзади и кирпичи спереди.
    const keys = wheelKeys(build);
    const rimColor = build.tires ? colorOf('rim', looks.rim) : OLD_RIM_COLOR;
    const caliperColor = build.tires
      ? (colorOf('caliper', looks.caliper) ?? OLD_CALIPER_COLOR)
      : OLD_CALIPER_COLOR;
    this.spokes = keys.spokes;
    for (const w of [this.wheels.rear, this.wheels.front]) {
      for (const p of ['disc', 'tire', 'rim']) w[p].setTexture(keys[p], w[p].frame.name);
      w.caliper.setTexture(keys.caliper).setTint(caliperColor);
      w.rimBlur.setTexture(spinBlurTexture(this.scene, keys.rim)).setTint(rimColor);
      w.rim.setTint(rimColor);
    }
    this.spins = Boolean(build.tires); // спущенное дедово колесо стоит — у него плоский низ
    const hasWheels = Boolean(build.tires);
    for (const p of WHEEL_LAYERS) this.wheels.front[p].setVisible(hasWheels);
    this.bricks.setVisible(!hasWheels);
    this.build = build;
    return this;
  }

  #canvasLayer(name, source) {
    this.canvasLayers ??= new Map();
    if (!this.canvasLayers.has(name)) {
      const { textures } = this.scene;
      const key = `car_${name}_${Phaser.Utils.String.UUID()}`;
      const canvas = textures.createCanvas(key, source.width, source.height);
      canvas.setFilter(Phaser.Textures.FilterMode.LINEAR);
      this.canvasLayers.set(name, canvas);
      this.once(Phaser.GameObjects.Events.DESTROY, () => textures.remove(key));
    }
    return this.canvasLayers.get(name);
  }

  #applyBodyShell(build) {
    const installed = KIT_SLOTS.filter((slot) => car.bodyKits[build[slot]]);
    const shellKey = [build.body, ...installed].join(':');
    if (this.shellKey === shellKey) return;
    this.shellKey = shellKey;

    const clean = build.body === 'body_cage' || build.body === 'body_light';
    const keys = clean
      ? { ...car.cleanPanels }
      : { base: 'car_base', paint: 'car_paint', tone: 'car_tone' };
    const overlay = car.overlays[build.body];
    this.layers.overlay.setVisible(Boolean(overlay));
    if (overlay) keys.overlay = `car_overlay_${overlay}`;

    const cuts = installed.map((slot) => new Path2D(car.bodyKitCuts[slot]));
    for (const [layer, key] of Object.entries(keys)) {
      if (!cuts.length) {
        this.layers[layer].setTexture(key);
        continue;
      }
      const source = this.scene.textures.get(key).getSourceImage();
      const canvas = this.#canvasLayer(layer, source);
      const ctx = canvas.getContext();
      ctx.clearRect(0, 0, source.width, source.height);
      ctx.drawImage(source, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      for (const cut of cuts) ctx.fill(cut);
      ctx.restore();
      canvas.refresh();
      this.layers[layer].setTexture(canvas.key);
    }
  }

  #tintHeadlight(color = 0xffffff) {
    const channels = Phaser.Display.Color.IntegerToRGB(color);
    // Нейтральная составляющая оставляет читаемые блики у насыщенных цветов.
    const tint = Phaser.Display.Color.GetColor(
      Math.round(71 + channels.r * 0.72),
      Math.round(71 + channels.g * 0.72),
      Math.round(71 + channels.b * 0.72),
    );
    const layer = this.layers.headlight;
    if (this.scene.game.renderer.type !== Phaser.CANVAS) {
      layer.setTint(tint);
      return;
    }
    if (this.lensTint === tint) return;
    this.lensTint = tint;
    const source = this.scene.textures.get('car_headlight').getSourceImage();
    const canvas = this.#canvasLayer('lens', source);
    const ctx = canvas.getContext();
    ctx.clearRect(0, 0, source.width, source.height);
    ctx.drawImage(source, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = `#${tint.toString(16).padStart(6, '0')}`;
    ctx.fillRect(0, 0, source.width, source.height);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(source, 0, 0);
    ctx.restore();
    canvas.refresh();
    layer.setTexture(canvas.key);
  }

  setHeadlightPreview(on) {
    this.beam.setVisible(this.night || on).setAlpha(this.night ? 0.85 : 0.62);
    this.headlightGlow.setAlpha(this.night ? 0.57 : on ? 0.37 : 0.1);
  }

  deflateTire(axle) {
    const wheel = this.wheels[axle];
    wheel.tire.setScale(TEX, TEX * 0.84);
    for (const layer of WHEEL_LAYERS) wheel[layer].y += 2;
  }

  detachFrontBumper() {
    if (this.frontBumperDetached) return;
    this.frontBumperDetached = true;
    const { scene } = this;
    const x = 266;
    const y = 65;
    const width = car.size.width - x;
    const height = car.size.height - y;
    const debris = scene.add.container(x - AX, this.bodyFront.y + y - AY - PIVOT_Y);
    for (const key of [
      'base',
      'paint',
      'tone',
      'overlay',
      'frontBumperPaint',
      'frontBumperTrim',
      'headlight',
      'dirt',
    ]) {
      const layer = this.layers[key];
      const copy = (px, py) =>
        scene.add
          .image(px, py, layer.texture.key)
          .setOrigin(0)
          .setScale(TEX)
          .setTint(layer.tintTopLeft)
          .setAlpha(layer.alpha)
          .setVisible(layer.visible);
      const top = copy(layer.x, layer.y).setCrop(x / TEX, 0, width / TEX, y / TEX);
      this.bodyFront.addAt(top, this.bodyFront.getIndex(layer) + 1);
      debris.add(copy(-x, -y).setCrop(x / TEX, y / TEX, width / TEX, height / TEX));
      layer.setCrop(0, 0, x / TEX, car.size.height / TEX);
    }
    this.add(debris);
    scene.tweens.add({
      targets: debris,
      x: debris.x - 220,
      y: debris.y + 27,
      angle: 20,
      alpha: 0,
      duration: 950,
      onComplete: () => debris.destroy(),
    });
  }

  /** Повторяет позу кузова и кадр колёс другой машины (отражение на полу гаража). */
  syncFrom(other) {
    this.bodyBack.y = other.bodyBack.y;
    this.bodyBack.rotation = other.bodyBack.rotation;
    this.bodyFront.y = other.bodyFront.y;
    this.bodyFront.rotation = other.bodyFront.rotation;
    for (const k of ['rear', 'front']) {
      for (const p of ['disc', 'tire', 'rim'])
        this.wheels[k][p].setFrame(other.wheels[k][p].frame.name);
      this.wheels[k].rim.setAlpha(other.wheels[k].rim.alpha);
      this.wheels[k].rimBlur.setAlpha(other.wheels[k].rimBlur.alpha);
    }
  }

  /** Блик по свежей краске: светлая копия слоя краски быстро гаснет. */
  shine() {
    if (!this.gloss) {
      this.gloss = this.scene.add
        .image(this.layers.paint.x, this.layers.paint.y, 'car_paint')
        .setOrigin(0)
        .setScale(this.layers.paint.scaleX)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0);
      this.bodyFront.addAt(this.gloss, this.bodyFront.getIndex(this.layers.tone) + 1);
    }
    this.scene.tweens.killTweensOf(this.gloss);
    this.gloss.setAlpha(0.55);
    this.scene.tweens.add({ targets: this.gloss, alpha: 0, duration: 520, ease: 'Sine.easeOut' });
  }

  /** «Посадка» после установки детали: кузов слегка подпрыгивает на подвеске. */
  drop(strength = 40) {
    kick(this.suspension, strength, strength * 0.8);
  }

  /** Кочка под одной из осей (обкатка по грязи). */
  bump(strength = 30) {
    if (Math.random() < 0.5) kick(this.suspension, strength, 0);
    else kick(this.suspension, 0, strength);
  }

  /**
   * Шаг физики показа.
   * @param {number} dt секунды
   * @param {{ distance?: number, accel?: number, rearLocked?: boolean }} motion
   */
  step(dt, { distance = 0, accel = 0, rearLocked = false } = {}) {
    // Нагрузка на подвеску копится плавно: кузов не дёргается от рывка педали и в момент остановки.
    this.load = (this.load ?? 0) + (accel - (this.load ?? 0)) * Math.min(1, dt * 6);
    stepSuspension(this.suspension, dt, this.load);
    // Стоп-сигнал: машина заметно замедляется (или стоит на тормозе) — фонарь горит.
    const braking = this.load < -1.2 ? 1 : 0;
    this.brakeLevel += (braking - this.brakeLevel) * Math.min(1, dt * 18);
    this.layers.brake.setAlpha(this.brakeLevel);
    this.brakeGlow.setAlpha(this.brakeLevel * 0.85);
    const pose = bodyPose(this.suspension);
    for (const g of [this.bodyBack, this.bodyFront]) {
      g.y = PIVOT_Y + pose.y;
      g.rotation = pose.pitch;
    }
    if (!this.spins) return;
    // Настоящий поворот колеса за кадр по пройденному пути (катится без проскальзывания).
    const real = rollAngle(0, distance / this.scaleX);
    const period = (Math.PI * 2) / this.spokes;
    // Видимый поворот: целыми кадрами листа и не больше TURN_OF_PERIOD периода спиц.
    const cap = Math.max(1, Math.floor((period * TURN_OF_PERIOD) / FRAME_STEP)) * FRAME_STEP;
    const delta = Math.max(-cap, Math.min(cap, real));
    // Чем ближе поворот за кадр к половине периода, тем сильнее спицы уходят в размытие.
    const spin = Math.abs(real) / period;
    const blur = BLUR_MAX * Math.max(0, Math.min(1, (spin - BLUR_FROM) / (BLUR_FULL - BLUR_FROM)));
    for (const w of [this.wheels.rear, this.wheels.front]) {
      const locked = rearLocked && w === this.wheels.rear;
      if (!locked) w.angle += delta;
      const f = wheelFrame(w.angle);
      const rimBlur = locked ? 0 : blur;
      w.disc.setFrame(f);
      w.tire.setFrame(f);
      w.rim.setFrame(f).setAlpha(1 - rimBlur);
      w.rimBlur.setAlpha(rimBlur);
    }
  }
}

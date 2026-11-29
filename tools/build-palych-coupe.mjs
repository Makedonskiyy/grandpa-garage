/**
 * Original fixed-roof coupe study. Coordinates in mm: X towards nose,
 * Y to left, Z up. JZA80 UK envelope, axle stations and nominal tyres.
 * Outer skin stations and trim are artist fits to the orthographic drawings.
 * Run with node tools/build-palych-coupe.mjs [output-directory].
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const out = process.argv[2] || '.local-assets/palych-coupe';
await mkdir(out, { recursive: true });
const faces = [];
const palette = {
  paint: '#41647a',
  glass: '#283f50',
  reflection: '#405b6a',
  glint: '#7c99a5',
  rubber: '#242629',
  lip: '#1c2931',
  alloy: '#bbc2c2',
  rotor: '#666b6c',
  caliper: '#853e30',
  dark: '#141a20',
  red: '#ab3639',
  amber: '#d38a45',
  lens: '#a8c4cb',
  bright: '#e7ebdf',
};
let part = 'body';
function face(points, material = 'paint') {
  faces.push({ points, material, part });
}
function join(a, b, material, closed = false) {
  for (let i = 0; i < a.length - (closed ? 0 : 1); i++) {
    const j = (i + 1) % a.length;
    face([a[i], a[j], b[j], b[i]], material);
  }
}
function section(rows, x) {
  const i = rows.findIndex((row) => row[0] >= x);
  if (i <= 0) return (i === 0 ? rows[0] : rows.at(-1)).slice(1);
  const a = rows[i - 1],
    b = rows[i],
    t = (x - a[0]) / (b[0] - a[0]);
  return a.slice(1).map((v, k) => v + (b[k + 1] - v) * t);
}
// Half-width, shoulder, deck centre, sill. Rounded nose and tail taper in plan.
const stations = [
  [3, 560, 568, 687, 320],
  [42, 745, 635, 760, 254],
  [145, 835, 793, 915, 219],
  [360, 872, 790, 900, 204],
  [680, 893, 852, 955, 174],
  [1015, 905, 825, 944, 150],
  [1370, 887, 813, 939, 145],
  [1700, 860, 794, 925, 135],
  [2200, 848, 779, 910, 135],
  [2720, 852, 773, 895, 140],
  [3020, 875, 783, 887, 145],
  [3330, 888, 788, 867, 154],
  [3565, 890, 784, 843, 158],
  [3870, 874, 750, 793, 157],
  [4100, 847, 686, 739, 152],
  [4300, 791, 598, 646, 155],
  [4430, 722, 502, 550, 160],
  [4513, 540, 412, 452, 199],
];
const axles = [
  [1015, 317.9, 762.5, 255],
  [3565, 321.65, 760, 235],
];
function flank(x) {
  const [w, h, top, sill] = section(stations, x);
  let bottom = sill;
  for (const [ax, r] of axles) {
    const dx = Math.abs(x - ax),
      radius = r + 35;
    if (dx < radius) bottom = Math.max(bottom, r + Math.sqrt(radius ** 2 - dx ** 2));
  }
  return { w, h, top, bottom };
}
function bodySection(x) {
  const { w, h, top, bottom: b } = flank(x);
  const half = [
    [0, top],
    [0.58 * w, top - 6],
    [0.83 * w, h + (top - h) * 0.72],
    [0.96 * w, h + 12],
    [w, h],
    [w * 0.998, h - (h - b) * 0.28],
    [w * 0.986, h - (h - b) * 0.62],
    [w * 0.95, b + 14],
    [w * 0.92, b],
  ];
  return [
    ...half
      .slice(1)
      .reverse()
      .map(([y, z]) => [x, -y, z]),
    ...half.map(([y, z]) => [x, y, z]),
  ];
}
const xs = new Set(stations.map((s) => s[0]));
for (const [x, r] of axles) {
  const radius = r + 35;
  for (let i = 0; i <= 32; i++) xs.add(x + radius * Math.cos((i * Math.PI) / 32));
  xs.add(x - radius - 0.2);
  xs.add(x + radius + 0.2);
}
const samples = [...xs].sort((a, b) => a - b);
let prev;
for (const x of samples) {
  const ring = bodySection(x);
  if (prev) join(prev, ring, 'paint', true);
  prev = ring;
}
face(bodySection(3).reverse());
face(bodySection(4513));

const canopy = [
  [530, 650, 983],
  [770, 671, 1045],
  [1050, 676, 1125],
  [1310, 662, 1190],
  [1530, 645, 1235],
  [1750, 626, 1268],
  [1900, 621, 1275],
  [2080, 624, 1260],
  [2250, 637, 1218],
  [2460, 664, 1119],
  [2700, 690, 1007],
  [2955, 710, 891],
];
function roof(x, side, t) {
  const [w, h] = section(canopy, x),
    { top } = flank(x);
  return [x, side * (w * (1 - t) + w * 0.78 * t), top - 13 + (h - top + 13) * t - 22 * t];
}
const cabinXs = [
  ...new Set([...canopy.map((v) => v[0]), 1150, 1190, 1580, 1610, 2170, 2210, 2860]),
].sort((a, b) => a - b);
for (const side of [-1, 1]) {
  for (let i = 1; i < cabinXs.length; i++) {
    const a = cabinXs[i - 1],
      b = cabinXs[i];
    const levels = [0, 0.09, 0.91, 1];
    for (let j = 1; j < levels.length; j++) {
      const glass = a >= 1310 && b <= 2170 && !(a >= 1580 && b <= 1610) && j === 2;
      join(
        levels.slice(j - 1, j + 1).map((t) => roof(a, side, t)),
        levels.slice(j - 1, j + 1).map((t) => roof(b, side, t)),
        glass ? 'glass' : 'paint',
      );
    }
    const cap = (x) => [
      roof(x, side, 1),
      [x, side * section(canopy, x)[0] * 0.68, section(canopy, x)[1] - 9],
      [x, 0, section(canopy, x)[1]],
    ];
    const wind = (a >= 2210 && b <= 2860) || (a >= 770 && b <= 1150);
    const ca = cap(a),
      cb = cap(b);
    join(ca.slice(0, 2), cb.slice(0, 2), 'paint');
    join(ca.slice(1), cb.slice(1), wind ? 'glass' : 'paint');
    // Front side quarter follows the windscreen down to the cowl.
    if (a >= 2210 && b <= 2860) {
      const patch = (x) =>
        [0.09, 0.9].map((t) => {
          const p = roof(x, side, t);
          p[1] += side;
          return p;
        });
      join(patch(a), patch(b), 'glass');
    }
  }
}
function wheel(x, r, y, width, side) {
  const n = 64;
  const ring = (radius, offset) =>
    Array.from({ length: n }, (_, i) => {
      const t = (2 * Math.PI * i) / n;
      return [x + radius * Math.cos(t), side * (y + offset), r + radius * Math.sin(t)];
    });
  face(
    ring(r + 34, -width / 2 + 3).map(([x, y, z]) => [x, y, Math.max(145, z)]),
    'dark',
  );
  const profile = [
    [209, -width / 2],
    [r - 17, -width / 2],
    [r, -width / 2 + 20],
    [r, width / 2 - 20],
    [r - 14, width / 2],
    [r - 34, width / 2 + 2],
    [220, width / 2 - 1],
  ];
  for (let i = 1; i < profile.length; i++)
    join(ring(...profile[i - 1]), ring(...profile[i]), 'rubber', true);
  const rim = width / 2;
  join(ring(220, rim - 1), ring(201, rim), 'alloy', true);
  join(ring(201, rim), ring(194, rim - 19), 'lip', true);
  face(ring(194, rim - 19), 'dark');
  face(ring(155, rim - 15), 'rotor');
  const point = (rad, t, d) => [x + rad * Math.cos(t), side * (y + d), r + rad * Math.sin(t)];
  face(
    [
      [120, 0],
      [146, 0.12],
      [144, 0.62],
      [109, 0.64],
    ].map(([s, t]) => point(s, t, rim - 10)),
    'caliper',
  );
  for (let k = 0; k < 5; k++) {
    const t = (k * Math.PI * 2) / 5;
    for (const split of [-1, 1])
      face(
        [
          [43, t - 0.21],
          [49, t + 0.22],
          [199, t + 0.19 * split + 0.055],
          [201, t + 0.19 * split - 0.06],
        ].map(([s, a]) => point(s, a, rim + 1)),
        'alloy',
      );
  }
  face(ring(49, rim + 3), 'rotor');
  face(ring(28, rim + 4), 'alloy');
}
for (const [x, r, y, w] of axles)
  for (const side of [-1, 1]) {
    part = 'wheel_' + x + '_' + (side > 0 ? 'L' : 'R');
    wheel(x, r, y, w, side);
  }
function panel(side, coords, mat, offset = 2) {
  face(
    coords.map(([x, z]) => [x, side * (flank(x).w + offset), z]),
    mat,
  );
}
for (const side of [-1, 1]) {
  part = 'trim';
  const seam = [
    [1560, 880],
    [1514, 604],
    [1586, 258],
    [2713, 252],
    [2789, 554],
    [2766, 870],
  ];
  for (let i = 1; i < seam.length; i++) {
    const [a, b] = seam.slice(i - 1, i + 1);
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      k = 7 / Math.hypot(dx, dz);
    panel(side, [a, b, [b[0] - dz * k, b[1] + dx * k], [a[0] - dz * k, a[1] + dx * k]], 'lip');
  }
  panel(
    side,
    [
      [1540, 220],
      [2850, 218],
      [3150, 258],
      [3110, 176],
      [1518, 169],
    ],
    'paint',
  );
  panel(
    side,
    [
      [1670, 774],
      [1837, 777],
      [1821, 749],
      [1664, 746],
    ],
    'lip',
  );
  panel(
    side,
    [
      [1679, 770],
      [1824, 773],
      [1812, 761],
      [1681, 757],
    ],
    'alloy',
    3,
  );
  panel(
    side,
    [
      [1400, 500],
      [1560, 543],
      [1515, 472],
      [1418, 426],
    ],
    'lip',
  );
  panel(
    side,
    [
      [4010, 687],
      [4130, 699],
      [4300, 596],
      [4382, 528],
      [4280, 539],
      [4115, 603],
    ],
    'lens',
  );
  panel(
    side,
    [
      [4160, 635],
      [4248, 621],
      [4295, 583],
      [4224, 597],
    ],
    'bright',
    4,
  );
  panel(
    side,
    [
      [126, 748],
      [325, 794],
      [305, 739],
      [144, 700],
    ],
    'red',
  );
  panel(
    side,
    [
      [4015, 420],
      [4163, 431],
      [4125, 329],
      [4001, 319],
    ],
    'dark',
  );
  // Headlamp buckets wrap from the fender across the sloped hood.
  const skin = (x, f, lift = 0) => {
    const { w, h, top } = flank(x);
    const [z] = section(
      [
        [0, top],
        [0.58, top - 6],
        [0.83, h + (top - h) * 0.72],
        [0.96, h + 12],
        [1, h],
      ],
      f,
    );
    return [x, side * w * f, z + lift];
  };
  const lensOutline = [
    [4035, 0.91],
    [4090, 0.77],
    [4205, 0.54],
    [4320, 0.51],
    [4372, 0.64],
    [4310, 0.84],
    [4210, 0.94],
  ];
  face(
    lensOutline.map(([x, f]) => skin(x, f, 5)),
    'lip',
  );
  face(
    lensOutline.map(([x, f]) => skin(4200 + (x - 4200) * 0.91, 0.76 + (f - 0.76) * 0.88, 10)),
    'lens',
  );
  for (const [cx, cf] of [
    [4160, 0.81],
    [4250, 0.65],
  ]) {
    face(
      Array.from({ length: 20 }, (_, i) =>
        skin(cx + 43 * Math.cos((i * Math.PI) / 10), cf + 0.05 * Math.sin((i * Math.PI) / 10), 17),
      ),
      'bright',
    );
  }
  // Cool sky reflected in the glazing; highlights follow the glass planes.
  for (const [a, b] of [
    [1470, 1490],
    [1970, 2004],
    [2020, 2031],
  ]) {
    const reflection = (x, t) => {
      const p = roof(x, side, t);
      p[1] += side * 2;
      return p;
    };
    face(
      [
        reflection(a, 0.14),
        reflection(b, 0.14),
        reflection(b + 112, 0.86),
        reflection(a + 112, 0.86),
      ],
      'reflection',
    );
  }
  for (const [start, end] of [
    [400, 1390],
    [1570, 2720],
    [2840, 3870],
  ]) {
    const edge = (x) => {
      const { w, h } = flank(x);
      return [
        [x, side * w, h],
        [x, side * (w - 0.8), h + 5],
      ];
    };
    const stations = [start, ...samples.filter((x) => x > start && x < end), end];
    for (let i = 1; i < stations.length; i++)
      join(edge(stations[i - 1]), edge(stations[i]), 'glint');
  }
  const mirror = (y, z, s) =>
    [
      [2610, 0],
      [2640, 29],
      [2760, 30],
      [2790, -4],
      [2730, -19],
      [2635, -14],
    ].map(([x, d]) => [x, side * y, z + d * s]);
  join(mirror(646, 930, 0.6), mirror(822, 944, 1), 'paint', true);
  face(mirror(822, 944, 1), 'paint');
}
// Rear bridge spoiler, two swept supports with a clear opening.
part = 'spoiler';
// Trace the stock bridge in the side elevation, with a curved return into the deck.
const bridge = [
  [753, 152, 584, 905, 25],
  [740, 154, 504, 976, 28],
  [714, 148, 410, 1060, 29],
  [681, 136, 345, 1137, 29],
  [634, 123, 305, 1188, 26],
  [540, 120, 286, 1208, 22],
  [0, 122, 282, 1221, 20],
];
for (const side of [-1, 1]) {
  let previous;
  for (const [y, back, front, z, r] of bridge) {
    const loop = Array.from({ length: 24 }, (_, i) => {
      const t = (i * Math.PI) / 12;
      return [(back + front + (front - back) * Math.cos(t)) / 2, side * y, z + r * Math.sin(t)];
    });
    if (previous) join(previous, loop, 'paint', true);
    else face(loop, 'paint');
    previous = loop;
  }
}
part = 'fascia';
for (const side of [-1, 1]) {
  const patch = (x, coords, mat) =>
    face(
      coords.map(([y, z]) => [x, side * y, z]),
      mat,
    );
  patch(
    4514,
    [
      [0, 381],
      [466, 377],
      [425, 233],
      [0, 232],
    ],
    'dark',
  );
  for (const h of [260, 287, 315])
    patch(
      4515,
      [
        [0, h],
        [435, h + 5],
        [435, h + 10],
        [0, h + 5],
      ],
      'lip',
    );
  // Four individual lenses beneath a common rounded housing on each side.
  const lamp = (x, y, z, ry, rz, mat) =>
    patch(
      x,
      Array.from({ length: 48 }, (_, i) => {
        const t = (i * Math.PI) / 24;
        return [y + ry * Math.cos(t), z + rz * Math.sin(t)];
      }),
      mat,
    );
  const housing = Array.from({ length: 48 }, (_, i) => {
    const t = (i * Math.PI) / 24,
      c = Math.cos(t),
      v = Math.sin(t);
    return [
      467 + 248 * Math.sign(c) * Math.abs(c) ** 0.48,
      628 + 60 * Math.sign(v) * Math.abs(v) ** 0.65,
    ];
  });
  patch(2, housing, 'lip');
  for (const [y, mat] of [
    [298, 'lens'],
    [409, 'red'],
    [523, 'red'],
    [636, 'amber'],
  ]) {
    lamp(1, y, 628, 48, 45, 'dark');
    lamp(0.5, y, 628, 42, 39, mat);
    lamp(0, y - 6, 642, 23, 5, 'lens');
  }
  patch(
    2,
    [
      [0, 468],
      [232, 468],
      [213, 334],
      [0, 334],
    ],
    'lip',
  );
}
const vertices = [],
  lookup = new Map(),
  lines = ['mtllib coupe.mtl'];
function index(p) {
  const coords = [(p[0] - 1015) / 1000, p[2] / 1000, -p[1] / 1000]
    .map((v) => v.toFixed(6))
    .join(' ');
  if (!lookup.has(coords)) {
    vertices.push('v ' + coords);
    lookup.set(coords, vertices.length);
  }
  return lookup.get(coords);
}
let group, previousMaterial;
for (const f of faces) {
  if (group !== f.part) {
    group = f.part;
    lines.push('g ' + group);
  }
  if (previousMaterial !== f.material) {
    previousMaterial = f.material;
    lines.push('usemtl ' + previousMaterial);
  }
  lines.push('f ' + f.points.map(index).join(' '));
}
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
await writeFile(
  path.join(out, 'coupe.obj'),
  [lines.shift(), ...vertices, ...lines].join('\n') + '\n',
);
await writeFile(
  path.join(out, 'coupe.mtl'),
  Object.entries(palette)
    .map(
      ([key, color]) =>
        'newmtl ' +
        key +
        '\nKd ' +
        rgb(color)
          .map((v) => (v / 255).toFixed(4))
          .join(' ') +
        '\nKs 0.18 0.18 0.18\nNs 42\nillum 2\n',
    )
    .join('\n'),
);

// Orthographic previews share the mesh with the editable model.
function render(yaw, elevation, width, height, padding = 12) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    u = Math.cos(elevation),
    v = Math.sin(elevation);
  const project = ([x, y, z]) => [
    x * c - y * s,
    (x * s + y * c) * v - z * u,
    (x * s + y * c) * u + z * v,
  ];
  const polygons = faces.map((f) => {
    const pts = f.points.map(project);
    const depth = pts.reduce((sum, p) => sum + p[2], 0) / pts.length;
    const [a, b, d] = pts;
    const cross = (i, j) => (b[i] - a[i]) * (d[j] - a[j]) - (b[j] - a[j]) * (d[i] - a[i]);
    let nx = cross(1, 2),
      ny = cross(2, 0),
      nz = cross(0, 1);
    const len = Math.hypot(nx, ny, nz) || 1;
    const orientation = nz < 0 ? -1 : 1;
    nx *= orientation / len;
    ny *= orientation / len;
    nz *= orientation / len;
    const light = 0.53 + 0.62 * Math.max(0, -0.24 * nx - 0.84 * ny + 0.56 * nz);
    const color = rgb(palette[f.material]).map((v) => Math.min(255, Math.round(v * light)));
    return { pts, depth, color };
  });
  const flat = polygons.flatMap((p) => p.pts);
  const bound = (i, fn) =>
    flat.reduce((a, p) => fn(a, p[i]), fn === Math.min ? Infinity : -Infinity);
  const l = bound(0, Math.min),
    r = bound(0, Math.max),
    t = bound(1, Math.min),
    b = bound(1, Math.max);
  const k = Math.min((width - padding * 2) / (r - l), (height - padding * 2) / (b - t));
  const data = Buffer.alloc(width * height * 4),
    zbuffer = new Float64Array(width * height).fill(-Infinity);
  for (const polygon of polygons) {
    const pts = polygon.pts.map(([x, y, z]) => [
      (x - (l + r) / 2) * k + width / 2,
      (y - (t + b) / 2) * k + height / 2,
      z,
    ]);
    const channels = polygon.color;
    for (let j = 1; j < pts.length - 1; j++) {
      const [a, b, c] = [pts[0], pts[j], pts[j + 1]];
      const area = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(area) < 1e-8) continue;
      for (
        let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
        y < Math.min(height, Math.ceil(Math.max(a[1], b[1], c[1])));
        y++
      ) {
        for (
          let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
          x < Math.min(width, Math.ceil(Math.max(a[0], b[0], c[0])));
          x++
        ) {
          const px = x + 0.5 - c[0],
            py = y + 0.5 - c[1];
          const u = ((b[1] - c[1]) * px + (c[0] - b[0]) * py) / area;
          const v = ((c[1] - a[1]) * px + (a[0] - c[0]) * py) / area;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const z = u * a[2] + v * b[2] + (1 - u - v) * c[2],
            idx = y * width + x;
          if (z < zbuffer[idx]) continue;
          zbuffer[idx] = z;
          for (let ch = 0; ch < 3; ch++) data[idx * 4 + ch] = channels[ch];
          data[idx * 4 + 3] = 255;
        }
      }
    }
  }
  return sharp(data, { raw: { width, height, channels: 4 } });
}
const views = [
  ['side', 0, 0, 840, 260],
  ['front-quarter', 0.65, 0.17, 840, 370],
  ['rear-quarter', -0.79, 0.18, 840, 370],
  ['top', 0, Math.PI / 2, 580, 270],
  ['front', Math.PI / 2, 0, 300, 235],
  ['rear', -Math.PI / 2, 0, 300, 235],
  ['sprite', 0, 0, 273, 80],
];
for (const [name, yaw, elev, w, h] of views)
  await render(yaw, elev, w, h, name === 'sprite' ? 2 : 10)
    .png()
    .toFile(path.join(out, name + '.png'));
const tiles = [
  ['side', 10, 0],
  ['front-quarter', 10, 265],
  ['rear-quarter', 855, 265],
  ['top', 955, 0],
  ['front', 110, 650],
  ['rear', 520, 650],
  ['sprite', 1120, 732],
];
await sharp({ create: { width: 1710, height: 900, channels: 3, background: '#c5c2b9' } })
  .composite(
    tiles.map(([name, left, top]) => ({ input: path.join(out, name + '.png'), left, top })),
  )
  .png()
  .toFile(path.join(out, 'study.png'));
console.log(vertices.length + ' vertices, ' + faces.length + ' faces');

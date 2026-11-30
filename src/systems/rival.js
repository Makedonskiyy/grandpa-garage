/** Путь и ускорение Палыча по времени после зелёного. */
const STEP = 1 / 120;
const SHIFTS = [1.5, 3.3, 5.8, 9.0];
const TAU = 4.4;

/** Докатывание до общей точки с сохранением скорости на входе и плавной остановкой. */
export function finishCoast(start, speed, stop) {
  const length = stop - start;
  const duration = Math.min(4, (2 * length) / speed);
  const slope = (speed * duration) / length;
  return {
    duration,
    at(time) {
      if (time >= duration) return { distance: stop, accel: 0 };
      const t = Math.max(0, time) / duration;
      return {
        distance: start + length * t * (slope + t * (3 - 2 * slope + t * (slope - 2))),
        accel: (length * (6 - 4 * slope + 6 * t * (slope - 2))) / duration ** 2,
      };
    },
  };
}

function acceleration(t) {
  if (t <= 0) return 0;
  // На старте сцепление схватывает постепенно. Во время смены передач тяга падает.
  let pull = ((1 - Math.exp(-t / 0.1)) * Math.exp(-t / TAU)) / TAU;
  for (const shift of SHIFTS) pull *= 1 - 0.94 * Math.exp(-(((t - shift) / 0.13) ** 2));
  return pull;
}

export function rivalProfile({ distance, time, reaction }) {
  // Интегрируем тягу, чтобы пауза при переключении не сбрасывала скорость.
  const n = Math.ceil((time + 20) / STEP);
  const speeds = new Float64Array(n + 1);
  const positions = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) {
    speeds[i] = speeds[i - 1] + acceleration((i - 0.5) * STEP) * STEP;
    positions[i] = positions[i - 1] + (speeds[i - 1] + speeds[i]) * 0.5 * STEP;
  }
  const duration = n * STEP;
  const elapsed = (t) => Math.max(0, t - reaction);
  const segment = (t) => Math.min(n - 1, Math.floor(t / STEP));
  const position = (t) => {
    if (t >= duration) return positions[n] + (t - duration) * speeds[n];
    const i = segment(t);
    const h = t - i * STEP;
    return positions[i] + (speeds[i] + ((speeds[i + 1] - speeds[i]) * h) / (2 * STEP)) * h;
  };
  const scale = distance / position(elapsed(time));
  return {
    at: (t) => position(elapsed(t)) * scale,
    speedAt(t) {
      const e = elapsed(t);
      if (e >= duration) return speeds[n] * scale;
      const i = segment(e);
      return (speeds[i] + (speeds[i + 1] - speeds[i]) * (e / STEP - i)) * scale;
    },
    accelAt: (t) => (elapsed(t) < duration ? acceleration(elapsed(t)) * scale : 0),
  };
}

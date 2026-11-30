/** Короткая волна давления и затухающий низкий резонанс выхлопной трубы. */
export function backfireSample(sampleRate) {
  const samples = new Float32Array(Math.round(sampleRate * 0.24));
  let seed = 13;
  let low = 0;
  let mid = 0;
  const lowPass = 1 - Math.exp((-2 * Math.PI * 360) / sampleRate);
  const midPass = 1 - Math.exp((-2 * Math.PI * 1700) / sampleRate);
  for (let i = 0; i < samples.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const noise = seed / 0x80000000 - 1;
    low += (noise - low) * lowPass;
    mid += (noise - mid) * midPass;
    const t = i / sampleRate;
    const boom = Math.sin(2 * Math.PI * (109 * t + 2.2 * -Math.expm1(-t / 0.06)));
    const body = (boom * 0.7 + low * 0.65) * Math.exp(-29 * t);
    const crack = (mid - low) * 0.56 * Math.exp(-125 * t);
    samples[i] = (body + crack) * Math.min(1, t / 0.0015);
  }
  return samples;
}

/** Один хлопок после нагрузки, с паузой между срабатываниями. */
export function createBackfireTrigger() {
  let loaded = false;
  let previousRev = 0;
  let previousGear = 0;
  let nextAt = 0;
  return (run, gas) => {
    const rev = run.rpm / run.stats.redline;
    const upshift = previousGear > 0 && run.gear > previousGear && run.shiftTimer > 0;
    const hot = Math.max(rev, previousRev) >= 0.55;
    previousRev = rev;
    previousGear = run.gear;
    if (!run.started || run.done || run.gear <= 0) {
      loaded = false;
      return false;
    }
    if (gas >= 0.55 && rev >= 0.55 && run.shiftTimer <= 0) loaded = true;
    if (!loaded || (!upshift && gas > 0.18)) return false;
    loaded = false;
    if (!hot || run.t < nextAt) return false;
    nextAt = run.t + 0.36;
    return true;
  };
}

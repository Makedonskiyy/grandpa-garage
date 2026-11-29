// A four-stroke inline six fires three times per crank revolution.
export function createEngineVoice(context, destination, build = {}) {
  const turbo = build.engine === 'engine_turbo';
  const tuned = build.engine === 'engine_tuned';
  const chip = build.ecu === 'ecu_chip';
  const induction = build.intake === 'intake_cold' ? 1 : build.intake === 'intake_filter' ? 0.5 : 0;
  const pipe =
    build.exhaust === 'exhaust_straight' ? 1 : build.exhaust === 'exhaust_sport' ? 0.55 : 0;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 0.55;
  const output = context.createGain();
  output.gain.value = 0;
  const ignition = context.createGain();
  filter.connect(ignition);
  ignition.connect(output);
  output.connect(destination);
  const sources = [];

  function oscillator(type, gain, target) {
    const osc = context.createOscillator();
    osc.type = type;
    const level = context.createGain();
    level.gain.value = gain;
    osc.connect(level);
    level.connect(target);
    sources.push(osc);

    osc.start();
    return { osc, level };
  }
  const exhaust = oscillator('sine', 0.65, filter);
  const harmonics = Float32Array.from([
    0,
    1,
    tuned ? 0.92 : turbo ? 0.34 : 0.53,
    (tuned ? 0.67 : 0.32) + pipe * 0.4,
    0.24 + pipe * 0.18,
    0.12 + pipe * 0.42,
    0.13,
    0.09,
    0.06,
    0.04,
  ]);
  exhaust.osc.setPeriodicWave(
    context.createPeriodicWave(new Float32Array(harmonics.length), harmonics),
  );
  const crank = oscillator('triangle', 0, filter);
  const whistle = turbo ? oscillator('sine', 0, output) : null;
  const cut = oscillator('sine', 0, ignition.gain);
  cut.osc.frequency.value = chip ? 12 : 8;
  const exhaustResonance = oscillator('sine', 0, filter);
  const hiss = context.createBufferSource();
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  hiss.buffer = buffer;
  hiss.loop = true;
  const intake = context.createBiquadFilter();
  intake.type = 'bandpass';
  intake.Q.value = 0.8;
  const air = context.createGain();
  air.gain.value = 0;
  hiss.connect(intake);
  intake.connect(air);
  air.connect(output);
  hiss.start();
  let boost = 0;
  let lastTime = context.currentTime;
  let stopped = false;
  return {
    update(run, input = {}) {
      if (stopped) return;
      const rpm = Math.max(500, Math.min(run.rpm, run.stats.redline));
      const rev = Math.min(1, rpm / run.stats.redline);
      const gas = Math.min(1, Math.max(0, input.gas ?? 0));
      const load = gas * (run.shiftTimer > 0 ? 0.1 : 1);
      const overrun = run.gear > 0 ? rev * (1 - load) : 0;
      const now = context.currentTime;
      const idle = (1 - load) * Math.max(0, 1 - Math.max(0, rpm - 900) / 650);
      // На холостых тюнинговый мотор пульсирует сильнее, турбо звучит низко и ровнее.
      const pulseRate = tuned ? 4.6 : turbo ? 3.2 : 5.4;
      const pulseDepth = tuned ? 0.11 : turbo ? 0.045 : 0.024;
      const idlePulse = Math.sin(now * 2 * Math.PI * pulseRate) * pulseDepth * idle;
      const set = (param, value, tau = 0.04) => param.setTargetAtTime(value, now, tau);
      const limiterLoad = gas * Math.max(0, Math.min(1, (rev - 0.98) / 0.02));
      set(ignition.gain, 1 - limiterLoad * 0.12 + idlePulse);
      set(cut.level.gain, limiterLoad * 0.085);
      set(exhaustResonance.osc.frequency, rpm / 10);
      set(exhaustResonance.level.gain, load * (pipe * 0.13 + induction * 0.05));
      set(exhaust.osc.frequency, rpm / 20);
      set(crank.osc.frequency, rpm / 30);
      set(crank.level.gain, (turbo ? 0.32 : tuned ? 0.23 : 0.19) * (1 + idle * 0.3));
      set(
        filter.frequency,
        310 +
          400 * rev +
          load * (780 + 650 * pipe + (tuned ? 260 : 0)) +
          180 * pipe +
          idle * (tuned ? 140 : 0),
      );
      set(intake.frequency, 360 + rev * (620 + induction * 450));
      set(air.gain, 0.006 + load * (0.024 + induction * 0.09), 0.09);
      set(output.gain, (0.13 + load * 0.16 + overrun * 0.045) * (1 + pipe * 0.18));
      if (whistle) {
        const demand = Math.min(1, Math.max(0, (rpm - 2500) / 3600)) * load;
        boost += (demand - boost) * (1 - Math.exp(-(now - lastTime) / 0.25));
        lastTime = now;
        set(whistle.osc.frequency, 760 + boost * 920, 0.14);
        set(whistle.level.gain, boost * 0.048, 0.12);
      }
    },
    stop() {
      if (stopped) return;
      stopped = true;
      output.gain.cancelScheduledValues(context.currentTime);
      output.gain.setTargetAtTime(0, context.currentTime, 0.008);
      for (const source of [...sources, hiss]) {
        source.onended = () => source.disconnect();
        source.stop(context.currentTime + 0.06);
      }
    },
  };
}

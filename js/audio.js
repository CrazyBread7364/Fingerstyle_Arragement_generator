// Sonido de cuerda pulsada (Karplus-Strong) con Web Audio.
(function (root) {
  'use strict';
  let ctx = null;
  let out = null;
  const buffers = new Map();
  let strings = {};

  function context() {
    if (!ctx) {
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      out = ctx.createDynamicsCompressor();
      out.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function buffer(midi) {
    if (buffers.has(midi)) return buffers.get(midi);
    const rate = ctx.sampleRate;
    const period = Math.round(rate / (440 * 2 ** ((midi - 69) / 12)));
    const data = new Float32Array(Math.floor(rate * 2.2));
    let previous = 0;
    for (let i = 0; i < period; i++) {
      previous = (previous + (Math.random() * 2 - 1)) / 2;
      data[i] = previous * 1.6;
    }
    for (let i = period; i < data.length; i++) {
      data[i] = (data[i - period] + data[i - period + 1 < i ? i - period + 1 : i - period]) * 0.498;
    }
    const b = ctx.createBuffer(1, data.length, rate);
    b.getChannelData(0).set(data);
    buffers.set(midi, b);
    return b;
  }

  // Cada cuerda solo puede sonar una nota: la nueva apaga la anterior.
  function pluck(midi, string, when, volume) {
    if (!context()) return;
    const t = Math.max(when || ctx.currentTime, ctx.currentTime);
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer(midi);
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(out);
    const old = strings[string];
    if (old) old.gain.gain.setTargetAtTime(0, t, 0.015);
    strings[string] = { source, gain };
    source.start(t);
  }

  function stop() {
    for (const { source } of Object.values(strings)) {
      try { source.stop(); } catch { /* ya había terminado */ }
    }
    strings = {};
  }

  root.Audio2 = { context, pluck, stop };
})(window);

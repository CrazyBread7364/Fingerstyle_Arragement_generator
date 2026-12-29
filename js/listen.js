// Estima los acordes de una grabación: cromagrama + plantillas de acordes mayores y menores.
(function (root) {
  'use strict';
  const T = typeof module !== 'undefined' ? require('./theory.js') : root.Theory;
  const SIZE = 4096;
  const HOP = 1024;
  const RATE = 11025;

  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const angle = (-2 * Math.PI) / len;
      const wr = Math.cos(angle);
      const wi = Math.sin(angle);
      for (let i = 0; i < n; i += len) {
        let cr = 1;
        let ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = i + k;
          const b = a + len / 2;
          const xr = re[b] * cr - im[b] * ci;
          const xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
          [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
        }
      }
    }
  }

  function downsample(samples, rate) {
    if (rate <= RATE) return { data: samples, rate };
    const ratio = rate / RATE;
    const data = new Float32Array(Math.floor(samples.length / ratio));
    for (let i = 0; i < data.length; i++) {
      const from = Math.floor(i * ratio);
      const to = Math.floor((i + 1) * ratio);
      let sum = 0;
      for (let j = from; j < to; j++) sum += samples[j];
      data[i] = sum / (to - from);
    }
    return { data, rate: RATE };
  }

  // Por cada ventana: energía por nota, energía del bajo.
  async function frames(data, rate, progress) {
    const window = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
    const list = [];
    for (let start = 0; start + SIZE <= data.length; start += HOP) {
      const re = new Float32Array(SIZE);
      const im = new Float32Array(SIZE);
      for (let i = 0; i < SIZE; i++) re[i] = data[start + i] * window[i];
      fft(re, im);
      const mag = new Float32Array(SIZE / 2);
      for (let k = 1; k < SIZE / 2; k++) mag[k] = Math.hypot(re[k], im[k]);
      const chroma = new Float32Array(12);
      const bass = new Float32Array(12);
      for (let k = 2; k < SIZE / 2 - 1; k++) {
        const hz = (k * rate) / SIZE;
        // Solo picos del espectro: así el ruido y la percusión pesan menos.
        if (hz < 60 || hz > 2000 || mag[k] <= mag[k - 1] || mag[k] < mag[k + 1]) continue;
        const shift = (0.5 * (mag[k - 1] - mag[k + 1])) / (mag[k - 1] - 2 * mag[k] + mag[k + 1] || 1);
        const pc = T.mod(Math.round(69 + 12 * Math.log2(((k + shift) * rate) / SIZE / 440)));
        chroma[pc] += Math.sqrt(mag[k]);
        if (hz < 220) bass[pc] += Math.sqrt(mag[k]);
      }
      list.push({ chroma, bass });
      if (progress && list.length % 200 === 0) {
        progress(start / data.length);
        await new Promise((resolve) => setTimeout(resolve));
      }
    }
    return list;
  }

  // Tempo por autocorrelación de los ataques, con preferencia suave por ~100 ppm.
  // Usa su propia envolvente, más fina que las ventanas de los acordes.
  function tempo(data, rate) {
    const step = 128;
    const onset = [];
    let previous = 0;
    for (let start = 0; start + step <= data.length; start += step) {
      let sum = 0;
      for (let i = start; i < start + step; i++) sum += data[i] * data[i];
      const level = Math.log(1 + 100 * Math.sqrt(sum / step));
      onset.push(Math.max(0, level - previous));
      previous = level;
    }
    // Suavizado corto para tolerar ataques que caen entre dos casillas.
    const soft = onset.map((v, i) => v + 0.6 * ((onset[i - 1] || 0) + (onset[i + 1] || 0)));
    const at = (lag) => {
      const low = Math.floor(lag);
      const part = lag - low;
      let sum = 0;
      for (let i = 0; i + low + 1 < soft.length; i++) sum += soft[i] * (soft[i + low] * (1 - part) + soft[i + low + 1] * part);
      return sum / Math.max(1, soft.length - low);
    };
    let best = 100;
    let score = 0;
    for (let bpm = 60; bpm <= 180; bpm++) {
      const lag = (60 / bpm) * (rate / step);
      const value = (at(lag) + 0.5 * at(lag * 2)) * Math.exp(-0.5 * (Math.log2(bpm / 100) / 0.9) ** 2);
      if (value > score) { score = value; best = bpm; }
    }
    return best;
  }

  function classify(chroma, bass) {
    const norm = Math.hypot(...chroma);
    const low = bass.reduce((a, b) => a + b, 0) || 1;
    let best = null;
    let top = 0;
    for (let root = 0; root < 12; root++) {
      for (const quality of ['', 'm']) {
        const tones = T.QUALITIES[quality].map((i) => (root + i) % 12);
        const value = tones.reduce((a, pc) => a + chroma[pc], 0) / (norm * Math.sqrt(3) || 1) + (0.15 * bass[root]) / low;
        if (value > top) { top = value; best = { root, quality }; }
      }
    }
    return best;
  }

  // Devuelve { bpm, text, bars }: texto listo para el cuadro de acordes.
  async function analyze(samples, sampleRate, options = {}) {
    const meter = options.meter || 4;
    const { data, rate } = downsample(samples, sampleRate);
    const list = await frames(data, rate, options.progress);
    const peak = list.reduce((a, f) => Math.max(a, f.chroma.reduce((x, y) => x + y, 0)), 0);
    const loud = (f) => f.chroma.reduce((x, y) => x + y, 0) > peak * 0.15;
    const first = list.findIndex(loud);
    if (first < 0) return { bpm: 0, text: '', bars: 0 };
    let last = list.length - 1;
    while (!loud(list[last])) last--;
    const bpm = options.bpm || tempo(data, rate);
    const perBar = ((meter * 60) / bpm) * (rate / HOP);
    const count = Math.max(1, Math.round((last - first + 1) / perBar));
    const flats = [];
    const found = [];
    for (let bar = 0; bar < count; bar++) {
      // Dos mitades por compás, para cazar cambios a mitad.
      const halves = [0, 1].map((half) => {
        const from = first + Math.round((bar + half / 2) * perBar);
        const to = Math.min(last + 1, first + Math.round((bar + (half + 1) / 2) * perBar));
        const chroma = new Float32Array(12);
        const bass = new Float32Array(12);
        for (let i = from; i < to; i++) {
          for (let pc = 0; pc < 12; pc++) { chroma[pc] += list[i].chroma[pc]; bass[pc] += list[i].bass[pc]; }
        }
        return { chroma, bass, chord: classify(chroma, bass) };
      });
      const sum = (key) => halves[0][key].map((v, i) => v + halves[1][key][i]);
      const whole = classify(sum('chroma'), sum('bass'));
      const [a, b] = halves.map((h) => h.chord);
      const split = a && b && (a.root !== b.root || a.quality !== b.quality) && meter === 4
        && whole && [a, b].some((c) => c.root !== whole.root);
      found.push(split ? [a, b] : whole ? [whole] : []);
      flats.push(...found[found.length - 1]);
    }
    const key = T.detectKey(flats.map((c) => T.parseChord(T.noteName(c.root) + c.quality)));
    const useFlats = T.usesFlats(key);
    const bars = found.filter((b) => b.length).map((b) => b.map((c) => T.noteName(c.root, useFlats) + c.quality).join(' '));
    const lines = [];
    for (let i = 0; i < bars.length; i += 4) lines.push(`| ${bars.slice(i, i + 4).join(' | ')} |`);
    return { bpm: Math.round(bpm), text: lines.join('\n'), bars: bars.length };
  }

  const api = { analyze };
  root.Listen = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

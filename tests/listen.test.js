const test = require('node:test');
const assert = require('node:assert');
const Listen = require('../js/listen.js');

// Rasgueos sintéticos: cuatro por compás, con armónicos.
function render(chords, bpm, rate = 44100) {
  const beat = Math.round((60 / bpm) * rate);
  const out = new Float32Array(chords.length * 4 * beat);
  chords.forEach((notes, bar) => {
    for (let b = 0; b < 4; b++) {
      for (let i = 0; i < beat; i++) {
        const t = i / rate;
        let v = 0;
        for (const midi of notes) {
          const hz = 440 * 2 ** ((midi - 69) / 12);
          for (let h = 1; h <= 3; h++) v += Math.sin(2 * Math.PI * hz * h * t) / h;
        }
        out[(bar * 4 + b) * beat + i] = v * 0.1 * Math.exp(-3 * t);
      }
    }
  });
  return out;
}

const C = [48, 60, 64, 67];
const G = [43, 59, 62, 67];
const Am = [45, 57, 60, 64];
const F = [41, 57, 60, 65];

test('reconoce una progresión y su tempo', async () => {
  const result = await Listen.analyze(render([C, G, Am, F, C, G, Am, F], 96), 44100);
  assert.ok(Math.abs(result.bpm - 96) <= 2, `bpm ${result.bpm}`);
  assert.equal(result.text, '| C | G | Am | F |\n| C | G | Am | F |');
});

test('con silencio no inventa acordes', async () => {
  const result = await Listen.analyze(new Float32Array(44100 * 3), 44100);
  assert.equal(result.bars, 0);
});

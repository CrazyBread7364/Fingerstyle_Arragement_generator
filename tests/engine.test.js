const test = require('node:test');
const assert = require('node:assert');
const T = require('../js/theory.js');
const V = require('../js/voicings.js');
const A = require('../js/arranger.js');

const shape = (name) => V.generate(T.parseChord(name), 'standard')[0].frets.map((f) => (f === null ? 'x' : f)).join('');

test('lee acordes en cifrado inglés y en español', () => {
  assert.equal(T.parseChord('Lam').root, 9);
  assert.equal(T.parseChord('Lam').quality, 'm');
  assert.equal(T.parseChord('Sol7').root, 7);
  assert.equal(T.parseChord('Sib').root, 10);
  assert.equal(T.parseChord('Dom7').quality, 'm7');
  assert.equal(T.parseChord('Fadd9').quality, 'add9');
  assert.equal(T.parseChord('Faug').quality, 'aug');
  assert.equal(T.parseChord('D/F#').bass, 6);
  assert.equal(T.parseChord('hola'), null);
});

test('las pisadas abiertas habituales salen primero', () => {
  const expected = { C: 'x32010', G: '320003', Am: 'x02210', D: 'xx0232', E: '022100', Em: '022000', A: 'x02220', Dm: 'xx0231', B7: 'x21202', F: '133211' };
  for (const [name, frets] of Object.entries(expected)) assert.equal(shape(name), frets, name);
});

test('toda pisada usa solo notas del acorde y empieza por el bajo', () => {
  for (const name of ['Cmaj7', 'F#m7', 'Bbdim', 'Gsus4', 'D/F#', 'E9', 'A5']) {
    for (const tuning of Object.keys(V.TUNINGS)) {
      const chord = T.parseChord(name);
      for (const v of V.generate(chord, tuning)) {
        const notes = v.frets.map((f, s) => (f === null ? null : (V.TUNINGS[tuning].midi[s] + f) % 12)).filter((n) => n !== null);
        assert.ok(notes.every((n) => chord.tones.includes(n)), `${name} ${tuning}`);
        assert.equal(notes[0], chord.bass, `${name} ${tuning}`);
        assert.ok(v.count <= 4);
      }
    }
  }
});

test('detecta la tonalidad y señala lo que se sale', () => {
  const key = T.detectKey(['C', 'G', 'Am', 'F'].map(T.parseChord));
  assert.deepEqual(key, { tonic: 0, mode: 'major' });
  assert.deepEqual(T.detectKey(['Am', 'F', 'G', 'E', 'Am'].map(T.parseChord)), { tonic: 9, mode: 'minor' });
  assert.equal(T.analyzeChord(T.parseChord('Am'), key).roman, 'vi');
  assert.equal(T.analyzeChord(T.parseChord('A7'), key).status, 'prestado');
  assert.equal(T.analyzeChord(T.parseChord('F#'), key).status, 'fuera');
});

test('lee secciones, barras y repeticiones', () => {
  const { bars, errors } = A.parseSong('[Verso] | C G | Am | % |\n[Coro]\nF xyz');
  assert.equal(bars.length, 4);
  assert.deepEqual(bars[0], { section: 'Verso', chords: ['C', 'G'] });
  assert.deepEqual(bars[2].chords, ['Am']);
  assert.equal(bars[3].section, 'Coro');
  assert.deepEqual(errors, ['xyz']);
});

test('la melodía sugerida no se sale del tono ni del acorde', () => {
  const bars = A.parseSong('C G Am F E7 Am').bars.map((b) => A.makeBar(b, 'travis'));
  const key = { tonic: 0, mode: 'major' };
  for (let seed = 1; seed <= 30; seed++) {
    A.suggestMelody(bars, 4, 'standard', key, seed).forEach((mel, i) => {
      for (const [id, f] of Object.entries(mel)) {
        const [step, s] = id.split(':').map(Number);
        const chord = T.parseChord(bars[i].chords[A.chordIndexAt(bars[i], step, 4)]);
        assert.notEqual(T.noteStatus(V.TUNINGS.standard.midi[s] + f, chord, key), 'fuera');
      }
    });
  }
});

test('nunca hay dos notas en la misma cuerda a la vez y la tab se genera', () => {
  for (const pattern of Object.keys(A.PATTERNS)) {
    for (const meter of A.PATTERNS[pattern].meters) {
      const bar = A.makeBar({ section: '', chords: ['C', 'G'] }, pattern);
      bar.mel['0:5'] = 3;
      const notes = A.barNotes(bar, meter, 'standard');
      assert.equal(new Set(notes.map((n) => `${n.step}:${n.s}`)).size, notes.length);
      const tab = A.toTextTab({ title: 't', meter, bpm: 80, tuning: 'standard', capo: 0, bars: [bar] });
      assert.match(tab, /e \|/);
    }
  }
});

test('una nota añadida en las graves cuenta como bajo y no borra el relleno', () => {
  const bar = A.makeBar({ section: '', chords: ['Am'] }, 'arpegio');
  bar.mel['2:1'] = 2;
  const here = A.barNotes(bar, 4, 'standard').filter((n) => n.step === 2);
  assert.deepEqual(here.map((n) => n.role).sort(), ['bajo', 'relleno']);
});

test('coloca una melodía escrita por notas, descontando la cejilla', () => {
  const bar = A.makeBar({ section: '', chords: ['Am'] }, 'bajo');
  bar.mel['7:1'] = 3;
  const key = { tonic: 9, mode: 'minor' };
  const { mel, errors } = A.placeMelody(bar, 'la - do fa# ?', { meter: 4, tuning: 'standard', capo: 5, key, lock: true });
  const sounding = Object.entries(mel).filter(([id]) => id !== '7:1')
    .map(([id, f]) => (V.TUNINGS.standard.midi[Number(id.split(':')[1])] + f + 5) % 12);
  assert.deepEqual(sounding, [9, 0]);
  assert.equal(mel['7:1'], 3);
  assert.deepEqual(errors, ['fa# (fuera del tono)', '?']);
});

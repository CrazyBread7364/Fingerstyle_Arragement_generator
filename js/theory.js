// Teoría musical: acordes, escalas, tonalidad. Sin dependencias.
(function (root) {
  'use strict';
  const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const ES = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
  const BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const SPANISH = [['sol', 'G'], ['do', 'C'], ['re', 'D'], ['mi', 'E'], ['fa', 'F'], ['la', 'A'], ['si', 'B']];

  const QUALITIES = {
    '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11],
    sus2: [0, 2, 7], sus4: [0, 5, 7], '7sus4': [0, 5, 7, 10], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9],
    add9: [0, 4, 7, 2], madd9: [0, 3, 7, 2], 9: [0, 4, 7, 10, 2], m9: [0, 3, 7, 10, 2],
    maj9: [0, 4, 7, 11, 2], dim: [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10],
    aug: [0, 4, 8], 5: [0, 7],
  };
  const ALIASES = {
    maj: '', M: '', min: 'm', '-': 'm', min7: 'm7', '-7': 'm7', M7: 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7',
    sus: 'sus4', '°': 'dim', '°7': 'dim7', 'ø': 'm7b5', 'ø7': 'm7b5', '+': 'aug', m7add11: 'm7',
  };

  const mod = (n) => ((n % 12) + 12) % 12;
  const accidental = (s) => (s === '#' || s === '♯' ? 1 : s === 'b' || s === '♭' ? -1 : 0);

  // Lee "Am", "F#m7", "Sib", "Lam", "Sol7", "D/F#". Devuelve null si no lo entiende.
  function parseNote(text) {
    const low = text.toLowerCase();
    // "Faug" y "Fadd9" son Fa con sufijo inglés, no el nombre "Fa".
    const english = /^f(aug|add)/i.test(text);
    let letter = null;
    let length = 0;
    if (!english) {
      for (const [name, l] of SPANISH) {
        if (low.startsWith(name)) { letter = l; length = name.length; break; }
      }
    }
    if (!letter) {
      const first = text.charAt(0).toUpperCase();
      if (!(first in BASE)) return null;
      letter = first;
      length = 1;
    }
    const acc = accidental(text.charAt(length));
    if (acc) length += 1;
    return { pc: mod(BASE[letter] + acc), flat: acc < 0, length };
  }

  function parseChord(input) {
    const text = String(input).trim().replace(/[()]/g, '');
    const [main, bassText, ...extra] = text.split('/');
    if (extra.length) return null;
    const note = parseNote(main || '');
    if (!note) return null;
    let q = main.slice(note.length);
    if (q in ALIASES) q = ALIASES[q];
    if (!(q in QUALITIES)) return null;
    let bass = note.pc;
    if (bassText !== undefined) {
      const b = parseNote(bassText);
      if (!b || b.length !== bassText.length) return null;
      bass = b.pc;
    }
    const tones = QUALITIES[q].map((i) => mod(note.pc + i));
    if (!tones.includes(bass)) tones.push(bass);
    return { name: text, root: note.pc, quality: q, bass, tones, flat: note.flat, intervals: QUALITIES[q] };
  }

  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  const MINOR = [0, 2, 3, 5, 7, 8, 10];
  const FLAT_KEYS = { major: [5, 10, 3, 8, 1], minor: [2, 7, 0, 5, 10, 3] };

  const scaleOf = (key) => (key.mode === 'major' ? MAJOR : MINOR).map((i) => mod(key.tonic + i));
  const usesFlats = (key) => FLAT_KEYS[key.mode].includes(key.tonic);
  const noteName = (pc, flats) => (flats ? FLATS : SHARPS)[mod(pc)];
  const noteNameEs = (pc, flats) => { const n = noteName(pc, flats); return ES[n[0]] + n.slice(1); };
  const keyName = (key) => `${noteNameEs(key.tonic, usesFlats(key))} ${key.mode === 'major' ? 'mayor' : 'menor'}`;

  const DEGREES = {
    major: [['I', ''], ['ii', 'm'], ['iii', 'm'], ['IV', ''], ['V', ''], ['vi', 'm'], ['vii°', 'dim']],
    minor: [['i', 'm'], ['ii°', 'dim'], ['III', ''], ['iv', 'm'], ['v', 'm'], ['VI', ''], ['VII', '']],
  };

  function diatonicChords(key) {
    const flats = usesFlats(key);
    const list = scaleOf(key).map((pc, i) => ({
      name: noteName(pc, flats) + DEGREES[key.mode][i][1], roman: DEGREES[key.mode][i][0],
    }));
    // En menor el quinto grado mayor (menor armónica) es de uso común.
    if (key.mode === 'minor') list.push({ name: noteName(key.tonic + 7, flats), roman: 'V' });
    return list;
  }

  // status: 'dentro' (diatónico), 'prestado' (color habitual), 'fuera'.
  function analyzeChord(chord, key) {
    const scale = scaleOf(key);
    const degree = scale.indexOf(chord.root);
    const rel = mod(chord.root - key.tonic);
    const minorish = /^m(?!aj)|dim/.test(chord.quality);
    if (chord.tones.every((t) => scale.includes(t))) {
      return { status: 'dentro', roman: DEGREES[key.mode][degree][0] };
    }
    if (key.mode === 'minor' && rel === 7 && !minorish) return { status: 'dentro', roman: 'V' };
    if (!minorish && (chord.quality === '7' || chord.quality === '') && scale.includes(mod(chord.root + 5))
        && scale.includes(chord.root) && mod(chord.root + 5) !== key.tonic) {
      return { status: 'prestado', roman: 'dominante secundario' };
    }
    if (key.mode === 'major' && ((rel === 10 && !minorish) || (rel === 8 && !minorish) || (rel === 5 && minorish))) {
      return { status: 'prestado', roman: 'prestado del menor' };
    }
    return { status: 'fuera', roman: 'fuera del tono' };
  }

  function detectKey(chords) {
    let best = { tonic: 0, mode: 'major' };
    let bestScore = -Infinity;
    for (const mode of ['major', 'minor']) {
      for (let tonic = 0; tonic < 12; tonic++) {
        const key = { tonic, mode };
        let score = 0;
        chords.forEach((c, i) => {
          const status = analyzeChord(c, key).status;
          score += status === 'dentro' ? 3 : status === 'prestado' ? 1 : -2;
          const tonicQuality = mode === 'minor' ? /^m(?!aj)/.test(c.quality) : !/^m(?!aj)|dim/.test(c.quality);
          if (c.root === tonic && tonicQuality) {
            score += 0.5;
            if (i === 0) score += 2;
            if (i === chords.length - 1) score += 1.5;
          }
        });
        if (score > bestScore) { bestScore = score; best = key; }
      }
    }
    return best;
  }

  // 'acorde', 'escala' o 'fuera'.
  function noteStatus(pc, chord, key) {
    if (chord && chord.tones.includes(mod(pc))) return 'acorde';
    return scaleOf(key).includes(mod(pc)) ? 'escala' : 'fuera';
  }

  const api = {
    QUALITIES, mod, parseNote, parseChord, scaleOf, usesFlats, noteName, noteNameEs, keyName,
    diatonicChords, analyzeChord, detectKey, noteStatus,
  };
  root.Theory = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

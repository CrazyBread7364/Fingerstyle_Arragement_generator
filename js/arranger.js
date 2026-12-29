// El arreglo: compases, patrones de fingerstyle, melodía y tablatura.
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined';
  const T = isNode ? require('./theory.js') : root.Theory;
  const V = isNode ? require('./voicings.js') : root.Voicings;

  const PATTERNS = {
    simple: { label: 'Fácil: bajo y pellizco', meters: [3, 4] },
    arpegio: { label: 'Arpegio p-i-m-a', meters: [3, 4] },
    travis: { label: 'Travis (bajo alterno)', meters: [4] },
    balada: { label: 'Balada', meters: [4] },
    vals: { label: 'Vals', meters: [3] },
    bloque: { label: 'Acordes en bloque', meters: [3, 4] },
    bajo: { label: 'Solo bajo (para la melodía)', meters: [3, 4] },
    vacio: { label: 'Vacío (lo armo yo)', meters: [3, 4] },
  };

  const stepsPerBar = (meter) => meter * 2;

  // "[Verso] | C G | Am |" o "C G Am F". Con barras, cada barra es un compás.
  function parseSong(text) {
    const bars = [];
    const errors = [];
    let section = '';
    const marked = String(text).replace(/\[([^\]]*)\]/g, (_, name) => `\n§${name.trim()}\n`);
    for (const line of marked.split('\n')) {
      if (line.startsWith('§')) { section = line.slice(1); continue; }
      const hasBars = line.includes('|');
      const groups = hasBars ? line.split('|') : line.trim().split(/\s+/);
      for (const group of groups) {
        const names = group.trim().split(/\s+/).filter((n) => n && n !== '-' && n !== '%');
        if (group.trim() === '%' && bars.length) {
          bars.push({ section, chords: bars[bars.length - 1].chords.slice() });
          continue;
        }
        const good = names.filter((n) => {
          const ok = T.parseChord(n);
          if (!ok) errors.push(n);
          return ok;
        });
        if (good.length) bars.push({ section, chords: good.slice(0, 4) });
      }
    }
    return { bars, errors };
  }

  function makeBar(parsed, pattern) {
    return { section: parsed.section, chords: parsed.chords, shapes: parsed.chords.map(() => 0), pattern, mel: {}, off: {} };
  }

  const chordIndexAt = (bar, step, meter) => Math.min(
    bar.chords.length - 1, Math.floor((step * bar.chords.length) / stepsPerBar(meter)),
  );

  function shapeFor(bar, index, tuning) {
    const chord = T.parseChord(bar.chords[index]);
    const list = V.generate(chord, tuning);
    return { chord, list, shape: list[bar.shapes[index] % Math.max(list.length, 1)] || null };
  }

  function roles(shape, chord, tuning) {
    const midi = V.TUNINGS[tuning].midi;
    const sounding = [0, 1, 2, 3, 4, 5].filter((s) => shape.frets[s] !== null);
    const bass = sounding[0];
    const lower = sounding.filter((s) => s > bass && s <= Math.max(3, bass + 1));
    const fifth = T.mod(chord.root + 7);
    const alt = lower.find((s) => T.mod(midi[s] + shape.frets[s]) === fifth) ?? lower[0] ?? bass;
    const top = sounding.filter((s) => s > bass).slice(-3);
    while (top.length < 3) top.unshift(top[0] ?? bass);
    return { bass, alt, t3: top[0], t2: top[1], t1: top[2] };
  }

  // Cada paso es una corchea: lista de claves de cuerda que se tocan.
  const GRIDS = {
    simple: { 4: ['bass', '', 't2 t1', '', 'alt', '', 't2 t1', ''], 3: ['bass', '', 't2 t1', '', 't2 t1', ''] },
    arpegio: { 4: ['bass', 't3', 't2', 't1', 'alt', 't1', 't2', 't3'], 3: ['bass', 't3', 't2', 't1', 't2', 't3'] },
    travis: { 4: ['bass t1', '', 'alt', 't2', 'bass', 't3', 'alt', 't2'] },
    balada: { 4: ['bass t1', '', 't3', 't2', 'alt', 't3', 't2', 't3'] },
    vals: { 3: ['bass', '', 't3 t2 t1', '', 't3 t2 t1', ''] },
    bloque: { 4: ['bass t3 t2 t1', '', '', '', 'bass t3 t2 t1', '', '', ''], 3: ['bass t3 t2 t1', '', '', '', '', ''] },
    bajo: { 4: ['bass', '', '', '', 'alt', '', '', ''], 3: ['bass', '', '', '', '', ''] },
    vacio: {},
  };

  // Todas las notas de un compás: { step, s, f, role: 'bajo'|'relleno'|'melodia', finger }.
  function barNotes(bar, meter, tuning) {
    const steps = stepsPerBar(meter);
    const grid = (GRIDS[bar.pattern] && (GRIDS[bar.pattern][meter] || GRIDS.arpegio[meter])) || [];
    const midi = V.TUNINGS[tuning].midi;
    const notes = [];
    for (let step = 0; step < steps; step++) {
      const ci = chordIndexAt(bar, step, meter);
      const { chord, shape } = shapeFor(bar, ci, tuning);
      const here = new Map();
      if (shape && grid[step] !== undefined) {
        const r = roles(shape, chord, tuning);
        const starts = step === 0 || chordIndexAt(bar, step - 1, meter) !== ci;
        const keys = grid[step].split(' ').filter(Boolean);
        // Al cambiar de acorde siempre suena su bajo principal.
        if (starts && bar.pattern !== 'vacio' && !keys.includes('bass')) keys.unshift('bass');
        for (let key of keys) {
          if (starts && key === 'alt') key = 'bass';
          const s = r[key];
          const low = key === 'bass' || key === 'alt';
          if (!here.has(s)) {
            here.set(s, {
              step, s, f: shape.frets[s], role: low ? 'bajo' : 'relleno',
              finger: low ? 'p' : { t3: 'i', t2: 'm', t1: 'a' }[key],
            });
          }
        }
      }
      const melody = [0, 1, 2, 3, 4, 5].filter((s) => bar.mel[`${step}:${s}`] !== undefined);
      for (const s of melody) {
        const f = bar.mel[`${step}:${s}`];
        const pitch = midi[s] + f;
        // Una nota añadida en las graves es un bajo del pulgar, no melodía.
        if (s <= 2 && pitch < midi[3]) {
          here.set(s, { step, s, f, role: 'bajo', finger: 'p' });
          continue;
        }
        // La melodía es la voz de arriba: el relleno más agudo se aparta.
        for (const [other, n] of here) {
          if (n.role === 'relleno' && midi[other] + n.f >= pitch) here.delete(other);
        }
        here.set(s, { step, s, f, role: 'melodia', finger: 'a' });
      }
      for (const n of here.values()) if (!bar.off[`${step}:${n.s}`]) notes.push(n);
    }
    return notes;
  }

  // Aviso si la nota queda lejos de la posición del acorde que se está pisando.
  function isStretch(shape, fret) {
    if (!shape || fret === 0) return false;
    const base = shape.position || 1;
    return fret < base - 1 || fret > base + 4;
  }

  // Propone una melodía: notas del acorde en los tiempos, notas de paso entre medio.
  function suggestMelody(bars, meter, tuning, key, seed) {
    const midi = V.TUNINGS[tuning].midi;
    const scale = T.scaleOf(key);
    let state = (seed * 2654435761) >>> 0 || 1;
    const random = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
    let last = 67;

    const candidates = (bar, step) => {
      const ci = chordIndexAt(bar, step, meter);
      const { chord, shape } = shapeFor(bar, ci, tuning);
      const list = [];
      for (const s of [3, 4, 5]) {
        for (let f = 0; f <= 15; f++) {
          if (isStretch(shape, f)) continue;
          const pitch = midi[s] + f;
          if (pitch < 59 || pitch > 81) continue;
          const status = T.noteStatus(pitch, chord, key);
          const inScale = scale.includes(pitch % 12);
          // Cuesta menos lo que cae cerca de la mano y en las cuerdas agudas.
          const reach = Math.max(0, f - Math.max(shape ? shape.position : 1, 1) - 2) * 2.5 + (s === 3 ? 2 : 0);
          if (status === 'acorde' || (status === 'escala' && inScale)) list.push({ s, f, pitch, status, reach });
        }
      }
      return list;
    };

    const pick = (list) => {
      const ranked = list
        .map((c) => ({ ...c, cost: Math.abs(c.pitch - last) + (c.pitch === last ? 2.5 : 0) + c.reach + random() * 4 }))
        .sort((a, b) => a.cost - b.cost);
      return ranked[0];
    };

    return bars.map((bar, i) => {
      const mel = {};
      const steps = stepsPerBar(meter);
      for (let step = 0; step < steps; step += 2) {
        const strong = step === 0 || (meter === 4 && step === 4);
        const passing = !strong && random() < 0.35;
        let list = candidates(bar, step).filter((c) => passing || c.status === 'acorde');
        if (i === bars.length - 1 && step === steps - 2) {
          const tonic = list.filter((c) => c.pitch % 12 === key.tonic);
          if (tonic.length) list = tonic;
        }
        const note = pick(list);
        if (!note) continue;
        mel[`${step}:${note.s}`] = note.f;
        last = note.pitch;
      }
      return mel;
    });
  }

  // Coloca en el diapasón una melodía escrita por notas ("mi - re do"), una por corchea.
  // Las notas se escriben como suenan; la cejilla se descuenta aquí.
  function placeMelody(bar, text, options) {
    const { meter, tuning, capo, key, lock } = options;
    const midi = V.TUNINGS[tuning].midi;
    const tokens = String(text).trim().split(/\s+/).filter(Boolean);
    const steps = stepsPerBar(meter);
    const mel = {};
    const errors = [];
    let last = options.last ?? 67;
    // Se conservan los bajos añadidos a mano; solo se reemplaza la melodía.
    for (const [id, f] of Object.entries(bar.mel)) {
      const s = Number(id.split(':')[1]);
      if (s <= 2 && midi[s] + f < midi[3]) mel[id] = f;
    }
    if (tokens.length > steps) errors.push(`sobran ${tokens.length - steps} (caben ${steps})`);
    tokens.slice(0, steps).forEach((token, step) => {
      if (/^[-.]+$/.test(token)) return;
      const note = T.parseNote(token);
      const marks = note ? token.slice(note.length) : '';
      if (!note || !/^['’,]*$/.test(marks)) { errors.push(token); return; }
      const pc = T.mod(note.pc - capo);
      const { chord, shape } = shapeFor(bar, chordIndexAt(bar, step, meter), tuning);
      if (lock && T.noteStatus(pc, chord, key) === 'fuera') { errors.push(`${token} (fuera del tono)`); return; }
      // La octava más cercana a la nota anterior; ' sube y , baja.
      let pitch = last + ((((pc - last) % 12) + 18) % 12) - 6;
      pitch += 12 * ((marks.match(/['’]/g) || []).length - (marks.match(/,/g) || []).length);
      while (pitch < midi[3]) pitch += 12;
      while (pitch > midi[5] + 15) pitch -= 12;
      let best = null;
      for (let s = 2; s < 6; s++) {
        const f = pitch - midi[s];
        if (f < 0 || f > 15) continue;
        const cost = (isStretch(shape, f) ? 20 : 0) + (5 - s) * 3 + f;
        if (!best || cost < best.cost) best = { s, f, cost };
      }
      if (!best) { errors.push(token); return; }
      mel[`${step}:${best.s}`] = best.f;
      last = pitch;
    });
    return { mel, errors, last };
  }

  const LINE = 4; // compases por línea en la tablatura de texto

  function toTextTab(song) {
    const midi = V.TUNINGS[song.tuning].midi;
    const names = midi.map((m) => T.noteName(m, false));
    names[5] = names[5].toLowerCase();
    const steps = stepsPerBar(song.meter);
    const out = [song.title, `Compás ${song.meter}/4 · ${song.bpm} bpm · ${V.TUNINGS[song.tuning].label}${song.capo ? ` · Cejilla ${song.capo}` : ''}`];
    for (let i = 0; i < song.bars.length; i += LINE) {
      const group = song.bars.slice(i, i + LINE);
      const rows = [5, 4, 3, 2, 1, 0].map((s) => `${names[s].padEnd(2)}|`);
      let chords = '   ';
      for (const bar of group) {
        const notes = barNotes(bar, song.meter, song.tuning);
        let head = '';
        for (let step = 0; step < steps; step++) {
          const ci = chordIndexAt(bar, step, song.meter);
          if (step === 0 || chordIndexAt(bar, step - 1, song.meter) !== ci) head = head.padEnd(step * 3 + 1) + bar.chords[ci];
          [5, 4, 3, 2, 1, 0].forEach((s, row) => {
            const n = notes.find((x) => x.step === step && x.s === s);
            rows[row] += `-${String(n ? n.f : '').padEnd(2, '-')}`;
          });
        }
        rows.forEach((_, row) => { rows[row] += '|'; });
        chords += head.padEnd(steps * 3 + 1);
      }
      const section = group[0].section && group[0].section !== (song.bars[i - 1] || {}).section ? `[${group[0].section}]` : '';
      out.push('', ...(section ? [section] : []), chords.trimEnd(), ...rows);
    }
    return out.join('\n');
  }

  const api = {
    PATTERNS, stepsPerBar, parseSong, makeBar, chordIndexAt, shapeFor, barNotes,
    isStretch, suggestMelody, placeMelody, toTextTab,
  };
  root.Arranger = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

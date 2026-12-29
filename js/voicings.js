// Genera las posiciones (pisadas) posibles de un acorde en cualquier afinación.
(function (root) {
  'use strict';
  const T = typeof module !== 'undefined' ? require('./theory.js') : root.Theory;

  // Cuerda 0 = la más grave. Valores MIDI.
  const TUNINGS = {
    standard: { label: 'Estándar (E A D G B E)', midi: [40, 45, 50, 55, 59, 64] },
    dropd: { label: 'Drop D (D A D G B E)', midi: [38, 45, 50, 55, 59, 64] },
    dadgad: { label: 'DADGAD', midi: [38, 45, 50, 55, 57, 62] },
    openg: { label: 'Sol abierto (D G D G B D)', midi: [38, 43, 50, 55, 59, 62] },
  };

  const cache = new Map();

  function essentialTones(chord) {
    const tones = chord.tones.slice();
    // La quinta justa se puede omitir en acordes de cuatro o más notas.
    if (chord.intervals.length >= 4 && chord.intervals.includes(7)) {
      const fifth = T.mod(chord.root + 7);
      if (fifth !== chord.bass) return tones.filter((t) => t !== fifth);
    }
    return tones;
  }

  // Dedos necesarios y qué dedo va en cada cuerda (0 = al aire, null = muda).
  function fingering(frets) {
    const fretted = [];
    frets.forEach((f, s) => { if (f > 0) fretted.push({ s, f }); });
    const fingers = frets.map((f) => (f === null ? null : 0));
    if (!fretted.length) return { fingers, count: 0, barre: null };
    const min = Math.min(...fretted.map((n) => n.f));
    const atMin = fretted.filter((n) => n.f === min);
    const from = atMin[0].s;
    const clear = frets.slice(from).every((f) => f === null || f >= min);
    const useBarre = atMin.length > 1 && clear && (fretted.length > 4 || atMin.length >= 3);
    let next = 1;
    let barre = null;
    let rest = fretted.slice().sort((a, b) => a.f - b.f || a.s - b.s);
    if (useBarre) {
      atMin.forEach((n) => { fingers[n.s] = 1; });
      barre = { fret: min, from, to: atMin[atMin.length - 1].s };
      rest = rest.filter((n) => n.f !== min);
      next = 2;
    }
    rest.forEach((n) => { fingers[n.s] = next++; });
    return { fingers, count: next - 1, barre };
  }

  function score(frets, info) {
    const played = frets.filter((f) => f !== null);
    const fretted = played.filter((f) => f > 0);
    const low = fretted.length ? Math.min(...fretted) : 0;
    const high = fretted.length ? Math.max(...fretted) : 0;
    const open = played.length - fretted.length;
    // Una cuerda al aire encajada junto a un traste alto es incómoda de pisar.
    const awkward = frets.filter((f, s) => f === 0 && s > 0 && s < 5
      && frets[s - 1] !== null && frets[s + 1] !== null && Math.max(frets[s - 1], frets[s + 1]) >= 3).length;
    return low * 2 + (high - low) + info.count * 1.2 + (info.barre ? 2 : 0)
      // En fingerstyle las agudas llevan la melodía: mejor que no queden mudas.
      + (5 - frets.reduce((top, f, s) => (f === null ? top : s), 0)) * 3
      + awkward * 2.5 + (high > 4 ? 3 : 0) - open * 0.8 - played.length * 1.5;
  }

  function generate(chord, tuningId) {
    const id = `${chord.root}|${chord.quality}|${chord.bass}|${tuningId}`;
    if (cache.has(id)) return cache.get(id);
    const midi = TUNINGS[tuningId].midi;
    const needed = essentialTones(chord);
    const minStrings = chord.intervals.length < 3 ? 2 : 4;
    const found = new Map();

    for (let pos = 1; pos <= 10; pos++) {
      const options = midi.map((open) => {
        const list = [null];
        if (chord.tones.includes(T.mod(open))) list.push(0);
        for (let f = pos; f < pos + 4; f++) if (chord.tones.includes(T.mod(open + f))) list.push(f);
        return list;
      });
      const frets = [];
      const walk = (s, started, ended) => {
        if (s === 6) { consider(frets); return; }
        for (const f of options[s]) {
          // Sin cuerdas mudas en medio: una vez que se corta, todo lo demás calla.
          if (f !== null && ended) continue;
          if (f !== null && !started && T.mod(midi[s] + f) !== chord.bass) continue;
          frets[s] = f;
          walk(s + 1, started || f !== null, ended || (started && f === null));
        }
      };
      walk(0, false, false);
    }

    function consider(frets) {
      const played = frets.map((f, s) => (f === null ? null : T.mod(midi[s] + f))).filter((p) => p !== null);
      if (played.length < minStrings) return;
      if (!needed.every((t) => played.includes(t))) return;
      const key = frets.join(',');
      if (found.has(key)) return;
      const info = fingering(frets);
      if (info.count > 4) return;
      const fretted = frets.filter((f) => f > 0);
      const position = fretted.length ? Math.min(...fretted) : 0;
      // Cuerdas al aire mezcladas con trastes altos suenan raro y confunden.
      if (position > 4 && frets.includes(0)) return;
      found.set(key, { frets: frets.slice(), ...info, position, score: score(frets, info) });
    }

    const list = [...found.values()].sort((a, b) => a.score - b.score).slice(0, 12);
    cache.set(id, list);
    return list;
  }

  // Elige, para una secuencia de acordes, las posiciones que menos mueven la mano.
  function smoothPath(chords, tuningId) {
    const layers = chords.map((c) => generate(c, tuningId).slice(0, 8));
    let costs = [];
    const back = [];
    layers.forEach((layer, i) => {
      const next = layer.map((v) => {
        if (!i || !costs.length) return { cost: v.score, from: 0 };
        let best = { cost: Infinity, from: 0 };
        layers[i - 1].forEach((p, j) => {
          const cost = costs[j] + Math.abs(v.position - p.position) * 2.5 + v.score;
          if (cost < best.cost) best = { cost, from: j };
        });
        return best;
      });
      back[i] = next.map((n) => n.from);
      costs = next.map((n) => n.cost);
    });
    const path = [];
    let j = costs.indexOf(Math.min(...costs));
    for (let i = layers.length - 1; i >= 0; i--) {
      path[i] = Math.max(j, 0);
      j = back[i][path[i]] ?? 0;
    }
    return path;
  }

  const api = { TUNINGS, generate, fingering, smoothPath };
  root.Voicings = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

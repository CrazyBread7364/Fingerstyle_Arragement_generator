(function () {
  'use strict';
  const { Theory: T, Voicings: V, Arranger: A, Audio2 } = window;
  const $ = (id) => document.getElementById(id);
  const STORE = 'taller-fingerstyle.v1';
  const FRETS = 15;

  const EXAMPLE = '[Verso]\n| C | G | Am | F |\n| C | G | F | C |';

  // Un golpe por corchea: D abajo, U arriba, - silencio.
  const STRUMS = {
    basico: { label: 'Fácil: abajo en cada tiempo', 4: 'D-D-D-D-', 3: 'D-D-D-' },
    lento: { label: 'Lento: dos golpes', 4: 'D---D---', 3: 'D-----' },
    continuo: { label: 'Abajo y arriba seguido', 4: 'DUDUDUDU', 3: 'DUDUDU' },
    pop: { label: 'Pop', 4: 'D-DU-UDU', 3: 'D-DUDU' },
    fogata: { label: 'Fogata', 4: 'D-DUDUDU', 3: 'D-DUD-' },
    balada: { label: 'Balada', 4: 'D---D-DU', 3: 'D---DU' },
    rock: { label: 'Rock', 4: 'D-D-DUDU', 3: 'D-D-DU' },
    folk: { label: 'Folk', 4: 'D-DU-UD-', 3: 'D-DU-U' },
    contra: { label: 'Contratiempo (reggae)', 4: '-U-U-U-U', 3: '-U-U-U' },
    galope: { label: 'Galope', 4: 'D-DUD-DU', 3: 'D-DUD-' },
    vals: { label: 'Vals', 3: 'D-DUDU' },
  };

  function freshSong() {
    const song = {
      title: 'Mi primer arreglo', bpm: 76, meter: 4, tuning: 'standard', capo: 0, keyChoice: 'auto',
      text: EXAMPLE, pattern: 'arpegio', lock: true, showScale: true, view: 'simple', strum: 'pop',
      layers: { bajo: true, relleno: true, melodia: true }, bars: [],
    };
    song.bars = A.parseSong(EXAMPLE).bars.map((b) => A.makeBar(b, song.pattern));
    return song;
  }

  // Acepta solo proyectos bien formados (guardados o abiertos desde un archivo).
  function sanitize(data) {
    if (!data || !Array.isArray(data.bars) || !V.TUNINGS[data.tuning] || ![3, 4].includes(data.meter)) return null;
    const bars = data.bars.filter((b) => b && Array.isArray(b.chords) && b.chords.length && b.chords.every((c) => T.parseChord(c)))
      .map((b) => {
        const bar = A.makeBar({ section: String(b.section || ''), chords: b.chords.slice(0, 4).map(String) },
          A.PATTERNS[b.pattern] ? b.pattern : 'arpegio');
        bar.shapes = bar.chords.map((_, i) => Math.max(0, Math.trunc(Number(b.shapes && b.shapes[i])) || 0));
        for (const [id, f] of Object.entries(b.mel || {})) {
          if (/^\d:[0-5]$/.test(id) && Number.isInteger(f) && f >= 0 && f <= FRETS) bar.mel[id] = f;
        }
        for (const id of Object.keys(b.off || {})) if (/^\d:[0-5]$/.test(id)) bar.off[id] = 1;
        return bar;
      });
    const base = freshSong();
    return {
      ...base,
      title: String(data.title || ''), bpm: Math.min(200, Math.max(40, Number(data.bpm) || 76)),
      meter: data.meter, tuning: data.tuning, capo: Math.min(9, Math.max(0, Math.trunc(Number(data.capo)) || 0)),
      keyChoice: /^(auto|([0-9]|1[01])-(major|minor))$/.test(data.keyChoice) ? data.keyChoice : 'auto',
      text: String(data.text || ''), pattern: A.PATTERNS[data.pattern] ? data.pattern : 'arpegio',
      lock: data.lock !== false, showScale: data.showScale !== false,
      layers: { ...base.layers, ...data.layers }, bars,
      view: data.view === 'finger' ? 'finger' : 'simple', strum: STRUMS[data.strum] ? data.strum : 'pop',
    };
  }

  function loadSaved() {
    try { return sanitize(JSON.parse(localStorage.getItem(STORE))); } catch { return null; }
  }

  let song = loadSaved() || freshSong();
  let at = { bar: 0, step: 0 };
  const history = [];
  let ideas = 0;
  let timers = [];
  let playing = false;

  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(song)); } catch { /* sin almacenamiento */ } };
  const snapshot = () => { history.push(JSON.stringify(song)); if (history.length > 60) history.shift(); };

  function change(fn) {
    stopPlay();
    snapshot();
    fn();
    save();
    render();
  }

  function currentKey() {
    if (song.keyChoice !== 'auto') {
      const [tonic, mode] = song.keyChoice.split('-');
      return { tonic: Number(tonic), mode };
    }
    return T.detectKey(song.bars.flatMap((b) => b.chords).map(T.parseChord));
  }

  const midiOf = (s, f) => V.TUNINGS[song.tuning].midi[s] + f;
  const visibleNotes = (bar) => A.barNotes(bar, song.meter, song.tuning).filter((n) => song.layers[n.role]);
  const bar = () => song.bars[at.bar];
  const flats = () => T.usesFlats(currentKey());

  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    Object.assign(node, props);
    node.append(...children);
    return node;
  }

  function svg(tag, attrs, parent, text) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text !== undefined) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }

  function message(text, bad) {
    $('note-msg').textContent = text;
    $('note-msg').classList.toggle('bad', !!bad);
  }

  // ---------- Diapasón ----------
  const W = 1000;
  const NUT = 62;
  const fretX = (f) => NUT + (f * (W - NUT - 8)) / FRETS;
  const cellX = (f) => (f === 0 ? 38 : (fretX(f - 1) + fretX(f)) / 2);
  const stringY = (s) => 26 + (5 - s) * 30;
  let marks = null;

  function buildNeck() {
    const neck = $('neck');
    const focused = document.activeElement && document.activeElement.dataset.cell;
    neck.replaceChildren();
    neck.setAttribute('viewBox', `0 0 ${W} 212`);
    for (const f of [3, 5, 7, 9, 15]) svg('circle', { cx: cellX(f), cy: 101, r: 7, fill: 'var(--pearl)', opacity: 0.35 }, neck);
    for (const cy of [71, 131]) svg('circle', { cx: cellX(12), cy, r: 7, fill: 'var(--pearl)', opacity: 0.35 }, neck);
    for (let f = 0; f <= FRETS; f++) {
      svg('line', { x1: fretX(f), x2: fretX(f), y1: 14, y2: 188, stroke: f ? 'var(--fretwire)' : 'var(--pearl)', 'stroke-width': f ? 2 : 6 }, neck);
      if (f) svg('text', { x: cellX(f), y: 206, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--wood-ink)', opacity: 0.7 }, neck, f);
    }
    for (let s = 0; s < 6; s++) {
      svg('line', { x1: NUT, x2: W - 8, y1: stringY(s), y2: stringY(s), stroke: 'var(--string)', 'stroke-width': 3.4 - s * 0.45 }, neck);
      svg('text', { x: 6, y: stringY(s) + 4, 'font-size': 13, fill: 'var(--wood-ink)' }, neck, T.noteName(midiOf(s, 0), flats()));
    }
    marks = svg('g', { class: 'marks' }, neck);
    for (let s = 0; s < 6; s++) {
      for (let f = 0; f <= FRETS; f++) {
        const width = f ? fretX(f) - fretX(f - 1) : 40;
        const hit = svg('rect', {
          x: f ? fretX(f - 1) : 18, y: stringY(s) - 15, width, height: 30, class: 'hit', tabindex: -1, role: 'button',
          'aria-label': `Cuerda ${6 - s}, traste ${f}`, 'data-cell': `${s}-${f}`,
        }, neck);
        hit.addEventListener('click', () => toggleNote(s, f));
        hit.addEventListener('keydown', (e) => {
          const move = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 0], ArrowDown: [-1, 0] }[e.key];
          if (move) {
            const target = neck.querySelector(`[data-cell="${s + move[0]}-${f + move[1]}"]`);
            if (target) target.focus();
            e.preventDefault();
          } else if (e.key === 'Enter' || e.key === ' ') { toggleNote(s, f); e.preventDefault(); }
        });
      }
    }
    neck.querySelector(`[data-cell="${focused || '0-0'}"]`).setAttribute('tabindex', 0);
    if (focused) neck.querySelector(`[data-cell="${focused}"]`).focus();
  }

  function drawMarks() {
    marks.replaceChildren();
    if (!bar()) { $('now').textContent = 'Escribe acordes y pulsa “Armar con estos acordes”.'; return; }
    const key = currentKey();
    const ci = A.chordIndexAt(bar(), at.step, song.meter);
    const { chord, shape } = A.shapeFor(bar(), ci, song.tuning);
    const notes = visibleNotes(bar());
    const now = notes.filter((n) => n.step === at.step);
    const before = notes.filter((n) => n.step < at.step && A.chordIndexAt(bar(), n.step, song.meter) === ci);

    if (song.showScale) {
      for (let s = 0; s < 6; s++) {
        for (let f = 0; f <= FRETS; f++) {
          const status = T.noteStatus(midiOf(s, f), chord, key);
          if (status === 'fuera') continue;
          svg('circle', { cx: cellX(f), cy: stringY(s), r: 9, fill: status === 'acorde' ? 'var(--pearl)' : 'none', stroke: 'var(--pearl)', opacity: status === 'acorde' ? 0.3 : 0.35 }, marks);
          svg('text', { x: cellX(f), y: stringY(s) + 3.5, 'text-anchor': 'middle', 'font-size': 9, fill: 'var(--wood-ink)', opacity: 0.8 }, marks, T.noteName(midiOf(s, f), flats()));
        }
      }
    }
    if (shape) {
      if (shape.barre) {
        const { fret, from, to } = shape.barre;
        svg('rect', { x: cellX(fret) - 9, y: stringY(to) - 12, width: 18, height: stringY(from) - stringY(to) + 24, rx: 9, fill: 'var(--pearl)', opacity: 0.45 }, marks);
      }
      shape.frets.forEach((f, s) => {
        if (f === null) {
          svg('text', { x: cellX(0), y: stringY(s) + 5, 'text-anchor': 'middle', 'font-size': 14, fill: 'var(--wood-ink)' }, marks, '×');
          return;
        }
        svg('circle', { cx: cellX(f), cy: stringY(s), r: 12, fill: 'var(--wood)', stroke: 'var(--pearl)', 'stroke-width': 2.5 }, marks);
        svg('text', { x: cellX(f), y: stringY(s) + 4.5, 'text-anchor': 'middle', 'font-size': 13, fill: 'var(--wood-ink)' }, marks, shape.fingers[s] || 'o');
      });
    }
    // Lo que ya sonó en este acorde queda marcado: así se ve cómo se construye.
    for (const n of before) svg('circle', { cx: cellX(n.f), cy: stringY(n.s), r: 16, fill: 'none', stroke: `var(--${n.role})`, 'stroke-width': 2, 'stroke-dasharray': '4 4' }, marks);
    for (const n of now) {
      const out = T.noteStatus(midiOf(n.s, n.f), chord, key) === 'fuera';
      svg('circle', { cx: cellX(n.f), cy: stringY(n.s), r: 14, fill: `var(--${n.role})`, stroke: out ? 'var(--bad)' : '#fff', 'stroke-width': out ? 4 : 1.5 }, marks);
      svg('text', { x: cellX(n.f), y: stringY(n.s) + 4.5, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: '#111' }, marks, n.finger);
    }
    const count = at.step % 2 ? 'y' : at.step / 2 + 1;
    const names = now.map((n) => T.noteNameEs(midiOf(n.s, n.f), flats())).join(' + ');
    $('now').textContent = `${bar().chords[ci]} · compás ${at.bar + 1}, tiempo ${count}${names ? ` · suena ${names}` : ''}`;
  }

  function toggleNote(s, f) {
    if (!bar()) return;
    stopPlay();
    const id = `${at.step}:${s}`;
    const existing = visibleNotes(bar()).find((n) => n.step === at.step && n.s === s);
    if (existing && existing.f === f) {
      change(() => { delete bar().mel[id]; bar().off[id] = 1; });
      message('Nota quitada.');
      return;
    }
    const { chord, shape } = A.shapeFor(bar(), A.chordIndexAt(bar(), at.step, song.meter), song.tuning);
    const status = T.noteStatus(midiOf(s, f), chord, currentKey());
    const name = T.noteNameEs(midiOf(s, f), flats());
    if (status === 'fuera' && song.lock) {
      message(`${name} está fuera de ${T.keyName(currentKey())} y no es parte de ${chord.name}. Desmarca “No dejarme salir del tono” si la quieres igual.`, true);
      return;
    }
    change(() => { bar().mel[id] = f; delete bar().off[id]; song.layers.melodia = true; });
    Audio2.pluck(midiOf(s, f) + song.capo, s, 0, 0.6);
    const where = status === 'acorde' ? `nota de ${chord.name}` : status === 'escala' ? 'nota de paso de la escala' : 'fuera del tono';
    const stretch = A.isStretch(shape, f) ? ' Ojo: queda lejos de la pisada, puede costar llegar.' : '';
    message(`${name}: ${where}.${stretch}`, status === 'fuera');
  }

  // ---------- Panel del compás ----------
  function renderShapes() {
    $('bar-number').textContent = bar() ? `${at.bar + 1} de ${song.bars.length}` : '';
    $('shapes').replaceChildren(...(bar() ? bar().chords : []).map((name, i) => {
      const { list, shape } = A.shapeFor(bar(), i, song.tuning);
      const index = list.length ? bar().shapes[i] % list.length : 0;
      const turn = (d) => change(() => { bar().shapes[i] = (index + d + list.length) % list.length; });
      const prev = el('button', { textContent: '‹', onclick: () => turn(-1), disabled: list.length < 2 });
      prev.setAttribute('aria-label', `Pisada anterior de ${name}`);
      const next = el('button', { textContent: '›', onclick: () => turn(1), disabled: list.length < 2 });
      next.setAttribute('aria-label', `Siguiente pisada de ${name}`);
      const frets = shape ? shape.frets.map((f) => (f === null ? 'x' : f)).join(' ') : 'sin pisada';
      return el('div', { className: 'shape' }, el('b', { textContent: name }), prev,
        el('span', { textContent: `${frets} (${list.length ? index + 1 : 0}/${list.length})` }), next);
    }));
    $('pattern').replaceChildren(...Object.entries(A.PATTERNS)
      .filter(([, p]) => p.meters.includes(song.meter))
      .map(([id, p]) => el('option', { value: id, textContent: p.label })));
    if (bar()) $('pattern').value = bar().pattern;
    $('undo').disabled = !history.length;
    $('notes').value = '';
  }

  // ---------- Tablatura ----------
  let cells = [];

  function renderTab() {
    const key = currentKey();
    const steps = A.stepsPerBar(song.meter);
    const parts = [];
    let section = null;
    cells = [];
    song.bars.forEach((b, bi) => {
      if (b.section !== section) {
        section = b.section;
        if (section) parts.push(el('div', { className: 'section-name', textContent: section }));
      }
      const notes = visibleNotes(b);
      const grid = el('div', { className: 'bar-grid' });
      grid.style.gridTemplateColumns = `auto repeat(${steps}, auto)`;
      grid.append(el('i', {}));
      for (let step = 0; step < steps; step++) {
        const ci = A.chordIndexAt(b, step, song.meter);
        const first = step === 0 || A.chordIndexAt(b, step - 1, song.meter) !== ci;
        grid.append(el('span', { className: 'chordname', textContent: first ? b.chords[ci] : '' }));
      }
      cells[bi] = [];
      for (let s = 5; s >= 0; s--) {
        grid.append(el('span', { className: 'string-name', textContent: s === 5 ? T.noteName(midiOf(s, 0), flats()).toLowerCase() : T.noteName(midiOf(s, 0), flats()) }));
        for (let step = 0; step < steps; step++) {
          const n = notes.find((x) => x.step === step && x.s === s);
          const button = el('button', { tabIndex: -1 });
          if (n) {
            const { chord } = A.shapeFor(b, A.chordIndexAt(b, step, song.meter), song.tuning);
            button.className = T.noteStatus(midiOf(s, n.f), chord, key) === 'fuera' ? 'outkey' : n.role;
            button.append(el('span', { textContent: n.f }));
          }
          button.setAttribute('aria-label', `Compás ${bi + 1}, paso ${step + 1}, cuerda ${6 - s}${n ? `, traste ${n.f}` : ''}`);
          button.onclick = () => select(bi, step);
          (cells[bi][step] = cells[bi][step] || []).push(button);
          grid.append(button);
        }
      }
      grid.append(el('i', {}));
      for (let step = 0; step < steps; step++) grid.append(el('span', { className: 'count', textContent: step % 2 ? '+' : step / 2 + 1 }));
      parts.push(el('div', { className: 'bar' }, grid));
    });
    $('tab').replaceChildren(...parts);
    if (cells[0]) cells[0][0][0].tabIndex = 0;
  }

  function highlight() {
    document.querySelectorAll('#tab .cursor').forEach((c) => c.classList.remove('cursor'));
    document.querySelectorAll('#tab .bar').forEach((b, i) => b.classList.toggle('current', i === at.bar));
    if (cells[at.bar]) cells[at.bar][at.step].forEach((c) => c.classList.add('cursor'));
  }

  function select(barIndex, step, audible = true) {
    const moved = barIndex !== at.bar;
    at = { bar: barIndex, step };
    if (moved) renderShapes();
    drawMarks();
    highlight();
    if (audible) for (const n of visibleNotes(bar()).filter((x) => x.step === step)) Audio2.pluck(midiOf(n.s, n.f) + song.capo, n.s, 0, 0.55);
  }

  function stepBy(delta) {
    if (!bar()) return;
    stopPlay();
    const steps = A.stepsPerBar(song.meter);
    const total = song.bars.length * steps;
    const pos = (at.bar * steps + at.step + delta + total) % total;
    select(Math.floor(pos / steps), pos % steps);
  }

  // ---------- Reproducción ----------
  function stopPlay() {
    timers.forEach(clearTimeout);
    timers = [];
    if (playing) Audio2.stop();
    playing = false;
    playing_(false);
    chartBars.forEach((c) => c.classList.remove('current'));
  }

  function play(from, to) {
    stopPlay();
    const ctx = Audio2.context();
    if (!bar()) return;
    if (!ctx) { message('Este navegador no permite reproducir sonido.', true); return; }
    playing = true;
    playing_(true);
    const steps = A.stepsPerBar(song.meter);
    const length = 30 / song.bpm;
    let when = 0.08;
    for (let b = from; b < to; b++) {
      const notes = visibleNotes(song.bars[b]);
      for (let step = 0; step < steps; step++) {
        const delay = when;
        if (song.view === 'simple') {
          timers.push(setTimeout(() => {
            chartBars.forEach((c, i) => c.classList.toggle('current', i === b));
            const stroke = STRUMS[song.strum][song.meter][step];
            if (stroke !== '-') strumChord(song.bars[b], step, stroke);
          }, delay * 1000));
          when += length;
          continue;
        }
        timers.push(setTimeout(() => {
          select(b, step, false);
          for (const n of notes.filter((x) => x.step === step)) {
            Audio2.pluck(midiOf(n.s, n.f) + song.capo, n.s, 0, n.role === 'relleno' ? 0.35 : 0.65);
          }
        }, delay * 1000));
        when += length;
      }
    }
    timers.push(setTimeout(() => { playing = false; stopPlay(); }, when * 1000));
  }

  // ---------- Acordes y rasgueo ----------
  let chartBars = [];

  function strumChord(b, step, stroke) {
    const { shape } = A.shapeFor(b, A.chordIndexAt(b, step, song.meter), song.tuning);
    const ctx = Audio2.context();
    if (!shape || !ctx) return;
    let strings = [0, 1, 2, 3, 4, 5].filter((s) => shape.frets[s] !== null);
    if (stroke === 'U') strings = strings.slice(-4).reverse();
    strings.forEach((s, i) => Audio2.pluck(midiOf(s, shape.frets[s]) + song.capo, s, ctx.currentTime + i * 0.018, stroke === 'U' ? 0.18 : 0.26));
  }

  function chordDiagram(name, shape) {
    const box = el('figure', {}, el('figcaption', { textContent: name }));
    if (!shape) return box;
    const base = Math.max(...shape.frets.map((f) => f || 0)) <= 4 ? 1 : shape.position;
    const image = svg('svg', { viewBox: '0 0 80 92', role: 'img', 'aria-label': `${name}: ${shape.frets.map((f) => (f === null ? 'x' : f)).join(' ')}` });
    for (let i = 0; i <= 4; i++) svg('line', { x1: 15, x2: 70, y1: 20 + i * 17, y2: 20 + i * 17, stroke: 'currentColor', 'stroke-width': i === 0 && base === 1 ? 4 : 1 }, image);
    shape.frets.forEach((f, s) => {
      const x = 15 + s * 11;
      svg('line', { x1: x, x2: x, y1: 20, y2: 88, stroke: 'currentColor', 'stroke-width': 1 }, image);
      if (f === null || f === 0) svg('text', { x, y: 14, 'text-anchor': 'middle', 'font-size': 11, fill: 'currentColor' }, image, f === 0 ? 'o' : '×');
      else svg('circle', { cx: x, cy: 20 + (f - base + 0.5) * 17, r: 5, fill: 'currentColor' }, image);
    });
    if (base > 1) svg('text', { x: 1, y: 32, 'font-size': 10, fill: 'currentColor' }, image, base);
    box.append(image);
    return box;
  }

  function renderSimple() {
    document.body.dataset.view = song.view;
    $('view-simple').setAttribute('aria-pressed', song.view === 'simple');
    $('view-finger').setAttribute('aria-pressed', song.view === 'finger');
    if (!STRUMS[song.strum][song.meter]) song.strum = 'basico';
    $('strum').replaceChildren(...Object.entries(STRUMS).filter(([, t]) => t[song.meter])
      .map(([id, t]) => el('option', { value: id, textContent: t.label })));
    $('strum').value = song.strum;
    $('strum-bpm').value = song.bpm;
    $('strum-arrows').textContent = [...STRUMS[song.strum][song.meter]].map((c) => ({ D: '↓', U: '↑', '-': '·' }[c])).join(' ');
    const shapes = new Map();
    for (const b of song.bars) b.chords.forEach((name, i) => { if (!shapes.has(name)) shapes.set(name, A.shapeFor(b, i, song.tuning).shape); });
    $('chord-cards').replaceChildren(...[...shapes].map(([name, shape]) => chordDiagram(name, shape)));
    const parts = [];
    let section = null;
    chartBars = song.bars.map((b, i) => {
      if (b.section !== section) {
        section = b.section;
        if (section) parts.push(el('div', { className: 'section-name', textContent: section }));
      }
      const button = el('button', { textContent: b.chords.join('  ') });
      button.onclick = () => play(i, i + 1);
      parts.push(button);
      return button;
    });
    $('chart').replaceChildren(...parts);
  }

  function playing_(on) {
    $('play').textContent = $('strum-play').textContent = on ? 'Parar' : 'Tocar canción';
  }

  // ---------- Canción y tonalidad ----------
  function renderSong() {
    $('title').value = song.title;
    $('bpm').value = song.bpm;
    $('meter').value = song.meter;
    $('tuning').value = song.tuning;
    $('capo').value = song.capo;
    $('chords').value = song.text;
    $('lock').checked = song.lock;
    $('show-scale').checked = song.showScale;
    for (const layer of Object.keys(song.layers)) $(`layer-${layer}`).checked = song.layers[layer];
    const key = currentKey();
    $('key').value = song.keyChoice;
    const sounding = song.capo ? ` Con la cejilla suena en ${T.keyName({ tonic: T.mod(key.tonic + song.capo), mode: key.mode })}.` : '';
    $('key-summary').textContent = `${song.keyChoice === 'auto' ? 'Tono detectado' : 'Tono elegido'}: ${T.keyName(key)}.${sounding}`;
    const unique = [...new Set(song.bars.flatMap((b) => b.chords))];
    $('song-chords').replaceChildren(...unique.map((name) => {
      const info = T.analyzeChord(T.parseChord(name), key);
      return el('span', { className: `chip ${info.status}` }, name, el('small', { textContent: info.roman }));
    }));
    $('diatonic').replaceChildren(...T.diatonicChords(key).map((d) => {
      const button = el('button', { className: 'chip' }, d.name, el('small', { textContent: d.roman }));
      button.onclick = () => change(() => {
        song.text = `${song.text.trimEnd()}${song.text.includes('|') ? ` ${d.name} |` : ` ${d.name}`}`.trim();
        const section = song.bars.length ? song.bars[song.bars.length - 1].section : '';
        song.bars.push(A.makeBar({ section, chords: [d.name] }, song.pattern));
      });
      return button;
    }));
  }

  function render() {
    at.bar = Math.min(at.bar, Math.max(song.bars.length - 1, 0));
    at.step = Math.min(at.step, A.stepsPerBar(song.meter) - 1);
    renderSong();
    renderShapes();
    renderSimple();
    buildNeck();
    drawMarks();
    renderTab();
    highlight();
  }

  function loadChords() {
    const text = $('chords').value;
    const { bars, errors } = A.parseSong(text);
    if (!bars.length) {
      $('load-msg').textContent = 'No reconocí ningún acorde. Prueba algo como: C G Am F';
      return;
    }
    change(() => {
      song.text = text;
      // Los compases cuyos acordes no cambiaron conservan su trabajo.
      song.bars = bars.map((parsed, i) => {
        const old = song.bars[i];
        if (old && old.chords.join() === parsed.chords.join()) return { ...old, section: parsed.section };
        return A.makeBar(parsed, song.pattern);
      });
    });
    const missing = song.bars.flatMap((b) => b.chords).filter((c) => !V.generate(T.parseChord(c), song.tuning).length);
    $('load-msg').textContent = [
      `${bars.length} compases.`,
      errors.length ? `No entendí: ${errors.join(', ')}.` : '',
      missing.length ? `Sin pisada en esta afinación: ${[...new Set(missing)].join(', ')}.` : '',
    ].join(' ').trim();
  }

  // ---------- Claude ----------
  function request() {
    const key = currentKey();
    const patterns = Object.entries(A.PATTERNS).filter(([, p]) => p.meters.includes(song.meter)).map(([id]) => id);
    const bars = song.bars.map((b, i) => `${i + 1}. ${b.section ? `[${b.section}] ` : ''}${b.chords.map((c, ci) => {
      const { shape } = A.shapeFor(b, ci, song.tuning);
      return `${c} (trastes 6ª→1ª: ${shape ? shape.frets.map((f) => (f === null ? 'x' : f)).join(' ') : '-'})`;
    }).join(', ')}`);
    return [
      'Eres un arreglista de guitarra fingerstyle. Arma un arreglo sencillo y tocable.',
      `Tono: ${T.keyName(key)}. Compás: ${song.meter}/4, ${A.stepsPerBar(song.meter)} pasos de corchea (paso 0 a ${A.stepsPerBar(song.meter) - 1}). Afinación: ${V.TUNINGS[song.tuning].label}. Cejilla: ${song.capo}.`,
      'Compases y la pisada de cada acorde:', ...bars,
      `Patrones de acompañamiento posibles: ${patterns.join(', ')}.`,
      'La melodía usa notas de la escala o del acorde, en las cuerdas 1 a 3, a no más de 4 trastes de la pisada. Cuerda 1 = la más aguda. Pocas notas, con sentido melódico.',
      `Petición del guitarrista: ${$('wish').value.trim() || 'algo bonito y fácil'}`,
      'Responde SOLO con JSON: {"consejo":"una o dos frases","compases":[{"compas":1,"patron":"arpegio","melodia":[{"paso":0,"cuerda":1,"traste":3}]}]}',
    ].join('\n');
  }

  function applyArrangement(data) {
    if (!data || !Array.isArray(data.compases)) throw new Error('Falta la lista "compases".');
    const key = currentKey();
    let used = 0;
    let dropped = 0;
    change(() => {
      for (const item of data.compases) {
        const b = item && song.bars[item.compas - 1];
        if (!b) continue;
        const pattern = A.PATTERNS[item.patron];
        if (pattern && pattern.meters.includes(song.meter)) b.pattern = item.patron;
        b.mel = {};
        b.off = {};
        for (const n of Array.isArray(item.melodia) ? item.melodia : []) {
          const s = 6 - n.cuerda;
          const valid = Number.isInteger(n.paso) && n.paso >= 0 && n.paso < A.stepsPerBar(song.meter)
            && Number.isInteger(s) && s >= 0 && s < 6 && Number.isInteger(n.traste) && n.traste >= 0 && n.traste <= FRETS;
          const chord = valid && T.parseChord(b.chords[A.chordIndexAt(b, n.paso, song.meter)]);
          if (!valid || (song.lock && T.noteStatus(midiOf(s, n.traste), chord, key) === 'fuera')) { dropped++; continue; }
          b.mel[`${n.paso}:${s}`] = n.traste;
          used++;
        }
      }
      song.layers.melodia = true;
    });
    const tip = typeof data.consejo === 'string' ? data.consejo : '';
    return `Listo: ${used} ${used === 1 ? 'nota' : 'notas'} de melodía.${dropped ? ` Descarté ${dropped} por estar fuera del tono o del diapasón.` : ''} ${tip}`;
  }

  let sample = null;
  let abort = null;

  async function ask() {
    if (!song.bars.length) return;
    abort = new AbortController();
    $('ask').disabled = true;
    $('stop-ask').hidden = false;
    $('ask-msg').textContent = 'Claude está armando el arreglo…';
    try {
      const data = await sample.json(request(), { signal: abort.signal, cache: false });
      $('ask-msg').textContent = applyArrangement(data);
    } catch (e) {
      const why = {
        rate_limited: 'Demasiadas peticiones seguidas. Espera un momento y vuelve a probar.',
        not_granted: 'No hay permiso para consultar a Claude desde aquí.',
      }[e && e.code];
      $('ask-msg').textContent = abort.signal.aborted ? 'Cancelado.' : why || 'No salió el arreglo. Vuelve a intentarlo, quizá con menos compases.';
    }
    $('ask').disabled = false;
    $('stop-ask').hidden = true;
  }

  // ---------- Archivos ----------
  let downloads = null;

  async function copy(text, done, status) {
    try {
      await navigator.clipboard.writeText(text);
      $(status).textContent = done;
    } catch {
      $('copy-fallback').hidden = false;
      $('copy-fallback').value = text;
      $('copy-fallback').select();
      $(status).textContent = 'No pude copiar solo: el texto quedó seleccionado en un cuadro de la sección “La canción”.';
    }
  }

  async function download(filename, data) {
    if (downloads) {
      try { await downloads.save({ filename, data }); $('file-msg').textContent = `Guardado: ${filename}`; }
      catch { $('file-msg').textContent = 'No se guardó el archivo.'; }
      return;
    }
    if (window.claude) { copy(data, 'Aquí no se puede descargar; lo copié al portapapeles.', 'file-msg'); return; }
    const url = URL.createObjectURL(new Blob([data], { type: 'text/plain' }));
    el('a', { href: url, download: filename }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const fileName = (ext) => `${(song.title || 'arreglo').replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'arreglo'}.${ext}`;

  // ---------- Eventos ----------
  $('tuning').replaceChildren(...Object.entries(V.TUNINGS).map(([id, t]) => el('option', { value: id, textContent: t.label })));
  $('key').replaceChildren(el('option', { value: 'auto', textContent: 'Automático' }),
    ...['major', 'minor'].flatMap((mode) => Array.from({ length: 12 }, (_, tonic) => el('option', { value: `${tonic}-${mode}`, textContent: T.keyName({ tonic, mode }) }))));

  $('strum').onchange = (e) => change(() => { song.strum = e.target.value; });
  $('strum-bpm').onchange = (e) => change(() => { song.bpm = Math.min(200, Math.max(40, Number(e.target.value) || 76)); });
  $('strum-play').onclick = () => (playing ? stopPlay() : play(0, song.bars.length));
  $('view-simple').onclick = () => change(() => { song.view = 'simple'; });
  $('view-finger').onclick = () => change(() => { song.view = 'finger'; });

  $('load').onclick = loadChords;
  $('title').onchange = (e) => change(() => { song.title = e.target.value; });
  $('bpm').onchange = (e) => change(() => { song.bpm = Math.min(200, Math.max(40, Number(e.target.value) || 76)); });
  $('capo').onchange = (e) => change(() => { song.capo = Math.min(9, Math.max(0, Math.trunc(Number(e.target.value)) || 0)); });
  $('tuning').onchange = (e) => change(() => {
    song.tuning = e.target.value;
    for (const b of song.bars) { b.mel = {}; b.off = {}; b.shapes = b.chords.map(() => 0); }
  });
  $('meter').onchange = (e) => change(() => {
    song.meter = Number(e.target.value);
    if (!A.PATTERNS[song.pattern].meters.includes(song.meter)) song.pattern = 'arpegio';
    for (const b of song.bars) {
      if (!A.PATTERNS[b.pattern].meters.includes(song.meter)) b.pattern = song.pattern;
      for (const map of [b.mel, b.off]) {
        for (const id of Object.keys(map)) if (Number(id.split(':')[0]) >= A.stepsPerBar(song.meter)) delete map[id];
      }
    }
  });
  $('key').onchange = (e) => change(() => { song.keyChoice = e.target.value; });
  $('lock').onchange = (e) => change(() => { song.lock = e.target.checked; });
  $('show-scale').onchange = (e) => change(() => { song.showScale = e.target.checked; });
  for (const layer of ['bajo', 'relleno', 'melodia']) $(`layer-${layer}`).onchange = (e) => change(() => { song.layers[layer] = e.target.checked; });
  $('prev').onclick = () => stepBy(-1);
  $('next').onclick = () => stepBy(1);
  $('play').onclick = () => (playing ? stopPlay() : play(at.bar === song.bars.length - 1 ? 0 : at.bar, song.bars.length));
  $('play-bar').onclick = () => play(at.bar, at.bar + 1);
  $('pattern').onchange = (e) => bar() && change(() => { bar().pattern = e.target.value; bar().off = {}; });
  $('pattern-all').onclick = () => bar() && change(() => {
    song.pattern = $('pattern').value;
    for (const b of song.bars) { b.pattern = song.pattern; b.off = {}; }
  });
  $('smooth').onclick = () => bar() && change(() => {
    const path = V.smoothPath(song.bars.flatMap((b) => b.chords).map(T.parseChord), song.tuning);
    let i = 0;
    for (const b of song.bars) b.shapes = b.chords.map(() => path[i++]);
    message('Elegí pisadas que mueven poco la mano entre acordes.');
  });
  const suggest = (only) => bar() && change(() => {
    const all = A.suggestMelody(song.bars, song.meter, song.tuning, currentKey(), ++ideas + Date.now());
    song.bars.forEach((b, i) => { if (only === null || i === only) { b.mel = all[i]; b.off = {}; } });
    song.layers.melodia = true;
    message('Melodía sugerida. Púlsalo otra vez para otra idea, o corrígela en el diapasón.');
  });
  function place() {
    if (!bar() || !$('notes').value.trim()) return;
    const text = $('notes').value;
    let errors = [];
    change(() => {
      const result = A.placeMelody(bar(), text, { meter: song.meter, tuning: song.tuning, capo: song.capo, key: currentKey(), lock: song.lock });
      errors = result.errors;
      bar().mel = result.mel;
      bar().off = {};
      song.layers.melodia = true;
    });
    $('notes').value = text;
    message(errors.length ? `Puesta, pero sin: ${errors.join(', ')}.` : 'Melodía puesta. Pulsa “Oír compás”.', errors.length > 0);
  }
  $('place').onclick = place;
  $('notes').onkeydown = (e) => { if (e.key === 'Enter') place(); };
  $('suggest-bar').onclick = () => suggest(at.bar);
  $('suggest-all').onclick = () => suggest(null);
  $('clear-bar').onclick = () => bar() && change(() => { bar().mel = {}; bar().off = {}; });
  $('undo').onclick = () => {
    if (!history.length) return;
    stopPlay();
    song = JSON.parse(history.pop());
    save();
    render();
  };

  $('tab').addEventListener('keydown', (e) => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (move) {
      stepBy(move);
      cells[at.bar][at.step][0].focus();
      e.preventDefault();
    }
  });

  $('copy-tab').onclick = () => copy(A.toTextTab(song), 'Tablatura copiada.', 'file-msg');
  $('save-tab').onclick = () => download(fileName('txt'), A.toTextTab(song));
  $('save-song').onclick = () => download(fileName('json'), JSON.stringify(song));
  $('open-song').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    let data = null;
    try { data = sanitize(JSON.parse(await file.text())); } catch { /* no es JSON */ }
    e.target.value = '';
    if (!data) { $('file-msg').textContent = 'Ese archivo no es un proyecto del taller.'; return; }
    change(() => { song = data; at = { bar: 0, step: 0 }; });
    $('file-msg').textContent = 'Proyecto abierto.';
  };

  $('ask').onclick = ask;
  $('stop-ask').onclick = () => abort && abort.abort();
  $('copy-ask').onclick = () => copy(request(), 'Petición copiada: pégala en un chat con Claude y trae la respuesta aquí.', 'ask-msg');
  $('apply-paste').onclick = () => {
    const text = $('paste').value;
    try {
      const data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
      $('ask-msg').textContent = applyArrangement(data);
    } catch {
      $('ask-msg').textContent = 'No pude leer el arreglo. Pega la respuesta completa, desde { hasta }.';
    }
  };

  if (window.claude && window.claude.use) {
    window.claude.use('sample').then((s) => { sample = s; $('ask').hidden = !s; });
    window.claude.use('downloads').then((d) => { downloads = d; });
  }

  window.Taller = {
    meter: () => song.meter,
    use(text, info) {
      $('chords').value = text;
      if (info.bpm) song.bpm = Math.min(200, Math.max(40, info.bpm));
      if (info.title) song.title = info.title;
      if (info.capo !== undefined) song.capo = Math.min(9, Math.max(0, Math.trunc(info.capo) || 0));
      if (info.meter) song.meter = info.meter;
      for (const b of song.bars) if (!A.PATTERNS[b.pattern].meters.includes(song.meter)) b.pattern = 'arpegio';
      if (!A.PATTERNS[song.pattern].meters.includes(song.meter)) song.pattern = 'arpegio';
      song.keyChoice = 'auto';
      loadChords();
    },
  };

  render();
})();

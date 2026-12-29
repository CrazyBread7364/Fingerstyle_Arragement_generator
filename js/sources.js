// De dónde salen los acordes: búsqueda por nombre (Claude) o análisis de un archivo.
(function () {
  'use strict';
  const { Listen, Taller } = window;
  const $ = (id) => document.getElementById(id);
  let sample = null;
  let abort = null;
  let found = {};
  let file = null;
  let url = null;

  function show(text, info) {
    found = info;
    $('found').value = text;
    $('found-box').hidden = false;
  }

  function updateLinks() {
    const link = $('link').value.trim();
    const valid = /^https:\/\/\S+$/.test(link);
    $('link-open').hidden = !valid;
    if (valid) $('link-open').href = link;
    $('web-search').href = `https://www.google.com/search?q=${encodeURIComponent(`${$('song-name').value.trim()} acordes`)}`;
  }

  async function search() {
    const name = $('song-name').value.trim();
    if (!name) { $('search-msg').textContent = 'Escribe el nombre de la canción y el artista.'; return; }
    abort = new AbortController();
    $('search').disabled = true;
    $('stop-search').hidden = false;
    $('search-msg').textContent = 'Buscando los acordes…';
    $('sources').replaceChildren();
    const link = $('link').value.trim();
    try {
      const reply = await sample([
        `Busca en la web los acordes de esta canción: ${name}.${link ? ` Versión de referencia: ${link}` : ''}`,
        'Devuelve SOLO los acordes, nunca la letra.',
        'Responde SOLO con JSON: {"encontrada":true,"acordes":"[Verso] | C | G |\\n[Coro] | F | C |","cejilla":0,"compas":4,"tempo":90,"nota":"una frase sobre lo fiable que es"}',
        'Cada barra | es un compás. Usa cifrado inglés, solo mayores, menores, 7, m7, maj7, sus2, sus4, add9, dim, aug y bajos con /.',
        'Si hay cejilla, da las formas que se pisan. Si no encuentras la canción, responde {"encontrada":false}. No inventes acordes.',
      ].join('\n'), { webSearch: true, signal: abort.signal, cache: false });
      const data = JSON.parse(reply.text.slice(reply.text.indexOf('{'), reply.text.lastIndexOf('}') + 1));
      if (!data.encontrada || typeof data.acordes !== 'string') {
        $('search-msg').textContent = 'No encontré los acordes. Revisa el nombre o prueba con un archivo de audio.';
      } else {
        show(data.acordes, {
          title: name, capo: Number(data.cejilla) || 0, bpm: Number(data.tempo) || 0,
          meter: [3, 4].includes(data.compas) ? data.compas : 4,
        });
        $('search-msg').textContent = typeof data.nota === 'string' ? data.nota : 'Listo. Compruébalos de oído.';
        $('sources').replaceChildren(...(reply.sources || []).filter((s) => /^https?:\/\//.test(s.url)).slice(0, 4).map((s) => {
          const item = document.createElement('li');
          const a = document.createElement('a');
          a.href = s.url;
          a.target = '_blank';
          a.rel = 'noopener';
          a.textContent = s.title || s.url;
          item.append(a);
          return item;
        }));
      }
    } catch (e) {
      const why = {
        rate_limited: 'Demasiadas peticiones seguidas. Espera un momento.',
        not_granted: 'No hay permiso para consultar a Claude desde aquí.',
      }[e && e.code];
      $('search-msg').textContent = abort.signal.aborted ? 'Cancelado.' : why || 'La búsqueda falló. Vuelve a intentarlo.';
    }
    $('search').disabled = false;
    $('stop-search').hidden = true;
  }

  async function analyze() {
    $('analyze').disabled = true;
    $('media-msg').textContent = 'Leyendo el archivo…';
    const AC = window.AudioContext || window.webkitAudioContext;
    let context = null;
    try {
      context = new AC();
      const audio = await context.decodeAudioData(await file.arrayBuffer());
      if (audio.duration > 600) throw new Error('long');
      const mono = new Float32Array(audio.length);
      for (let c = 0; c < audio.numberOfChannels; c++) {
        const data = audio.getChannelData(c);
        for (let i = 0; i < mono.length; i++) mono[i] += data[i] / audio.numberOfChannels;
      }
      const meter = Taller.meter();
      const result = await Listen.analyze(mono, audio.sampleRate, {
        meter, bpm: Number($('media-bpm').value) || 0,
        progress: (p) => { $('media-msg').textContent = `Escuchando… ${Math.round(p * 100)} %`; },
      });
      if (!result.bars) {
        $('media-msg').textContent = 'No oí acordes claros en ese archivo.';
      } else {
        show(result.text, { title: file.name.replace(/\.[^.]+$/, ''), bpm: result.bpm, capo: 0, meter });
        $('media-msg').textContent = `${result.bars} compases a unos ${result.bpm} ppm. Si los cambios no cuadran, escribe el tempo correcto y repite.`;
      }
    } catch (e) {
      $('media-msg').textContent = e.message === 'long'
        ? 'El archivo dura más de 10 minutos. Recorta la parte que te interesa.'
        : 'El navegador no pudo leer ese archivo. Prueba con mp3 o wav.';
    } finally {
      if (context) context.close();
      $('analyze').disabled = false;
    }
  }

  $('link').oninput = updateLinks;
  $('song-name').oninput = updateLinks;
  $('search').onclick = search;
  $('stop-search').onclick = () => abort && abort.abort();
  $('media').onchange = (e) => {
    file = e.target.files[0] || null;
    if (url) URL.revokeObjectURL(url);
    url = file && URL.createObjectURL(file);
    $('player').hidden = !file;
    if (file) $('player').src = url;
    $('analyze').disabled = !file;
    $('media-msg').textContent = '';
  };
  $('analyze').onclick = analyze;
  $('use-found').onclick = () => {
    Taller.use($('found').value, found);
    $('chords').scrollIntoView({ block: 'center' });
  };
  updateLinks();

  if (window.claude && window.claude.use) {
    window.claude.use('sample').then(async (s) => {
      if (!s) return;
      const limits = await s.limits();
      if (!limits.webSearch) return;
      sample = s;
      $('search').hidden = false;
    }).catch(() => {});
  }
})();

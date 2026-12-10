// Doraemon episode with Japanese, romaji and English subtitles under the YouTube video.
// Data: untertitel/<nr>.json (made by app_daten.py). Text is only set via textContent.
(function () {
  const L = window.Logic;
  const $ = id => document.getElementById(id);
  const SHOW_KEY = 'dora-watch-show';
  // The rights holder blocks embedding (YouTube error 150), so the video plays in the YouTube app
  // and this page follows with its own clock. Lines are read aloud from recorded files (audio.json).
  let ep = null, current = -1, audioMap = {}, audio = null;
  let base = 0, startedAt = null, follow = false;
  const clock = () => base + (startedAt === null ? 0 : (Date.now() - startedAt) / 1000);
  function setClock(s) { base = Math.max(0, s); if (startedAt !== null) startedAt = Date.now(); }

  const fmt = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  // Episode word stems, so 厳しい also marks 厳しく (dictionary form minus the last kana).
  // Particles が/を are dropped on both sides, so お腹が空いた also marks お腹空いた.
  const noParticles = s => s.replace(/[がを]/g, '');
  const stems = () => ep.woerter.map(w => { const j = noParticles(w.jp); return { w, stem: /[ぁ-ん]$/.test(j) && j.length > 1 ? j.slice(0, -1) : j }; });

  // Puts coloured words into el. Tapping a word shows its meaning in the tip line.
  function paint(el, parts, line, field) {
    el.textContent = '';
    for (const p of parts) {
      let node;
      if (p.color < 0) node = document.createTextNode(p.text);
      else {
        node = document.createElement('span');
        node.className = 'w w' + (p.color % 6);
        node.textContent = p.text;
        const t = line.teile[p.color];
        node.addEventListener('click', e => { e.stopPropagation(); $('tip').textContent = t[0] + ' (' + t[1] + ') = ' + t[2].split('|').join(' … '); });
      }
      if (field === 'jp' && stems().some(s => noParticles(p.text).includes(s.stem))) {
        const m = document.createElement('mark');
        m.className = 'vocab';
        m.append(node);
        node = m;
      }
      el.append(node);
    }
  }

  function showLine(i) {
    if (i === current) return;
    const old = $('lines').children[current];
    if (old) old.classList.remove('now');
    current = i;
    const z = ep.zeilen[i];
    if (!z) { $('now-jp').textContent = ''; $('now-romaji').textContent = ''; $('now-en').textContent = ''; return; }
    const c = L.colorize(z);
    paint($('now-jp'), c.jp, z, 'jp');
    paint($('now-romaji'), c.romaji, z, 'romaji');
    paint($('now-en'), c.en, z, 'en');
    const li = $('lines').children[i];
    li.classList.add('now');
    const box = $('player-box').getBoundingClientRect().bottom;
    const r = li.getBoundingClientRect();
    if (r.top < box || r.bottom > window.innerHeight) window.scrollBy({ top: r.top - box - 8, behavior: 'smooth' });
  }

  function lineAt(t) {
    for (let i = ep.zeilen.length - 1; i >= 0; i--) if (t >= ep.zeilen[i].s) return t < ep.zeilen[i].e + 1.5 ? i : -1;
    return -1;
  }

  // Jump to a line: clock follows, line is read aloud (unless the clock is running with the video).
  function play(i) {
    const n = Math.max(0, Math.min(ep.zeilen.length - 1, i)), z = ep.zeilen[n];
    if (!z) return;
    setClock(z.s);
    showLine(n);
    if (startedAt === null) say(z);
  }

  function say(z) {
    const file = audioMap[L.sayText(z)];
    if (!file) return;
    if (!audio) { audio = new Audio(); audio.setAttribute('playsinline', ''); }
    audio.src = 'audio/' + file + '.mp3';
    let speed = 100;
    try { speed = localStorage.getItem('dora-speed'); } catch (e) { /* keep 100 */ }
    L.setSpeed(audio, speed);
    const p = audio.play();
    if (p && p.catch) p.catch(() => {});
  }

  function tick() {
    const t = clock();
    $('clock').textContent = fmt(t);
    $('yt').href = 'https://www.youtube.com/watch?v=' + ep.video + '&t=' + Math.floor(Math.max(0, t - 2)) + 's';
    if (startedAt === null && !follow) return;
    const i = lineAt(t);
    if (i >= 0) showLine(i);
  }

  function startStop() {
    if (startedAt === null) { startedAt = Date.now(); follow = true; $('clock-btn').textContent = '⏸ Pause'; }
    else { base = clock(); startedAt = null; $('clock-btn').textContent = '▶ Start'; }
  }

  function toggles() {
    let show = { jp: true, ro: true, en: true };
    try { show = Object.assign(show, JSON.parse(localStorage.getItem(SHOW_KEY)) || {}); } catch (e) { /* defaults */ }
    const apply = () => {
      for (const k of ['jp', 'ro', 'en']) {
        $('show-' + k).setAttribute('aria-pressed', String(show[k]));
        document.body.classList.toggle('hide-' + k, !show[k]);
      }
      try { localStorage.setItem(SHOW_KEY, JSON.stringify(show)); } catch (e) { /* not saved */ }
    };
    for (const k of ['jp', 'ro', 'en']) $('show-' + k).addEventListener('click', () => { show[k] = !show[k]; apply(); });
    apply();
  }

  function build() {
    document.title = 'Doraemon ' + ep.nr + ': ' + ep.titel_en;
    $('title').textContent = 'Episode ' + ep.nr + ': ' + ep.titel + ' (' + ep.titel_en + ')';
    for (const w of ep.woerter) {
      const li = document.createElement('li');
      li.textContent = w.jp + ' (' + w.romaji + ') = ' + w.en;
      $('words').append(li);
    }
    ep.zeilen.forEach((z, i) => {
      const li = document.createElement('li');
      const c = L.colorize(z);
      const t = document.createElement('span'); t.className = 't'; t.textContent = fmt(z.s);
      const jp = document.createElement('div'); jp.className = 'jp'; jp.lang = 'ja'; paint(jp, c.jp, z, 'jp');
      jp.prepend(t);
      const ro = document.createElement('div'); ro.className = 'ro'; paint(ro, c.romaji, z, 'romaji');
      const en = document.createElement('div'); en.className = 'en'; paint(en, c.en, z, 'en');
      li.append(jp, ro, en);
      li.addEventListener('click', () => play(i));
      $('lines').append(li);
    });
    $('prev').addEventListener('click', () => play(current - 1));
    $('again').addEventListener('click', () => play(Math.max(current, 0)));
    $('next').addEventListener('click', () => play(current + 1));
    toggles();
    $('clock-btn').addEventListener('click', startStop);
    $('minus').addEventListener('click', () => { setClock(clock() - 2); tick(); });
    $('plus').addEventListener('click', () => { setClock(clock() + 2); tick(); });
    $('watch').hidden = false;
    setInterval(tick, 200);
    tick();

  }

  function chooser(list) {
    $('choose').hidden = false;
    if (!list.length) { $('episodes').textContent = 'No episodes with subtitles yet.'; return; }
    for (const e of list) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = '?f=' + e.nr;
      a.textContent = 'Episode ' + e.nr + ': ' + e.titel + ' (' + e.titel_en + ')';
      li.append(a);
      $('episodes').append(li);
    }
  }

  fetch('audio.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).then(m => { audioMap = m || {}; }).catch(() => {});
  const nr = new URLSearchParams(location.search).get('f');
  const fail = () => { $('warning').textContent = 'Could not load the subtitles. Please reload the page.'; };
  if (!nr || !/^\d{1,3}$/.test(nr)) {
    fetch('untertitel/index.json', { cache: 'no-cache' }).then(r => r.json()).then(chooser).catch(fail);
  } else {
    fetch('untertitel/' + nr + '.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(d => { ep = d; build(); }).catch(fail);
  }
})();

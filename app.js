// User interface. All data stays in this browser (localStorage). Text is only set via textContent.
(function () {
  const KEY = 'dora-vocab-v1';
  const L = window.Logic;
  const $ = id => document.getElementById(id);
  let data = null, state = L.emptyState(), deck = 'phrases', pending = [], open = false;

  function load() {
    try { state = L.cleanState(JSON.parse(localStorage.getItem(KEY))); } catch (e) { state = L.emptyState(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { $('warning').textContent = 'Your browser does not allow saving. Progress is lost when you close this page.'; }
  }
  const today = () => L.dayString(new Date());
  const cards = () => deck === 'vocab' ? L.vocabCards(data, state) : deck === 'work' ? L.workCards(data) : deck === 'anime' ? L.animeCards(data) : deck === 'phrases' ? L.phraseCards(data) : L.kanaCards(data);

  // Every card of the chosen deck (vocabulary: unlocked videos plus own words).
  const DECK_NAMES = { phrases: 'All phrases', vocab: 'All words', kana: 'All kana', work: 'All snow & work words', anime: 'All Doraemon words' };
  function showAll() {
    const words = cards();
    $('all-title').textContent = DECK_NAMES[deck] + ' (' + words.length + ')';
    $('all-list').textContent = '';
    for (const w of words) {
      const li = document.createElement('li');
      const jp = document.createElement('b');
      jp.lang = 'ja';
      jp.textContent = w.jp;
      const info = document.createElement('small');
      info.textContent = (w.en || w.merk) + (/^Answer:/.test(w.merk || '') ? ' / ' + w.merk : '') + (state.cards[w.id] ? '' : ' (new)');
      li.append(jp, w.romaji, info);
      $('all-list').append(li);
    }
  }

  function start() {
    showAll();
    pending = L.queue(cards(), state, today());
    open = false;
    show();
  }

  function show() {
    const card = pending[0];
    $('tab-vocab').setAttribute('aria-pressed', String(deck === 'vocab'));
    $('tab-kana').setAttribute('aria-pressed', String(deck === 'kana'));
    $('tab-work').setAttribute('aria-pressed', String(deck === 'work'));
    $('tab-anime').setAttribute('aria-pressed', String(deck === 'anime'));
    $('tab-phrases').setAttribute('aria-pressed', String(deck === 'phrases'));
    $('upto').value = String(Math.min(state.upto, data.videos.length));
    $('count').textContent = pending.length ? pending.length + ' cards left, ' + L.newLeft(state, today()) + ' new cards possible today' : '';
    $('card').hidden = !card;
    $('empty').hidden = !!card;
    if (!card) {
      const all = cards();
      if (!all.length) $('empty').textContent = "No words yet. Choose the video number above, or add your own word below.";
      else if (!L.newLeft(state, today()) && all.some(c => !state.cards[c.id])) $('empty').textContent = 'Done for today. You reached ' + L.NEW_PER_DAY + ' new cards, more tomorrow.';
      else $('empty').textContent = 'Done for today. Nothing is due right now.';
      return;
    }
    $('front').textContent = card.jp;
    $('romaji').textContent = card.romaji;
    $('english').textContent = card.en;
    $('hook').textContent = card.merk ? 'Memory hook: ' + card.merk : '';
    $('romaji').hidden = deck === 'kana' && !open; // vocabulary: reading helps; kana deck: reading is the answer
    $('back').hidden = !open;
    $('reveal').hidden = open;
    $('answers').hidden = !open;
  }

  // iPhone: speech is muted by the silent switch. Playing a media element first (and the
  // "playback" audio session where Safari has it) moves the page to the media channel.
  let silent = null;
  function silentWav() {
    const n = 4000, b = new DataView(new ArrayBuffer(44 + n * 2));
    const s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
    s(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true);
    b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 8000, true); b.setUint32(28, 16000, true);
    b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, n * 2, true);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  }
  function mediaChannel() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* older Safari */ }
    try {
      if (!silent) { silent = new Audio(silentWav()); silent.setAttribute('playsinline', ''); }
      silent.currentTime = 0;
      const p = silent.play();
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* speech still works with the switch off */ }
  }

  // Reads the card aloud with the device's own Japanese voice (no service, no key).
  function say() {
    mediaChannel();
    if (!('speechSynthesis' in window)) {
      $('warning').textContent = 'No audio in this browser. Open this page in Safari or Chrome.';
      return;
    }
    const card = pending[0];
    if (!card) return;
    const u = new SpeechSynthesisUtterance(card.jp.replace(/[~～〜]/g, '').split('→')[0]);
    u.lang = 'ja-JP';
    u.rate = 0.85;
    const voice = speechSynthesis.getVoices().find(v => v.lang.replace('_', '-').startsWith('ja'));
    if (voice) u.voice = voice;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }

  function reply(good) {
    const card = pending.shift();
    if (!card) return;
    L.answer(state, card.id, good, today());
    if (!good) pending.push(card); // comes again in this round
    save();
    showAll();
    open = false;
    show();
  }

  function showOwn() {
    const list = $('own-list');
    list.textContent = '';
    for (const w of state.own) {
      const li = document.createElement('li');
      const span = document.createElement('span');
      span.textContent = w.jp + (w.romaji ? ' (' + w.romaji + ')' : '') + ' = ' + w.en;
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = 'Delete';
      del.addEventListener('click', () => {
        if (!confirm('Delete "' + w.jp + '"?')) return;
        state.own = state.own.filter(x => x.id !== w.id);
        delete state.cards[w.id];
        save(); showOwn(); start();
      });
      li.append(span, del);
      list.append(li);
    }
  }

  function addOwn(event) {
    event.preventDefault();
    const val = n => $('f-' + n).value.trim();
    if (!val('jp') || !val('en')) return;
    state.own.push({ id: 'o:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), jp: val('jp'), romaji: val('romaji'), en: val('en'), merk: val('merk') });
    save();
    $('own-form').reset();
    showOwn(); start();
  }

  function exportBackup() {
    const blob = new Blob([JSON.stringify(Object.assign({ app: 'dora-vocab' }, state), null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'dora-vocab-backup-' + today() + '.json';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function importBackup(event) {
    const file = event.target.files[0];
    if (!file) return;
    file.text().then(text => {
      const raw = JSON.parse(text);
      if (!raw || raw.app !== 'dora-vocab') throw new Error('not a backup');
      if (!confirm('Replace the progress on this device with the backup?')) return;
      const upto = state.upto;
      state = L.unlock(L.cleanState(raw), upto);
      save(); showOwn(); start();
      $('backup-info').textContent = 'Backup loaded.';
    }).catch(() => { $('backup-info').textContent = 'This file is not a Dora vocab backup.'; });
    event.target.value = '';
  }

  // A home screen app has its own storage, so the link in Dora's message cannot unlock words there.
  $('upto').addEventListener('change', e => { state.upto = Number(e.target.value); save(); start(); });
  $('tab-vocab').addEventListener('click', () => { deck = 'vocab'; start(); });
  $('tab-kana').addEventListener('click', () => { deck = 'kana'; start(); });
  $('tab-work').addEventListener('click', () => { deck = 'work'; start(); });
  $('tab-anime').addEventListener('click', () => { deck = 'anime'; start(); });
  $('tab-phrases').addEventListener('click', () => { deck = 'phrases'; start(); });
  $('reveal').addEventListener('click', () => { open = true; show(); });
  $('say').addEventListener('click', say);
  if ('speechSynthesis' in window) speechSynthesis.getVoices();
  $('again').addEventListener('click', () => reply(false));
  $('good').addEventListener('click', () => reply(true));
  $('own-form').addEventListener('submit', addOwn);
  $('export').addEventListener('click', exportBackup);
  $('import').addEventListener('change', importBackup);

  load();
  L.unlock(state, new URLSearchParams(location.search).get('upto'));
  save();
  fetch('words.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => {
    data = d;
    for (let n = 0; n <= d.videos.length; n++) $('upto').add(new Option(n ? String(n) : 'none', String(n)));
    showOwn();
    start();
  }).catch(() => { $('warning').textContent = 'Could not load the words. Please reload the page.'; });
})();

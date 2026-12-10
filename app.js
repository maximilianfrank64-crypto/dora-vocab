// User interface. All data stays in this browser (localStorage). Text is only set via textContent.
(function () {
  const KEY = 'dora-vocab-v1';
  const L = window.Logic;
  const $ = id => document.getElementById(id);
  let data = null, state = L.emptyState(), deck = 'all', pending = [], open = false;

  function load() {
    try { state = L.cleanState(JSON.parse(localStorage.getItem(KEY))); } catch (e) { state = L.emptyState(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { $('warning').textContent = 'Your browser does not allow saving. Progress is lost when you close this page.'; }
  }
  const today = () => L.dayString(new Date());
  const cards = () => L.visible(deckCards(), today());
  const deckCards = () => deck === 'all' ? L.allCards(data, state) : deck === 'vocab' ? L.vocabCards(data, state) : deck === 'work' ? L.workCards(data) : deck === 'anime' ? L.animeCards(data) : deck === 'phrases' ? L.phraseCards(data) : L.kanaCards(data);

  // Every card of the chosen deck (vocabulary: unlocked videos plus own words).
  const DECK_NAMES = { all: 'All cards', phrases: 'All phrases', vocab: 'All words', kana: 'All kana', work: 'All snow & work words', anime: 'All Doraemon words' };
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

  // Phrases: same word, same colour in Japanese, romaji and English (spans, text via textContent).
  function paint(el, parts, text) {
    el.textContent = '';
    if (!parts) { el.textContent = text; return; }
    for (const p of parts) {
      if (p.color < 0) { el.append(p.text); continue; }
      const s = document.createElement('span');
      s.className = 'w w' + (p.color % 6);
      s.textContent = p.text;
      el.append(s);
    }
  }

  // Number cards get new random numbers each time they come up (kept while the card is open).
  let shown = null;
  function current() {
    const c = pending[0];
    if (!c) return null;
    if (!shown || shown.base !== c) shown = { base: c, card: L.randomize(c) };
    return shown.card;
  }
  function show() {
    const card = current();
    $('tab-all').setAttribute('aria-pressed', String(deck === 'all'));
    $('tab-vocab').setAttribute('aria-pressed', String(deck === 'vocab'));
    $('tab-kana').setAttribute('aria-pressed', String(deck === 'kana'));
    $('tab-work').setAttribute('aria-pressed', String(deck === 'work'));
    $('tab-anime').setAttribute('aria-pressed', String(deck === 'anime'));
    $('tab-phrases').setAttribute('aria-pressed', String(deck === 'phrases'));
    $('upto').value = String(Math.min(state.upto, data.videos.length));
    const fresh = pending.filter(c => !state.cards[c.id]).length;
    const more = L.newAvailable(cards(), state, today()) - fresh > 0;
    $('count').textContent = pending.length ? pending.length + (pending.length === 1 ? ' card' : ' cards') + ' left' + (fresh ? ', ' + fresh + ' new' : ', no new ones') : '';
    $('more').hidden = !more;
    $('more').textContent = '+ ' + L.NEW_STEP + ' new cards';
    $('stop').hidden = !state.wanted;
    $('card').hidden = !card;
    $('empty').hidden = !!card;
    if (!card) {
      const all = cards();
      if (!all.length) $('empty').textContent = "No words yet. Choose the video number above, or add your own word below.";
      else if (more) $('empty').textContent = 'All reviews done. Want more? Tap the button above for new cards.';
      else $('empty').textContent = 'Done for today. Nothing is due right now.';
      return;
    }
    const colors = card.teile && card.teile.length ? L.colorize(card) : null;
    paint($('front'), colors && colors.jp, card.jp);
    paint($('romaji'), colors && colors.romaji, card.romaji);
    paint($('english'), colors && colors.en, card.en);
    $('hook').textContent = card.merk ? 'Memory hook: ' + card.merk : '';
    $('romaji').hidden = card.id.startsWith('h:') && !open; // vocabulary: reading helps; kana deck: reading is the answer
    $('back').hidden = !open;
    $('reveal').hidden = open;
    $('answers').hidden = !open;
  }

  // Reads the card aloud with the device's own Japanese voice (no service, no key).
  // Recorded files (audio.json: text -> file) also play when the iPhone is on silent.
  // Own words have no file, they use the device voice (silent switch must be off).
  let audioMap = {}, player = null;
  // Speaking speed, remembered on this device (the Doraemon page uses it too).
  let speed = 100;
  try { speed = L.cleanSpeed(localStorage.getItem('dora-speed')); } catch (e) { /* keep 100 */ }
  function showSpeed() { $('speed').value = String(speed); $('speed-value').textContent = speed + ' %'; }
  $('speed').addEventListener('input', e => { speed = L.cleanSpeed(e.target.value); showSpeed(); });
  $('speed').addEventListener('change', () => {
    try { localStorage.setItem('dora-speed', String(speed)); } catch (e) { /* only for now */ }
    say();
  });
  showSpeed();
  function say() {
    const card = current();
    if (!card) return;
    if (card.sprich) return sayList(card.sprich.map(t => audioMap[t]), card.jp);
    const text = L.sayText(card), file = audioMap[text];
    if (file) {
      if (!player) { player = new Audio(); player.setAttribute('playsinline', ''); }
      if ('speechSynthesis' in window) speechSynthesis.cancel();
      player.onended = null;
      player.src = 'audio/' + file + '.mp3';
      L.setSpeed(player, speed);
      const p = player.play();
      if (p && p.catch) p.catch(() => sayDevice(text));
      return;
    }
    sayDevice(text);
  }
  // Plays several sound files one after another (random number cards).
  function sayList(files, text) {
    if (files.some(f => !f)) return sayDevice(text);
    if (!player) { player = new Audio(); player.setAttribute('playsinline', ''); }
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    let i = 0;
    const next = () => {
      if (i >= files.length) { player.onended = null; return; }
      player.src = 'audio/' + files[i++] + '.mp3';
      L.setSpeed(player, speed);
      const p = player.play();
      if (p && p.catch) p.catch(() => { player.onended = null; sayDevice(text); });
    };
    player.onended = () => setTimeout(next, 250);
    next();
  }
  function sayDevice(text) {
    if (!('speechSynthesis' in window)) {
      $('warning').textContent = 'No audio in this browser. Open this page in Safari or Chrome.';
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP';
    u.rate = 0.85 * speed / 100;
    const voice = speechSynthesis.getVoices().find(v => v.lang.replace('_', '-').startsWith('ja'));
    if (voice) u.voice = voice;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }

  function reply(good) {
    const card = pending.shift();
    if (!card) return;
    L.answer(state, card.id, good, today(), card.gruppe);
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
  $('tab-all').addEventListener('click', () => { deck = 'all'; start(); });
  $('tab-vocab').addEventListener('click', () => { deck = 'vocab'; start(); });
  $('tab-kana').addEventListener('click', () => { deck = 'kana'; start(); });
  $('tab-work').addEventListener('click', () => { deck = 'work'; start(); });
  $('tab-anime').addEventListener('click', () => { deck = 'anime'; start(); });
  $('tab-phrases').addEventListener('click', () => { deck = 'phrases'; start(); });
  $('more').addEventListener('click', () => { L.wantMore(cards(), state, today()); save(); start(); });
  $('stop').addEventListener('click', () => { state.wanted = 0; save(); start(); });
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
  fetch('audio.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).then(m => { audioMap = m || {}; }).catch(() => {});
  fetch('words.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => {
    data = d;
    for (let n = 0; n <= d.videos.length; n++) $('upto').add(new Option(n ? String(n) : 'none', String(n)));
    showOwn();
    start();
  }).catch(() => { $('warning').textContent = 'Could not load the words. Please reload the page.'; });
})();

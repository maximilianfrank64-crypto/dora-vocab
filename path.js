// Start page and daily session. Progress stays in this browser (localStorage). Text only via textContent.
(function () {
  const KEY = 'dora-path-v1';
  const P = window.Path;
  const $ = id => document.getElementById(id);
  let data = null, state = P.emptyState(), audio = {}, player = null, run = null, startMode = '';
  const today = () => P.dayString(new Date());

  function load() {
    try { state = P.cleanState(JSON.parse(localStorage.getItem(KEY))); } catch (e) { state = P.emptyState(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { put($('warning'), ['Your browser does not allow saving. Progress is lost when you close this page.', 'Dein Browser erlaubt kein Speichern. Der Fortschritt ist weg, wenn du die Seite schließt.']); }
  }
  // Texts come as [English, German]. Both are on the page, CSS shows one of them.
  function put(e, text) {
    if (!Array.isArray(text)) { e.textContent = text; return; }
    e.textContent = '';
    ['en', 'de'].forEach((lang, i) => { const s = document.createElement('span'); s.className = lang; s.lang = lang; s.textContent = text[i]; e.append(s); });
  }
  const both = x => [x.en, x.de], title = l => [l.title, l.titleDe];
  const ui = () => document.documentElement.dataset.ui;
  const one = (en, de) => ui() === 'de' ? de : en; // for labels and dialogs
  function setUi(lang) { document.documentElement.dataset.ui = document.documentElement.lang = lang; }
  function startUi() {
    let lang = null;
    try { lang = localStorage.getItem('dora-lang'); } catch (e) { /* no storage */ }
    setUi(lang === 'de' || lang === 'en' ? lang : /^de/i.test(navigator.language || '') ? 'de' : 'en');
  }
  function switchUi() {
    setUi(one('de', 'en'));
    try { localStorage.setItem('dora-lang', ui()); } catch (e) { /* no storage */ }
  }
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) put(e, text);
    if (tag === 'button') e.type = 'button';
    return e;
  }
  function ja(tag, cls, text) { const e = el(tag, cls, text); e.lang = 'ja'; return e; }
  function say(text) {
    if (!audio[text]) return;
    if (!player) { player = new Audio(); player.setAttribute('playsinline', ''); }
    player.src = 'audio/' + audio[text] + '.mp3';
    const p = player.play();
    if (p && p.catch) p.catch(() => {}); // the Listen button is always there
  }
  function listen(text) {
    const b = el('button', '', ['Listen', 'Anhören']);
    b.style.margin = '16px auto 0';
    b.addEventListener('click', () => say(text));
    return b;
  }

  const knownText = (known, total) => [known + ' of ' + total + ' words known', known + ' von ' + total + ' Wörtern gekonnt'];

  // ---------- Start page ----------
  function home() {
    run = null;
    $('session').hidden = true;
    $('home').hidden = false;
    const t = today(), known = P.wordsKnown(data, state).length, total = P.goal(data, known);
    const started = P.wordsStarted(data, state).length, done = state.days.includes(t);
    $('n-streak').textContent = P.streak(state, t);
    $('n-level').textContent = state.level + '/' + data.levels.length;
    $('n-points').textContent = state.points;
    put($('known'), knownText(known, total));
    $('known-bar').style.width = known / total * 100 + '%';
    const more = started - known;
    put($('learning'), [(more > 0 ? more + ' more in practice. ' : '') + 'A word counts after correct answers on 3 different days.',
      (more > 0 ? more + ' weitere in Übung. ' : '') + 'Ein Wort zählt, wenn du es an 3 verschiedenen Tagen richtig hattest.']);
    const l = data.levels[state.level];
    startMode = !done ? '' : l ? 'level' : 'review';
    put($('start'), !done ? ['Today (about 8 min)', 'Heute (etwa 8 Min.)'] : l ? ['Play level ' + l.nr, 'Level ' + l.nr + ' spielen'] : ['Practice more', 'Weiter üben']);
    $('review').hidden = !done || !l;
    put($('today-info'), done ? ['Daily goal done.' + (l ? ' Next: ' + l.title : ' All levels done!'), 'Tagesziel geschafft.' + (l ? ' Als Nächstes: ' + l.titleDe : ' Alle Level fertig!')]
      : P.newLevelToday(data, state, t) ? levelName(l) : ['Review day. No new words.', 'Wiederholungstag. Keine neuen Wörter.']);
    const dots = P.dots(state, t), n = dots.filter(d => d.done).length;
    put($('dots-title'), [n + ' of 14 days (goal: 10)', n + ' von 14 Tagen (Ziel: 10)']);
    $('dots').setAttribute('aria-label', one(n + ' of 14 days practised', n + ' von 14 Tagen geübt'));
    $('dots').textContent = '';
    for (const d of dots) $('dots').append(el('i', (d.done ? 'done' : '') + (d.today ? ' today' : '')));
    // Only the current stage is open, the others are in "All levels".
    const now = P.stage(data, state);
    put($('stage-title'), ['Stage ' + now.nr + ' of ' + now.of, 'Etappe ' + now.nr + ' von ' + now.of]);
    levelList($('path'), now.levels);
    $('all-levels').textContent = '';
    for (let i = 0; i < now.of; i++) {
      const ol = el('ol', 'path');
      levelList(ol, data.levels.slice(i * P.STAGE, (i + 1) * P.STAGE));
      $('all-levels').append(el('h2', '', ['Stage ' + (i + 1), 'Etappe ' + (i + 1)]), ol);
    }
  }
  function levelName(l) { return ['Level ' + l.nr + ': ' + l.title, 'Level ' + l.nr + ': ' + l.titleDe]; }
  function levelList(box, levels) {
    box.textContent = '';
    for (const x of levels) {
      const isDone = x.nr <= state.level, now = x.nr === state.level + 1;
      const li = el('li', isDone ? 'done' : now ? 'now' : 'later');
      li.append(el('span', 'nr', isDone ? '\u2713' : String(x.nr)));
      if (isDone) {
        const b = el('button', '', title(x));
        b.setAttribute('aria-label', one('Read the rule again: ' + x.title, 'Regel noch einmal lesen: ' + x.titleDe));
        b.addEventListener('click', () => begin({ steps: [{ type: 'rule', level: x }], level: 0, look: true }));
        li.append(b);
      } else li.append(el('span', '', now ? [x.title + ' (next)', x.titleDe + ' (als Nächstes)'] : title(x)));
      box.append(li);
    }
  }
  function chart() {
    const all = data.levels.flatMap(l => l.kana), kata = k => k.jp >= '\u30a1', marks = k => !kata(k) && k.jp.normalize('NFD').length > 1;
    for (const [name, list] of [['Hiragana', all.filter(k => !kata(k) && !marks(k))], [['Hiragana with marks', 'Hiragana mit Strichen'], all.filter(marks)], ['Katakana', all.filter(kata)]]) {
      const box = el('div', 'chart');
      for (const k of list) {
        const b = el('button');
        b.append(ja('b', '', k.jp), el('small', '', k.romaji));
        b.addEventListener('click', () => say(k.jp));
        box.append(b);
      }
      $('chart').append(el('h2', '', name), box);
    }
  }

  // ---------- Session ----------
  function begin(session) {
    run = { queue: session.steps.slice(), total: session.steps.length, done: 0, level: session.level, look: session.look, points: 0, before: P.wordsKnown(data, state).length };
    $('home').hidden = true;
    $('session').hidden = false;
    step();
  }
  function result(kind, text) { $('result').className = kind; put($('result'), text); }
  function next(label, fn) {
    $('next').hidden = !label;
    put($('next'), label || '');
    $('next').disabled = false;
    $('next').onclick = fn || null;
  }
  function advance() { run.done++; run.queue.shift(); step(); }
  function scored(good, retry) {
    if (!good) return;
    const p = retry ? 5 : 10;
    run.points += p;
    state.points += p;
  }
  // A wrong answer comes again at the end of this session.
  function again(st) { run.queue.push(Object.assign({}, st, { retry: true })); run.total++; }

  function step() {
    const st = run.queue[0], stage = $('stage');
    $('progress').style.width = run.done / run.total * 100 + '%';
    stage.textContent = '';
    result('', '');
    next('');
    $('finish').hidden = true;
    window.scrollTo(0, 0);
    if (!st) return run.look ? home() : end();
    ({ rule, word, quiz: choice, kana: choice, build })[st.type](st, stage);
  }

  function rule(st, stage) {
    const l = st.level, x = l.sentences[0], text = P.jpOf(x);
    const task = el('p', '', levelName(l));
    task.id = 'task';
    stage.append(task, el('strong', 'pattern', [l.pattern, l.patternDe]), el('p', 'center', [l.rule, l.ruleDe]));
    if (l.forms.length) {
      const list = el('div', 'forms');
      for (const f of l.forms) {
        const base = P.allWords(data).find(w => w.jp === f.base), row = el('p');
        row.append(ja('b', '', f.base + ' \u2192 ' + f.jp), el('small', '', both(f).map(x => base.romaji + ' \u2192 ' + f.romaji + ' = ' + x)));
        list.append(row);
      }
      stage.append(list);
    }
    const card = el('div', 'card center');
    card.style.marginTop = '16px';
    card.append(ja('p', 'mid', text), el('p', 'soft', P.romajiOf(x)), el('p', '', both(x)), listen(text));
    stage.append(card);
    next(run.look ? ['Back', 'Zurück'] : ['Got it', 'Verstanden'], advance);
  }
  function word(st, stage) {
    const w = st.word, task = el('p', '', ['New word', 'Neues Wort']);
    task.id = 'task';
    const box = el('div', 'center');
    box.append(ja('p', 'big', w.jp), el('p', 'soft', w.romaji), el('p', 'mid', both(w)), listen(w.jp));
    stage.append(task, box);
    say(w.jp);
    next(['Got it', 'Verstanden'], advance);
  }

  // Listening: the text stays hidden until the answer. "Show text" helps when the sound is off.
  function ear(text, show) {
    const box = el('div', 'row'), a = el('button', '', ['Listen', 'Anhören']), b = el('button', '', ['Show text', 'Text zeigen']);
    a.addEventListener('click', () => say(text));
    b.addEventListener('click', () => { b.disabled = true; show(); });
    box.append(a, b);
    say(text);
    return box;
  }

  // Words and kana: tap the right one of four answers.
  function choice(st, stage) {
    const isKana = st.type === 'kana', right = isKana ? st.kana : st.word, rev = !isKana && st.toJapanese, hear = !isKana && st.listen && audio[right.jp];
    const task = el('p', '', isKana ? ['Which sound is this?', 'Welcher Laut ist das?'] : hear ? ['Listen: what does it mean?', 'Hör zu: Was heißt das?']
      : rev ? ['How do you say it in Japanese?', 'Wie heißt das auf Japanisch?'] : ['What does it mean?', 'Was heißt das?']);
    task.id = 'task';
    stage.append(task);
    const secret = el('div');
    if (hear) {
      secret.hidden = true;
      secret.append(ja('p', 'big', right.jp), el('p', 'soft center', right.romaji));
      stage.append(secret, ear(right.jp, () => { secret.hidden = false; }));
    } else if (rev) stage.append(el('p', 'mid', both(right)));
    else {
      stage.append(ja('p', 'big', right.jp));
      if (!isKana) { stage.append(el('p', 'soft center', right.romaji)); say(right.jp); }
      else if (st.first) stage.append(el('p', 'soft center', [right.merk, right.merkDe]));
    }
    const box = el('div', isKana ? 'options two' : 'options'), buttons = [];
    for (const o of st.options) {
      const b = el('button');
      if (rev) b.append(ja('span', '', o.jp), el('small', '', o.romaji)); else put(b, isKana ? o.romaji : both(o));
      b.addEventListener('click', () => {
        const good = o === right;
        buttons.forEach((x, i) => { x.disabled = true; if (st.options[i] === right) x.classList.add('right'); });
        if (!good) { b.classList.add('wrong'); again(st); }
        secret.hidden = false;
        if (!isKana) P.answerWord(state, right.jp, good, today());
        scored(good, st.retry);
        save();
        say(right.jp);
        result(good ? 'good' : 'bad', good ? ['Correct!', 'Richtig!'].map(x => x + ' +' + (st.retry ? 5 : 10)) : ['Not yet. It comes again later.', 'Noch nicht. Es kommt später noch einmal.']);
        next(['Next', 'Weiter'], advance);
      });
      buttons.push(b);
      box.append(b);
    }
    stage.append(box);
  }

  // Puzzle: put the pieces in order. Tap a piece to place it, tap it again to take it back.
  function build(st, stage) {
    const x = st.sentence, picked = [], hear = st.listen && audio[P.jpOf(x)], task = el('p', '', hear ? ['Listen and build the sentence', 'Hör zu und baue den Satz'] : ['Build the sentence', 'Baue den Satz']);
    task.id = 'task';
    const line = el('div', 'tiles line'), pool = el('div', 'tiles');
    const secret = el('div');
    secret.append(el('p', 'mid', both(x)), el('p', 'soft center', ['Pattern: ' + st.pattern, 'Muster: ' + st.patternDe]));
    secret.hidden = !!hear;
    stage.append(task, secret);
    if (hear) stage.append(ear(P.jpOf(x), () => { secret.hidden = false; }));
    stage.append(line, pool);
    const tile = t => { const b = el('button'); b.append(ja('b', '', t[0]), el('small', '', t[1])); return b; };
    const poolButtons = st.tiles.map((t, i) => {
      const b = tile(t);
      b.addEventListener('click', () => { picked.push(i); draw(); });
      pool.append(b);
      return b;
    });
    function draw() {
      line.textContent = '';
      picked.forEach((i, n) => {
        const b = tile(st.tiles[i]);
        b.addEventListener('click', () => { picked.splice(n, 1); draw(); });
        line.append(b);
      });
      poolButtons.forEach((b, i) => { b.classList.toggle('used', picked.includes(i)); b.disabled = picked.includes(i); });
      next(['Check', 'Prüfen'], check);
      $('next').disabled = !picked.length;
    }
    function check() {
      const r = P.checkBuild(x, picked.map(i => st.tiles[i])), good = r !== 'wrong', text = P.jpOf(x);
      stage.querySelectorAll('.tiles button').forEach(b => { b.disabled = true; });
      secret.hidden = false;
      if (!good) again(st);
      scored(good, st.retry);
      save();
      say(text);
      if (r !== 'right') {
        pool.textContent = '';
        const sol = el('div', 'center');
        sol.append(ja('p', 'mid', text), el('p', 'soft', P.romajiOf(x)));
        pool.append(sol);
      }
      const plus = ' +' + (st.retry ? 5 : 10);
      result(good ? 'good' : 'bad', r === 'right' ? ['Correct!' + plus, 'Richtig!' + plus]
        : r === 'also' ? ['Also correct!' + plus + '. The usual order is above.', 'Auch richtig!' + plus + '. Oben steht die übliche Reihenfolge.']
        : ['Not yet. The right order is above. It comes again later.', 'Noch nicht. Oben steht die richtige Reihenfolge. Der Satz kommt später noch einmal.']);
      next(['Next', 'Weiter'], advance);
      $('next').disabled = false;
    }
    draw();
  }

  function end() {
    const firstToday = !state.days.includes(today());
    P.finish(state, today(), run.level);
    save();
    const known = P.wordsKnown(data, state).length, total = P.goal(data, known), stage = $('stage'), box = el('div', 'card center');
    box.append(el('p', 'mid', run.level ? ['Level ' + run.level + ' done!', 'Level ' + run.level + ' geschafft!'] : firstToday ? ['Done for today!', 'Für heute fertig!'] : ['Extra round done!', 'Extra-Runde geschafft!']));
    box.append(el('p', 'big', '+' + run.points), el('p', 'soft', ['points', 'Punkte']));
    const bar = el('div', 'bar'), fill = el('i');
    bar.append(fill);
    fill.style.width = run.before / total * 100 + '%';
    const s = P.streak(state, today());
    box.append(bar, el('p', '', knownText(known, total)), el('p', '', ['Streak: ' + s + (s === 1 ? ' day' : ' days'), 'Serie: ' + s + (s === 1 ? ' Tag' : ' Tage')]));
    stage.append(box);
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = known / total * 100 + '%'; }));
    if (state.level < data.levels.length) {
      next(['Play level ' + (state.level + 1), 'Level ' + (state.level + 1) + ' spielen'], () => play('level'));
      $('finish').hidden = false;
    } else next(['Finish', 'Fertig'], home);
  }

  // ---------- Backup ----------
  function exportBackup() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(Object.assign({ app: 'dora-path' }, state), null, 1)], { type: 'application/json' }));
    a.download = 'dora-backup-' + today() + '.json';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function importBackup(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    file.text().then(text => {
      const raw = JSON.parse(text);
      if (!raw || raw.app !== 'dora-path') throw new Error('not a backup');
      if (!confirm(one('Replace the progress on this device with the backup?', 'Fortschritt auf diesem Gerät durch die Sicherung ersetzen?'))) return;
      state = P.cleanState(raw);
      save(); home();
      put($('backup-info'), ['Backup loaded.', 'Sicherung geladen.']);
    }).catch(() => { put($('backup-info'), ['This file is not a backup of this app.', 'Diese Datei ist keine Sicherung dieser App.']); });
  }

  const play = mode => begin(P.session(data, state, today(), mode));
  $('start').addEventListener('click', () => play(startMode));
  $('review').addEventListener('click', () => play('review'));
  $('finish').addEventListener('click', home);
  $('quit').addEventListener('click', home);
  $('export').addEventListener('click', exportBackup);
  $('import').addEventListener('change', importBackup);
  // Left open overnight: show the new day.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && data && !run) home(); });

  document.querySelectorAll('.lang').forEach(b => b.addEventListener('click', switchUi));

  startUi();
  load();
  const get = f => fetch(f, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  get('audio.json').then(m => { audio = m; }).catch(() => {});
  get('path.json').then(d => { data = d; chart(); home(); }).catch(() => { put($('warning'), ['Could not load the lessons. Please reload the page.', 'Die Lektionen konnten nicht geladen werden. Bitte lade die Seite neu.']); });
})();

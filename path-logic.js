// The path: 20 levels, one short session a day. Pure logic (browser and node).
(function (root) {
  const DAYS = [0, 1, 3, 7, 14, 30]; // days until a word comes back
  const KNOWN = 3;        // a word counts as known after correct answers on 3 different days
  const MAX_REVIEW = 12;  // reviews per session; with more waiting, no new level comes that day

  const num = d => { const [y, m, n] = d.split('-').map(Number); return Date.UTC(y, m - 1, n) / 86400000; };
  const isDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const dayString = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const addDays = (d, n) => new Date((num(d) + n) * 86400000).toISOString().slice(0, 10);
  const nat = v => Math.max(0, Math.floor(Number(v)) || 0);

  function emptyState() { return { cards: {}, level: 0, levelDay: '', days: [], points: 0 }; }
  function cleanState(raw) {
    const s = emptyState();
    if (!raw || typeof raw !== 'object') return s;
    for (const [id, c] of Object.entries(raw.cards || {})) {
      if (c && Number.isInteger(c.box) && c.box >= 0 && c.box < DAYS.length && isDay(c.due)) s.cards[id] = { box: c.box, due: c.due };
    }
    s.level = nat(raw.level);
    s.points = nat(raw.points);
    if (isDay(raw.levelDay)) s.levelDay = raw.levelDay;
    if (Array.isArray(raw.days)) s.days = [...new Set(raw.days.filter(isDay))].sort();
    return s;
  }

  const levelsDone = (data, s) => data.levels.slice(0, s.level);
  const allWords = data => data.levels.flatMap(l => l.words);
  const jpOf = x => x.tiles.map(t => t[0]).join('');
  const romajiOf = x => x.tiles.map(t => t[1]).join(' ');
  function sayTexts(data) {
    return [...new Set(data.levels.flatMap(l => [...l.words.map(w => w.jp), ...l.sentences.map(jpOf), ...l.kana.map(k => k.jp)]))];
  }

  function shuffle(list, rnd) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  const wordsStarted = (data, s) => allWords(data).filter(w => s.cards[w.jp]);
  const wordsKnown = (data, s) => allWords(data).filter(w => s.cards[w.jp] && s.cards[w.jp].box >= KNOWN);
  const dueWords = (data, s, today) => wordsStarted(data, s).filter(w => s.cards[w.jp].due <= today)
    .sort((a, b) => num(s.cards[a.jp].due) - num(s.cards[b.jp].due));

  // One missed day does not end the streak, two missed days in a row do. Counts practised days.
  function streak(s, today) {
    let last = num(today) + 1, n = 0;
    for (const d of s.days.slice().reverse()) {
      if (num(d) > num(today)) continue;
      if (last - num(d) > (n ? 2 : 3)) break;
      last = num(d); n++;
    }
    return n;
  }

  function options(all, right, key, rnd) {
    const seen = new Set([right[key]]), out = [right];
    for (const x of shuffle(all, rnd)) {
      if (out.length === 4) break;
      if (seen.has(x[key]) || x.jp === right.jp) continue;
      seen.add(x[key]); out.push(x);
    }
    return shuffle(out, rnd);
  }
  function quiz(data, word, s, upTo, rnd) {
    const c = s.cards[word.jp];
    const pool = data.levels.slice(0, Math.max(1, upTo)).flatMap(l => l.words);
    return { type: 'quiz', word, toJapanese: !!c && c.box >= 2, options: options(pool, word, 'en', rnd) };
  }
  function kana(data, k, upTo, rnd) {
    const pool = data.levels.slice(0, Math.max(3, upTo)).flatMap(l => l.kana);
    return { type: 'kana', kana: k, options: options(pool, k, 'romaji', rnd) };
  }
  function build(level, sentence, rnd) {
    const tiles = sentence.tiles.concat(level.extra ? [level.extra] : []);
    let mixed = shuffle(tiles, rnd);
    for (let i = 0; i < 5 && mixed.slice(0, sentence.tiles.length).every((t, n) => t === tiles[n]); i++) mixed = shuffle(tiles, rnd);
    return { type: 'build', sentence, pattern: sentence.pattern || level.pattern, tiles: mixed };
  }

  // Does the first session of the day bring a new level? Only when the reviews fit. More levels: mode 'level'.
  function newLevelToday(data, s, today) {
    return s.level < data.levels.length && s.levelDay !== today && dueWords(data, s, today).length <= MAX_REVIEW;
  }

  // Today's session. mode 'review' = extra round without a new level,
  // 'level' = extra level: short review (waiting words, else the last level), then the next level.
  function session(data, s, today, mode, rnd) {
    rnd = rnd || Math.random;
    const done = levelsDone(data, s), steps = [];
    let review = dueWords(data, s, today).slice(0, MAX_REVIEW);
    const extra = mode === 'level' && s.level < data.levels.length;
    const withLevel = extra || (!mode && newLevelToday(data, s, today));
    if (extra) {
      const last = done.length ? done[done.length - 1].words : [];
      review = review.slice(0, 8);
      if (review.length < 3) review = review.concat(shuffle(last.filter(w => !review.includes(w)), rnd).slice(0, 3 - review.length));
    } else if (!withLevel && review.length < 8) {
      const more = shuffle(wordsStarted(data, s).filter(w => !review.includes(w)), rnd).sort((a, b) => s.cards[a.jp].box - s.cards[b.jp].box);
      review = review.concat(more.slice(0, 8 - review.length));
    }
    for (const w of review) steps.push(quiz(data, w, s, s.level + 1, rnd));
    const oldKana = shuffle(done.flatMap(l => l.kana), rnd).slice(0, 2);
    for (const k of oldKana) steps.push(kana(data, k, s.level, rnd));
    const old = shuffle(done.flatMap(l => l.sentences.map(x => [l, x])), rnd).slice(0, withLevel ? 2 : 4);
    for (const [l, x] of old) steps.push(build(l, x, rnd));
    if (withLevel) {
      const l = data.levels[s.level];
      steps.push({ type: 'rule', level: l });
      for (const group of [l.words.slice(0, 3), l.words.slice(3)]) {
        for (const w of group) steps.push({ type: 'word', word: w });
        for (const w of shuffle(group, rnd)) steps.push(quiz(data, w, s, l.nr, rnd));
      }
      for (const k of l.kana) steps.push(Object.assign(kana(data, k, l.nr, rnd), { first: true }));
      for (const x of l.sentences) steps.push(build(l, x, rnd));
    }
    return { steps, level: withLevel ? data.levels[s.level].nr : 0 };
  }

  // Extra practice before the due day never makes the pause longer.
  function answerWord(s, jp, good, today) {
    const old = s.cards[jp];
    if (good && old && num(old.due) > num(today)) return s;
    const box = good ? Math.min(DAYS.length - 1, (old ? old.box : 0) + 1) : 0;
    s.cards[jp] = { box, due: addDays(today, DAYS[box]) };
    return s;
  }

  // Parts of a sentence that belong together: everything up to a particle or a comma.
  const ENDS = ['は', 'が', 'を', 'に', 'で', 'と', 'も'];
  function parts(jps) {
    const out = [];
    let part = '';
    for (const t of jps) { part += t; if (ENDS.includes(t) || t.endsWith('、')) { out.push(part); part = ''; } }
    out.push(part);
    return out;
  }
  // 'right' = as shown, 'also' = other order that is fine in Japanese (verb still last), 'wrong'.
  function checkBuild(sentence, tiles) {
    const want = sentence.tiles.map(t => t[0]), got = tiles.map(t => t[0]);
    if (want.join('/') === got.join('/')) return 'right';
    if (sentence.alt === got.join('/')) return 'also';
    const a = parts(want), b = parts(got);
    if (a[a.length - 1] && a[a.length - 1] === b[b.length - 1] && a.slice().sort().join('/') === b.slice().sort().join('/')) return 'also';
    return 'wrong';
  }

  function finish(s, today, levelNr) {
    if (!s.days.includes(today)) { s.days.push(today); s.days.sort(); }
    if (levelNr === s.level + 1) { s.level = levelNr; s.levelDay = today; }
    return s;
  }

  // The last 14 days as dots, starting with the very first practised day.
  function dots(s, today) {
    const first = s.days[0] || today;
    const start = num(today) - num(first) >= 14 ? addDays(today, -13) : first;
    return Array.from({ length: 14 }, (_, i) => {
      const d = addDays(start, i);
      return { day: d, done: s.days.includes(d), today: d === today, future: num(d) > num(today) };
    });
  }

  const api = { DAYS, KNOWN, MAX_REVIEW, dayString, addDays, emptyState, cleanState, allWords, wordsStarted, wordsKnown, dueWords, streak, newLevelToday, session, answerWord, checkBuild, finish, dots, jpOf, romajiOf, sayTexts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Path = api;
})(this);

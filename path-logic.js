// The path: 100 levels in 5 stages, about 8 minutes per level. Pure logic (browser and node).
(function (root) {
  const DAYS = [0, 1, 3, 7, 14, 30, 90]; // days until a word comes back
  const KNOWN = 3;        // a word counts as known after correct answers on 3 different days
  const MAX_REVIEW = 15;  // reviews per session; with more waiting, no new level comes that day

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
    const seen = new Set([right[key], right.de]), out = [right];
    for (const x of shuffle(all, rnd)) {
      if (out.length === 4) break;
      if (seen.has(x[key]) || (x.de && seen.has(x.de)) || x.jp === right.jp || x.romaji === right.romaji) continue; // same sound = unfair when listening
      seen.add(x[key]); if (x.de) seen.add(x.de); out.push(x);
    }
    return shuffle(out, rnd);
  }
  // mode: 'japanese' = English shown, 'listen' = only the sound. Without: by how well the word is known.
  function quiz(data, word, s, upTo, rnd, mode) {
    const c = s.cards[word.jp];
    const pool = data.levels.slice(0, Math.max(1, upTo)).flatMap(l => l.words);
    return { type: 'quiz', word, toJapanese: mode === 'japanese' || (!mode && !!c && c.box >= 2), listen: mode === 'listen', options: options(pool, word, 'en', rnd) };
  }
  function kana(data, k, upTo, rnd) {
    const pool = data.levels.slice(0, Math.max(3, upTo)).flatMap(l => l.kana);
    return { type: 'kana', kana: k, options: options(pool, k, 'romaji', rnd) };
  }
  function build(level, sentence, rnd, listen) {
    const tiles = sentence.tiles.concat(level.extra ? [level.extra] : []);
    let mixed = shuffle(tiles, rnd);
    for (let i = 0; i < 5 && mixed.slice(0, sentence.tiles.length).every((t, n) => t === tiles[n]); i++) mixed = shuffle(tiles, rnd);
    return { type: 'build', listen: !!listen, sentence, pattern: sentence.pattern || level.pattern, patternDe: sentence.patternDe || level.patternDe, tiles: mixed };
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
      const last = done.slice(-2).flatMap(l => l.words);
      review = review.slice(0, 8);
      review = review.concat(shuffle(last.filter(w => !review.includes(w)), rnd).slice(0, 8 - review.length));
    } else if (!withLevel && review.length < MAX_REVIEW) {
      const more = shuffle(wordsStarted(data, s).filter(w => !review.includes(w)), rnd).sort((a, b) => s.cards[a.jp].box - s.cards[b.jp].box);
      review = review.concat(more.slice(0, MAX_REVIEW - review.length));
    }
    for (const w of review) steps.push(quiz(data, w, s, s.level + 1, rnd));
    const oldKana = shuffle(done.flatMap(l => l.kana), rnd).slice(0, 3);
    for (const k of oldKana) steps.push(kana(data, k, s.level, rnd));
    // Old sentences: half from the last 5 levels, the rest from everywhere.
    const pairs = list => shuffle(list.flatMap(l => l.sentences.map(x => [l, x])), rnd), count = withLevel ? (review.length > 8 ? 3 : 6) : 10;
    const recent = pairs(done.slice(-5)).slice(0, Math.ceil(count / 2));
    const old = recent.concat(pairs(done).filter(([, x]) => !recent.some(r => r[1] === x)).slice(0, count - recent.length));
    old.forEach(([l, x], i) => steps.push(build(l, x, rnd, i % 3 === 2)));
    if (withLevel) {
      const l = data.levels[s.level];
      steps.push({ type: 'rule', level: l });
      for (const group of [l.words.slice(0, 3), l.words.slice(3)]) {
        for (const w of group) steps.push({ type: 'word', word: w });
        for (const w of shuffle(group, rnd)) steps.push(quiz(data, w, s, l.nr, rnd));
      }
      for (const k of l.kana) steps.push(Object.assign(kana(data, k, l.nr, rnd), { first: true }));
      for (const x of l.sentences) steps.push(build(l, x, rnd));
      for (const w of shuffle(l.words, rnd)) steps.push(quiz(data, w, s, l.nr, rnd, 'japanese'));
      for (const w of shuffle(l.words, rnd)) steps.push(quiz(data, w, s, l.nr, rnd, 'listen'));
      for (const x of shuffle(l.sentences, rnd)) steps.push(build(l, x, rnd, true));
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
  const ENDS = ['は', 'が', 'を', 'に', 'で', 'と', 'も', 'から', 'まで', 'より'];
  // Words that may stand anywhere before the verb.
  const FREE = ['毎日', '時々', 'いつも', '明日', '今', '一緒に', '一人で', 'もう', '全部', '初めて', 'もう一度', 'たくさん', 'まっすぐ', 'きっと'];
  function parts(jps) {
    const out = [];
    let part = '';
    for (const [i, t] of jps.entries()) { part += t; if (ENDS.includes(t) || t.endsWith('、') || (part === t && FREE.includes(t) && !ENDS.includes(jps[i + 1]) && jps[i + 1] !== 'の' && jps[i + 1] !== 'なら、')) { out.push(part); part = ''; } }
    out.push(part);
    return out;
  }
  // Only time words with a comma may move. Every other comma ends a clause, and nothing moves out of a clause.
  const TIME = ['今、', '今日、', '明日、', '昨日、', '来週、', '朝、', '夜、'];
  const STRICT = ['こと', '思う', '会った']; // a sentence inside the sentence: only the shown order
  function clauses(jps) {
    const out = [[]];
    jps.forEach((t, i) => { out[out.length - 1].push(t); if (t.endsWith('、') && !TIME.includes(t) && i < jps.length - 1) out.push([]); });
    return out;
  }
  // 'right' = as shown, 'also' = other order that is fine in Japanese (verb still last), 'wrong'.
  function checkBuild(sentence, tiles) {
    const want = sentence.tiles.map(t => t[0]), got = tiles.map(t => t[0]);
    if (want.join('/') === got.join('/')) return 'right';
    if (sentence.alt === got.join('/')) return 'also';
    if (want.some(t => STRICT.includes(t))) return 'wrong';
    const a = clauses(want), b = clauses(got);
    const same = (x, y) => { const p = parts(x), q = parts(y); return p[p.length - 1] === q[q.length - 1] && p.sort().join('/') === q.sort().join('/'); };
    return a.length === b.length && a.every((x, i) => same(x, b[i])) ? 'also' : 'wrong';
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

  // The path is split into stages of 20 levels (100 words each).
  const STAGE = 20;
  function stage(data, s) {
    const nr = Math.min(Math.floor(s.level / STAGE), Math.ceil(data.levels.length / STAGE) - 1);
    const levels = data.levels.slice(nr * STAGE, (nr + 1) * STAGE);
    return { nr: nr + 1, of: Math.ceil(data.levels.length / STAGE), levels };
  }

  // Next goal: 100, 200, ... words.
  const goal = (data, known) => Math.min(allWords(data).length, (Math.floor(known / 100) + 1) * 100);

  const api = { goal, STAGE, stage, DAYS, KNOWN, MAX_REVIEW, dayString, addDays, emptyState, cleanState, allWords, wordsStarted, wordsKnown, dueWords, streak, newLevelToday, session, answerWord, checkBuild, finish, dots, jpOf, romajiOf, sayTexts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Path = api;
})(this);

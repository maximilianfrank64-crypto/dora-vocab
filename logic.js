// Pure learning logic (browser and node). Leitner boxes, new cards only on request.
(function (root) {
  const DAYS = [0, 1, 3, 7, 14, 30];
  const NEW_STEP = 5;         // new cards per tap on the button
  const NEW_EVERY_DAYS = 2;   // small and big numbers are not introduced within the same 2 days

  function dayString(date) {
    const p = n => String(n).padStart(2, '0');
    return date.getFullYear() + '-' + p(date.getMonth() + 1) + '-' + p(date.getDate());
  }
  function addDays(day, n) {
    const [y, m, d] = day.split('-').map(Number);
    return dayString(new Date(y, m - 1, d + n));
  }

  function emptyState() { return { upto: 0, cards: {}, own: [], newDay: '', newGroups: [], wanted: 0 }; }

  // Accepts anything (old storage, imported file) and returns a clean state.
  function cleanState(raw) {
    const s = emptyState();
    if (!raw || typeof raw !== 'object') return s;
    s.upto = Math.max(0, Math.floor(Number(raw.upto)) || 0);
    if (raw.cards && typeof raw.cards === 'object') {
      for (const [id, c] of Object.entries(raw.cards)) {
        if (c && Number.isInteger(c.box) && c.box >= 0 && c.box < DAYS.length && /^\d{4}-\d{2}-\d{2}$/.test(c.due)) s.cards[id] = { box: c.box, due: c.due };
      }
    }
    if (Array.isArray(raw.own)) {
      for (const w of raw.own) {
        if (w && typeof w.id === 'string' && w.jp && w.en) {
          s.own.push({ id: w.id, jp: String(w.jp), romaji: String(w.romaji || ''), en: String(w.en), merk: String(w.merk || '') });
        }
      }
    }
    s.newDay = String(raw.newDay || '');
    s.wanted = Math.max(0, Math.floor(Number(raw.wanted)) || 0);
    if (Array.isArray(raw.newGroups)) s.newGroups = raw.newGroups.filter(g => typeof g === 'string');
    return s;
  }

  // ?upto=N never lowers what is already unlocked.
  function unlock(state, value) {
    const n = Math.floor(Number(value));
    if (n > state.upto) state.upto = n;
    return state;
  }

  // Colours for a word card without its own colour data: the whole word in one colour,
  // and for 'okiru → okinai' the second form in a second colour. Notes in brackets stay plain.
  function autoTeile(w) {
    const core = t => (t || '').split(' (')[0].split('. ')[0].trim();
    const r = String(w.romaji || '').split('→'), e = String(w.en || '').split('→');
    const t = [[w.jp, r[0].trim(), core(e[0])]];
    if (r[1]) t.push(['', r[1].trim(), core(e[1])]);
    return t;
  }
  const teileOf = w => (w.teile && w.teile.length ? w.teile : autoTeile(w));

  function vocabCards(data, state) {
    const cards = [], seen = new Set();
    for (const v of data.videos) {
      if (v.nr > state.upto) continue;
      for (const w of v.woerter) {
        const id = 'v:' + w.jp + '|' + w.romaji;
        if (seen.has(id)) continue;
        seen.add(id);
        cards.push({ id, jp: w.jp, romaji: w.romaji, en: w.en, merk: w.merk, teile: teileOf(w) });
      }
    }
    return cards.concat(state.own.map(w => Object.assign({}, w, { teile: autoTeile(w) })));
  }
  function kanaCards(data) {
    return data.hiragana.map(k => ({ id: 'h:' + k.jp, jp: k.jp, romaji: k.romaji, en: '', merk: k.merk, teile: [[k.jp, k.romaji, '']] }));
  }

  // Snow, groomer and workplace words: always unlocked, separate from the videos.
  function workCards(data) {
    return (data.arbeit || []).map(w => ({ id: 'a:' + w.jp + '|' + w.romaji, jp: w.jp, romaji: w.romaji, en: w.en, merk: w.merk, teile: teileOf(w) }));
  }

  // Doraemon episodes (Dora sends one every practice day): in episode order, always unlocked.
  function animeCards(data) {
    const cards = [];
    for (const f of data.anime || []) for (const w of f.woerter) cards.push({ id: 'd:' + w.jp + '|' + w.romaji, jp: w.jp, romaji: w.romaji, en: w.en + ' (Doraemon ' + f.nr + ')', merk: w.merk, teile: teileOf(w) });
    return cards;
  }

  // Phrases of the weekly speaking topics (casual everyday Japanese): whole sentences, topic by topic.
  function phraseCards(data) {
    const cards = [];
    for (const t of data.phrasen || []) {
      for (const x of t.saetze) cards.push({ id: 'p:' + x.jp, jp: x.jp, romaji: x.romaji, en: x.en, merk: 'Topic ' + t.nr + ': ' + t.thema, teile: x.teile || [], zufall: x.zufall, gruppe: x.gruppe, ab: x.ab });
      for (const x of t.fragen) cards.push({ id: 'q:' + x.q_jp, jp: x.q_jp, romaji: x.q_romaji, en: x.q_en, merk: 'Answer: ' + x.a_jp + ' (' + x.a_romaji + ') = ' + x.a_en, teile: x.teile || [], gruppe: x.gruppe, ab: x.ab });
    }
    return cards;
  }

  // newDay = first day of the current block. A new block starts NEW_EVERY_DAYS days later.
  function inBlock(state, today) {
    return !!state.newDay && state.newDay <= today && today < addDays(state.newDay, NEW_EVERY_DAYS);
  }
  // Numbers 1-9999 in kanji, romaji and kana (kana = what the voice reads), with the sound changes.
  const D_JP = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const D_RO = ['', 'ichi', 'ni', 'san', 'yon', 'go', 'roku', 'nana', 'hachi', 'kyuu'];
  const D_KA = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう'];
  const HUNDRED = { 1: ['hyaku', 'ひゃく'], 3: ['sanbyaku', 'さんびゃく'], 6: ['roppyaku', 'ろっぴゃく'], 8: ['happyaku', 'はっぴゃく'] };
  const THOUSAND = { 1: ['sen', 'せん'], 3: ['sanzen', 'さんぜん'], 8: ['hassen', 'はっせん'] };
  function number(n) {
    const th = Math.floor(n / 1000), h = Math.floor(n / 100) % 10, t = Math.floor(n / 10) % 10, o = n % 10;
    let jp = '', ro = '', ka = '';
    if (th) { jp += (th > 1 ? D_JP[th] : '') + '千'; const x = THOUSAND[th] || [D_RO[th] + 'sen', D_KA[th] + 'せん']; ro += x[0]; ka += x[1]; }
    if (h) { jp += (h > 1 ? D_JP[h] : '') + '百'; const x = HUNDRED[h] || [D_RO[h] + 'hyaku', D_KA[h] + 'ひゃく']; ro += x[0]; ka += x[1]; }
    if (t) { jp += (t > 1 ? D_JP[t] : '') + '十'; ro += (t > 1 ? D_RO[t] : '') + 'juu'; ka += (t > 1 ? D_KA[t] : '') + 'じゅう'; }
    if (o) { jp += D_JP[o]; ro += D_RO[o]; ka += D_KA[o]; }
    return { jp, romaji: ro, kana: ka, en: String(n) };
  }
  // All numbers a number card can show (for the sound files).
  function zufallNumbers(z) {
    const out = [];
    for (let n = z.von; n <= z.bis; n += z.schritt) out.push(number(n));
    return out;
  }
  // A number card with fresh random numbers each time (different numbers, random order).
  function randomize(card, rnd) {
    const z = card.zufall;
    if (!z) return card;
    const pool = zufallNumbers(z), pick = [];
    rnd = rnd || Math.random;
    while (pick.length < Math.min(z.anzahl, pool.length)) pick.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
    return Object.assign({}, card, {
      jp: pick.map(x => x.jp).join('、'),
      romaji: pick.map(x => x.romaji).join(', '),
      en: pick.map(x => x.en).join(', ') + (z.hinweis || ''),
      teile: pick.map(x => [x.jp, x.romaji, x.en]),
      sprich: pick.map(x => x.jp),
    });
  }

  // Every category in one deck, mixed in turns (phrase, word, snow & work, Doraemon, kana, ...).
  // A word that is in two categories comes only once. Card ids stay the same, so progress is kept.
  function allCards(data, state) {
    const lists = [phraseCards(data), vocabCards(data, state), workCards(data), animeCards(data), kanaCards(data)];
    const out = [], seen = new Set();
    const longest = Math.max(...lists.map(l => l.length));
    for (let i = 0; i < longest; i++) {
      for (const l of lists) {
        const c = l[i];
        if (!c) continue;
        const key = c.jp + '|' + c.romaji;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(c);
      }
    }
    return out;
  }

  // New cards come only on request: wanted = how many the learner asked for and has not seen yet.
  // Own words were added by hand, so they always come.
  const isOwn = id => id.startsWith('o:');
  // How many cards of this deck are still unseen and may come now.
  function newAvailable(cards, state, today) {
    return queue(cards, Object.assign({}, state, { wanted: Infinity }), today).filter(c => !state.cards[c.id] && !isOwn(c.id)).length;
  }
  function wantMore(cards, state, today) {
    state.wanted = Math.min(state.wanted + NEW_STEP, newAvailable(cards, state, today));
    return state;
  }

  // Due reviews first, then the new cards that were asked for.
  // Cards with a start date (ab) stay hidden until that day. Their progress is kept.
  function visible(cards, today) { return cards.filter(c => !c.ab || c.ab <= today); }

  function queue(cards, state, today) {
    cards = visible(cards, today);
    const due = cards.filter(c => state.cards[c.id] && state.cards[c.id].due <= today);
    // Cards of different groups (small numbers 1-99, big numbers 100+) never come new in the same block.
    const groups = new Set(inBlock(state, today) ? state.newGroups : []);
    const fresh = [];
    let left = state.wanted;
    for (const c of cards) {
      if (state.cards[c.id]) continue;
      if (isOwn(c.id)) { fresh.push(c); continue; }
      if (left <= 0) continue;
      if (c.gruppe && [...groups].some(g => g !== c.gruppe)) continue;
      if (c.gruppe) groups.add(c.gruppe);
      left -= 1;
      fresh.push(c);
    }
    return due.concat(fresh);
  }

  function answer(state, id, good, today, gruppe) {
    const old = state.cards[id];
    if (!old) {
      if (!inBlock(state, today)) { state.newDay = today; state.newGroups = []; }
      if (!isOwn(id)) state.wanted = Math.max(0, state.wanted - 1);
      if (gruppe && !state.newGroups.includes(gruppe)) state.newGroups.push(gruppe);
    }
    const box = good ? Math.min(DAYS.length - 1, (old ? old.box : 0) + 1) : 0;
    state.cards[id] = { box, due: addDays(today, DAYS[box]) };
    return state;
  }

  // Speaking speed in percent (slider): 50 to 120, anything odd = 100.
  function cleanSpeed(v) {
    const n = Math.round(Number(v));
    return n >= 50 && n <= 120 ? n : 100;
  }
  // Same pitch, other speed. defaultPlaybackRate survives loading the next file.
  function setSpeed(audio, percent) {
    audio.preservesPitch = audio.webkitPreservesPitch = true;
    audio.defaultPlaybackRate = audio.playbackRate = cleanSpeed(percent) / 100;
  }

  // Colour pieces for a phrase card: the same word gets the same colour in Japanese, romaji
  // and English. teile = [[jp, romaji, en], ...], en may name several places with "|".
  // Returns { jp, romaji, en } as lists of { text, color } (color -1 = plain) and the parts not found.
  function colorize(card) {
    const fields = ['jp', 'romaji', 'en'], marks = {}, missing = [];
    for (const f of fields) marks[f] = new Array(card[f].length).fill(-1);
    const find = (f, part) => {
      const text = card[f], low = text.toLowerCase(), p = part.toLowerCase(), word = f !== 'jp';
      for (let i = low.indexOf(p); i >= 0; i = low.indexOf(p, i + 1)) {
        if (word && (/[a-z0-9]/i.test(text[i - 1] || '') || /[a-z0-9]/i.test(text[i + p.length] || ''))) continue;
        if (marks[f].slice(i, i + p.length).every(m => m === -1)) return i;
      }
      return -1;
    };
    (card.teile || []).forEach((t, n) => {
      fields.forEach((f, k) => {
        for (const part of (f === 'en' ? String(t[k] || '').split('|') : [String(t[k] || '')])) {
          if (!part) continue;
          const i = find(f, part);
          if (i < 0) { missing.push(f + ': ' + part); continue; }
          marks[f].fill(n, i, i + part.length);
        }
      });
    });
    const out = { missing };
    for (const f of fields) {
      out[f] = [];
      for (let i = 0; i < card[f].length; i++) {
        const last = out[f][out[f].length - 1];
        if (last && last.color === marks[f][i]) last.text += card[f][i];
        else out[f].push({ text: card[f][i], color: marks[f][i] });
      }
    }
    return out;
  }

  // Text that is read aloud for a card (also the key into audio.json).
  function sayText(card) {
    return card.jp.replace(/[~～〜]/g, '').split('→')[0].trim();
  }

  const api = { cleanSpeed, setSpeed, colorize, sayText, DAYS, NEW_STEP, dayString, addDays, emptyState, cleanState, unlock, vocabCards, kanaCards, workCards, animeCards, phraseCards, allCards, number, zufallNumbers, randomize, newAvailable, wantMore, visible, queue, answer };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Logic = api;
})(this);

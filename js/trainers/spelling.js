/* Intellect School · Тренажёры — Spelling Bee.
 *
 * Слова олимпиады 2026–27 (js/words.js → window.IS_WORDS).
 *   #/spelling           страница тренажёра: режим, уровень, раунды, настройки
 *   #/spelling/play      тренировка: перевод → напиши слово
 *   #/spelling/olympiad  олимпиада с жюри (офлайн, слово видит только жюри)
 *   #/spelling/words     список слов: поиск, фильтры, отметка «выучено»
 *
 * Озвучки нет — намеренно.
 */
(() => {
  'use strict';
  const IS = window.IS;
  const { esc, fmt, plural, shuffle } = IS.util;

  const ID = 'spelling';
  const LEVELS = window.IS_WORDS || [];
  // Иконки уровней — lucide (IS.icon). Цвет один: цвет планеты тренажёра.
  const META = {
    kids: { icon: 'sprout' },
    junior: { icon: 'pencil-line' },
    senior: { icon: 'graduation-cap' },
    champion: { icon: 'crown' },
  };
  const MODES = [
    { id: 'train', icon: 'keyboard', title: 'Тренировка', desc: 'Видишь перевод — пишешь слово по-английски. Ошибочные буквы подсветятся, а подсказка откроет следующую букву.' },
    { id: 'olympiad', icon: 'gavel', title: 'Олимпиада', desc: 'Как на настоящей олимпиаде: слово видит только жюри, ученик называет его по буквам вслух, жюри отмечает ответ.' },
    { id: 'words', icon: 'book-a', title: 'Список слов', desc: 'Все слова уровня с переводом и поиском. Отмечай выученные и готовься к раунду.' },
  ];
  const COUNTS = [10, 20, 30, 0];
  const WORD_FORMS = ['слово', 'слова', 'слов'];
  const LETTER_FORMS = ['буква', 'буквы', 'букв'];

  /** Приводит слово к виду для сравнения: регистр, лишние пробелы, диакритика (café = cafe). */
  const norm = (s) =>
    String(s ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[’`]/g, "'")
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
  const isLetter = (c) => /\p{L}/u.test(c);

  // =====================================================================
  // Слова
  // =====================================================================
  const level = (id) => LEVELS.find((l) => l.id === id) || LEVELS[0];
  const meta = (id) => META[id] || { icon: 'pencil-line' };
  const roundShort = (title) =>
    String(title).replace(/^Round\s*/i, 'R').replace(/Semi Final/i, 'Semi').replace(/Additional Words/i, 'Extra');

  const cache = {};
  /** Все слова уровня без повторов: [{ word, tr, round, key, level }] */
  function levelWords(levelId) {
    if (cache[levelId]) return cache[levelId];
    const lvl = level(levelId);
    const seen = new Set();
    const out = [];
    for (const r of lvl?.rounds || []) {
      for (const [word, tr] of r.words) {
        const key = norm(word);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ word, tr: tr || '', round: r.id, key, level: lvl.id });
      }
    }
    return (cache[levelId] = out);
  }
  const wordsOf = (levelId, roundIds) => {
    const all = levelWords(levelId);
    return roundIds?.length ? all.filter((w) => roundIds.includes(w.round)) : all;
  };
  const TOTAL = LEVELS.reduce((a, l) => a + levelWords(l.id).length, 0);

  // =====================================================================
  // Личное состояние
  // =====================================================================
  const DEFAULTS = { level: LEVELS[0]?.id || 'kids', rounds: {}, count: 20, shuffle: true, mode: 'train', learned: {} };
  const normalizeState = (raw) => {
    const s = { ...DEFAULTS, ...(raw || {}) };
    if (!LEVELS.some((l) => l.id === s.level)) s.level = DEFAULTS.level;
    if (!MODES.some((m) => m.id === s.mode)) s.mode = 'train';
    if (!COUNTS.includes(s.count)) s.count = 20;
    s.rounds = s.rounds && typeof s.rounds === 'object' ? s.rounds : {};
    s.learned = s.learned && typeof s.learned === 'object' ? s.learned : {};
    return s;
  };
  const load = () => normalizeState(IS.store.get(ID, {}));
  const save = (s) => IS.store.set(ID, s);
  const update = (fn) => {
    const s = load();
    fn(s);
    save(s);
    return s;
  };

  function learnedIn(s, levelId) {
    const set = s.learned[levelId] || {};
    return levelWords(levelId).reduce((n, w) => n + (set[w.key] ? 1 : 0), 0);
  }
  const learnedTotal = (s) => LEVELS.reduce((n, l) => n + learnedIn(s, l.id), 0);
  const isLearned = (s, w) => !!s.learned[w.level]?.[w.key];
  function setLearned(w, on) {
    update((s) => {
      const set = (s.learned[w.level] = s.learned[w.level] || {});
      if (on) set[w.key] = 1;
      else delete set[w.key];
    });
  }
  /** Выбранные раунды уровня; пусто или мусор — значит все. */
  function pickedRounds(s, levelId) {
    const lvl = level(levelId);
    const ids = (s.rounds[levelId] || []).filter((id) => lvl.rounds.some((r) => r.id === id));
    return ids.length ? ids : lvl.rounds.map((r) => r.id);
  }

  // =====================================================================
  // Сессия (тренировка или олимпиада)
  // =====================================================================
  let session = null;

  function makeSession(kind, words, label) {
    const s = load();
    const lvl = level(s.level);
    let pool = words || wordsOf(s.level, pickedRounds(s, s.level));
    if (!words) {
      if (s.shuffle) pool = shuffle(pool);
      if (s.count) pool = pool.slice(0, s.count);
    }
    return {
      kind,
      levelId: words?.[0]?.level || lvl.id,
      label: label || lvl.title,
      words: pool,
      i: 0,
      results: [],
    };
  }
  const levelTitle = (id) => level(id)?.title || '';
  const note = (ss, done) => {
    const n = ss.words.length;
    const base = `${ss.kind === 'olympiad' ? 'Олимпиада · ' : ''}${ss.label} · ${fmt(n)} ${plural(n, WORD_FORMS)}`;
    if (!done) return base;
    const ok = ss.results.filter((r) => r.ok).length;
    return `${base} · ${IS.util.pct(ok, ss.results.length)}% верно`;
  };

  // =====================================================================
  // Регистрация
  // =====================================================================
  IS.registerTrainer({
    id: ID,
    title: 'Spelling Bee',
    subject: 'english',
    glyph: 'Aa',
    cls: 'amber',
    color: '#e0a458',
    tagline: 'Слова олимпиады 2026–27',
    summary(userId) {
      const s = normalizeState(IS.store.getFor(userId, ID, {}));
      const n = learnedTotal(s);
      return {
        pct: TOTAL ? n / TOTAL : 0,
        line: n ? `${fmt(n)} из ${fmt(TOTAL)} ${plural(TOTAL, WORD_FORMS)}` : 'Слова олимпиады',
      };
    },
    tags: [
      { tag: '', label: 'Любой уровень' },
      { tag: 'kids', label: 'Kids' },
      { tag: 'junior', label: 'Junior' },
      { tag: 'senior', label: 'Senior' },
      { tag: 'champion', label: 'Champion' },
    ],
  });

  // =====================================================================
  // Страница тренажёра
  // =====================================================================
  function playLabel(s) {
    const n = wordsOf(s.level, pickedRounds(s, s.level)).length;
    const size = s.count ? Math.min(s.count, n) : n;
    const what = `${levelTitle(s.level)} · ${fmt(size)} ${plural(size, WORD_FORMS)}`;
    if (s.mode === 'olympiad') return `<span class="sb-play-main">${IS.icon('gavel')}Начать олимпиаду</span><small>${what}</small>`;
    if (s.mode === 'words') return `<span class="sb-play-main">${IS.icon('book-a')}Открыть список</span><small>${levelTitle(s.level)} · ${fmt(n)}</small>`;
    return `<span class="sb-play-main">${IS.icon('play')}Играть</span><small>${what}</small>`;
  }

  function levelCard(s, l) {
    const m = meta(l.id);
    const total = levelWords(l.id).length;
    const got = learnedIn(s, l.id);
    const p = total ? Math.round((got / total) * 100) : 0;
    return `<button class="sb-level ${s.level === l.id ? 'on' : ''}" data-level="${l.id}" aria-pressed="${s.level === l.id}">
      <span class="sb-level-icon">${IS.icon(m.icon, 20)}</span>
      <span class="sb-level-text"><b>${esc(l.title)}</b><small>${esc(l.subtitle || '')}</small></span>
      <span class="sb-level-meta"><span>выучено <b>${fmt(got)}</b> из ${fmt(total)}</span><span class="bar"><i data-width="${Math.max(p, got ? 2 : 0)}%"></i></span></span>
      <span class="sb-level-check" aria-hidden="true">${IS.icon('check', 14)}</span>
    </button>`;
  }

  function roundChips(s) {
    const lvl = level(s.level);
    const picked = pickedRounds(s, s.level);
    const counts = {};
    for (const w of levelWords(lvl.id)) counts[w.round] = (counts[w.round] || 0) + 1;
    return lvl.rounds
      .map((r) => {
        const on = picked.includes(r.id);
        return `<button class="chip sb-round ${on ? 'on' : ''}" data-round="${r.id}" aria-pressed="${on}"><span class="sb-tick" aria-hidden="true">${IS.icon('check', 12)}</span>${esc(r.title)}<small>${fmt(counts[r.id] || 0)}</small></button>`;
      })
      .join('');
  }

  function home(app) {
    const s = load();
    const t = IS.trainer(ID);
    const today = IS.progress.sum(ID, Date.now());
    const all = IS.progress.sum(ID, 0);
    const acc = all.t ? Math.round((all.c / all.t) * 100) : null;
    const learned = learnedTotal(s);
    const mode = MODES.find((m) => m.id === s.mode);

    app.innerHTML = `<div class="wrap sb">
      <a class="back" href="#/">${IS.icon('arrow-left', 16)}Все тренажёры</a>
      <header class="trainer-head sb-head">
        ${IS.ui.planet(t, { size: 'md' })}
        <div>
          <h1>Spelling Bee</h1>
          <p class="lead">Слова олимпиады 2026–27 — ${fmt(TOTAL)} ${plural(TOTAL, WORD_FORMS)} на четырёх уровнях. Пиши слово по переводу или проговаривай его по буквам перед жюри.</p>
        </div>
      </header>

      <section class="panel glow sb-launch">
        <div class="tabs sb-modes" role="tablist" aria-label="Режим">
          ${MODES.map((m) => `<button role="tab" data-mode="${m.id}" class="${m.id === s.mode ? 'on' : ''}" aria-selected="${m.id === s.mode}"><span class="sb-mode-icon">${IS.icon(m.icon, 16)}</span>${m.title}</button>`).join('')}
        </div>
        <div class="sb-launch-row">
          <p class="sb-mode-desc" id="sb-desc">${mode.desc}</p>
          <button class="btn big sb-play" id="sb-play">${playLabel(s)}</button>
        </div>
      </section>

      <section class="sb-section">
        <div class="sb-sec-title"><h2>Уровень</h2></div>
        <div class="sb-levels stagger" id="sb-levels">${LEVELS.map((l) => levelCard(s, l)).join('')}</div>
      </section>

      <section class="sb-section">
        <div class="sb-sec-title"><h2>Раунды</h2><span class="muted small" id="sb-picked"></span></div>
        <div class="chips sb-rounds" id="sb-rounds">${roundChips(s)}</div>
        <details class="settings">
          <summary>Настройки раунда</summary>
          <div class="setting"><span>Слов в раунде</span>
            <div class="chips" id="sb-count">${COUNTS.map((c) => `<button class="chip ${s.count === c ? 'on' : ''}" data-count="${c}">${c || 'Все'}</button>`).join('')}</div>
          </div>
          <div class="setting"><label class="switch"><input type="checkbox" id="sb-shuffle" ${s.shuffle ? 'checked' : ''}><i></i>Перемешать слова</label></div>
        </details>
      </section>

      <section class="sb-stats stagger">
        <div class="panel sb-stat"><span>Выучено слов</span><b data-count-to="${learned}">0</b><small>из ${fmt(TOTAL)}</small></div>
        <div class="panel sb-stat"><span>Ответов сегодня</span><b data-count-to="${today.t}">0</b><small>${today.t ? `верно ${fmt(today.c)}` : 'начни раунд'}</small></div>
        <div class="panel sb-stat"><span>Точность</span><b>${acc === null ? '—' : `<span data-count-to="${acc}">0</span>%`}</b><small>${all.t ? `за всё время · ${fmt(all.t)}` : 'пока нет ответов'}</small></div>
      </section>
    </div>`;

    const $ = (sel) => app.querySelector(sel);
    const refresh = () => {
      const st = load();
      $('#sb-play').innerHTML = playLabel(st);
      const n = wordsOf(st.level, pickedRounds(st, st.level)).length;
      $('#sb-picked').textContent = `выбрано ${fmt(n)} ${plural(n, WORD_FORMS)}`;
    };
    refresh();
    app.querySelectorAll('[data-count-to]').forEach((el) => IS.fx.countUp(el, Number(el.dataset.countTo)));

    $('.sb-modes').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mode]');
      if (!b) return;
      const st = update((x) => (x.mode = b.dataset.mode));
      app.querySelectorAll('[data-mode]').forEach((x) => {
        x.classList.toggle('on', x === b);
        x.setAttribute('aria-selected', x === b);
      });
      const desc = $('#sb-desc');
      desc.textContent = MODES.find((m) => m.id === st.mode).desc;
      desc.classList.remove('sb-swap');
      void desc.offsetWidth;
      desc.classList.add('sb-swap');
      refresh();
    });

    $('#sb-levels').addEventListener('click', (e) => {
      const b = e.target.closest('[data-level]');
      if (!b) return;
      const st = update((x) => (x.level = b.dataset.level));
      app.querySelectorAll('[data-level]').forEach((x) => {
        x.classList.toggle('on', x === b);
        x.setAttribute('aria-pressed', x === b);
      });
      IS.fx.burstAt(b.querySelector('.sb-level-icon'), { count: 14, speed: 0.7, ring: 30 });
      const box = $('#sb-rounds');
      box.innerHTML = roundChips(st);
      box.classList.remove('sb-swap');
      void box.offsetWidth;
      box.classList.add('sb-swap');
      refresh();
    });

    $('#sb-rounds').addEventListener('click', (e) => {
      const b = e.target.closest('[data-round]');
      if (!b) return;
      const st = load();
      const lvl = level(st.level);
      let picked = pickedRounds(st, st.level);
      const id = b.dataset.round;
      if (picked.includes(id)) {
        if (picked.length === 1) {
          IS.fx.shake(b);
          IS.ui.toast('Нужен хотя бы один раунд');
          return;
        }
        picked = picked.filter((x) => x !== id);
      } else picked = lvl.rounds.map((r) => r.id).filter((x) => x === id || picked.includes(x));
      update((x) => (x.rounds[st.level] = picked));
      const on = picked.includes(id);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
      refresh();
    });

    $('#sb-count').addEventListener('click', (e) => {
      const b = e.target.closest('[data-count]');
      if (!b) return;
      update((x) => (x.count = Number(b.dataset.count)));
      app.querySelectorAll('[data-count]').forEach((x) => x.classList.toggle('on', x === b));
      refresh();
    });
    $('#sb-shuffle').addEventListener('change', (e) => {
      update((x) => (x.shuffle = e.target.checked));
    });

    $('#sb-play').addEventListener('click', () => {
      const st = load();
      if (st.mode === 'words') return IS.go('spelling/words');
      session = makeSession(st.mode === 'olympiad' ? 'olympiad' : 'train');
      IS.go(st.mode === 'olympiad' ? 'spelling/olympiad' : 'spelling/play');
    });
  }

  // =====================================================================
  // Маска слова: клетки букв, пробелы и дефисы видны
  // =====================================================================
  function maskHtml(word) {
    return [...word]
      .map((c, i) => {
        if (c === ' ') return '<span class="sb-gap"></span>';
        if (!isLetter(c)) return `<span class="sb-cell sb-fixed">${esc(c)}</span>`;
        return `<span class="sb-cell" data-i="${i}"><b></b></span>`;
      })
      .join('');
  }
  const NEXT = `Дальше${IS.icon('arrow-right', 16)}`;
  const sizeClass = (word) => (word.length > 16 ? 'sb-xlong' : word.length > 11 ? 'sb-long' : '');
  const letterCount = (word) => [...word].filter(isLetter).length;

  // =====================================================================
  // Тренировка
  // =====================================================================
  function play(app) {
    if (!session || session.kind !== 'train' || session.i >= session.words.length) session = makeSession('train');
    const ss = session;
    if (!ss.words.length) {
      IS.ui.toast('В выбранных раундах нет слов', 'bad');
      return IS.go('spelling');
    }
    IS.progress.remember(ID, note(ss));

    app.innerHTML = `<div class="game sb-game">
      <div class="gtop">
        <a class="quit" href="#/spelling" aria-label="Выйти">${IS.icon('x')}</a>
        <div class="bar-progress"><i id="sb-bar" style="width:0%"></i></div>
        <span id="sb-num"></span>
      </div>
      <div class="sb-card" id="sb-card">
        <span class="badge sb-tag" id="sb-tag"></span>
        <div class="prompt sb-tr" id="sb-tr"></div>
        <div class="sub" id="sb-sub"></div>
        <div class="sb-mask" id="sb-mask" aria-hidden="true"></div>
      </div>
      <input class="answer sb-answer" id="sb-input" type="text" lang="en" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" aria-label="Слово по-английски" placeholder="type the word">
      <div class="feedback" id="sb-fb" aria-live="polite"></div>
      <div class="actions">
        <button class="btn ghost" id="sb-hint">${IS.icon('lightbulb')}Подсказка</button>
        <button class="btn" id="sb-check">Проверить</button>
      </div>
      <p class="sb-keys"><span class="kbd">Enter</span> проверить · дальше</p>
    </div>`;

    const $ = (sel) => app.querySelector(sel);
    const input = $('#sb-input'), mask = $('#sb-mask'), fb = $('#sb-fb'), card = $('#sb-card');
    const checkBtn = $('#sb-check'), hintBtn = $('#sb-hint');
    let state = 'answer'; // answer | done | wrong | busy (переход к следующему слову)
    let hints = 0;
    let tick = 0;

    const cur = () => ss.words[ss.i];
    const progress = (answered) => {
      $('#sb-bar').style.width = `${(answered / ss.words.length) * 100}%`;
      $('#sb-num').textContent = `${Math.min(ss.i + 1, ss.words.length)} / ${ss.words.length}`;
    };

    function fill(w) {
      $('#sb-tag').textContent = `${levelTitle(w.level)} · ${level(w.level).rounds.find((r) => r.id === w.round)?.title || ''}`;
      const tr = $('#sb-tr');
      tr.textContent = w.tr || '—';
      tr.classList.toggle('sb-tr-long', (w.tr || '').length > 22);
      const n = letterCount(w.word);
      $('#sb-sub').textContent = `${n} ${plural(n, LETTER_FORMS)}${w.word.includes(' ') ? ' · из нескольких слов' : ''}`;
      mask.className = `sb-mask ${sizeClass(w.word)}`;
      mask.innerHTML = maskHtml(w.word);
      input.value = '';
      input.readOnly = false;
      input.classList.remove('good', 'bad');
      fb.innerHTML = '';
      checkBtn.innerHTML = 'Проверить';
      hintBtn.hidden = false;
      hintBtn.disabled = false;
      state = 'answer';
      hints = 0;
      progress(ss.results.length);
    }

    function showWord(animate) {
      const w = cur();
      if (!animate) {
        fill(w);
        input.focus();
        return;
      }
      const my = ++tick;
      card.classList.remove('sb-enter');
      card.classList.add('sb-leave');
      IS.ui.later(() => {
        if (my !== tick) return;
        fill(w);
        card.classList.remove('sb-leave');
        void card.offsetWidth;
        card.classList.add('sb-enter');
        input.focus();
      }, 180);
    }

    function next() {
      if (state !== 'done' && state !== 'wrong') return;
      state = 'busy';
      tick++;
      ss.i++;
      if (ss.i >= ss.words.length) return trainResult(app, ss);
      showWord(true);
    }

    /** Показать буквы в маске: kind 'ok' — всё верно, 'diff' — сравнение с ответом. */
    function reveal(w, answer, kind) {
      const nw = norm(w.word), na = norm(answer);
      mask.querySelectorAll('.sb-cell[data-i]').forEach((cell, k) => {
        const i = Number(cell.dataset.i);
        cell.querySelector('b').textContent = w.word[i];
        cell.style.setProperty('--k', k);
        const ok = kind === 'ok' || na[i] === nw[i];
        cell.classList.remove('hint');
        cell.classList.add('shown', ok ? 'ok' : 'bad');
      });
    }

    function check() {
      if (state === 'wrong' || state === 'done') return next();
      if (state !== 'answer') return;
      const w = cur();
      const val = input.value;
      if (!norm(val)) {
        IS.fx.shake(input);
        input.focus();
        return;
      }
      const ok = norm(val) === norm(w.word);
      const hinted = hints > 0;
      ss.results.push({ ...w, ok, answer: val.trim(), hinted });
      IS.progress.record(ID, ok, { tags: [w.level], item: w.word, el: input });
      progress(ss.results.length);
      input.readOnly = true;
      hintBtn.hidden = true;
      if (ok) {
        state = 'done';
        input.classList.add('good');
        reveal(w, val, 'ok');
        if (!hinted && !isLearned(load(), w)) {
          setLearned(w, true);
          ss.newLearned = (ss.newLearned || 0) + 1;
        }
        fb.innerHTML = `<span class="good sb-pop">${IS.star(16, 'sb-ok-star')}Верно</span>${hinted ? '<div class="sb-note">С подсказкой — слово пока не засчитано в выученные</div>' : ''}`;
        checkBtn.innerHTML = NEXT;
        IS.fx.burstAt(mask, { count: 18, speed: 0.9, ring: 60, colors: ['#4cc38a', '#a6e3c4', '#eef0f5', '#f2b85b'] });
        const my = tick;
        IS.ui.later(() => my === tick && state === 'done' && next(), 900);
      } else {
        state = 'wrong';
        input.classList.add('bad');
        IS.fx.shake(input);
        reveal(w, val, 'diff');
        const nw = norm(w.word);
        const typed = [...val.trim()]
          .map((c, i) => `<span class="${norm(c) === nw[i] ? 'ok' : 'bad'}">${c === ' ' ? '&nbsp;' : esc(c)}</span>`)
          .join('');
        fb.innerHTML = `<span class="bad">Почти. Правильно: <b class="sb-right">${esc(w.word)}</b></span><div class="sb-typed">Ты написал: <span class="sb-typed-word">${typed}</span></div>`;
        checkBtn.innerHTML = NEXT;
      }
      input.focus();
    }

    function hint() {
      if (state !== 'answer') return;
      const w = cur();
      const nw = norm(w.word);
      const typed = norm(input.value);
      let p = 0;
      while (p < typed.length && typed[p] === nw[p]) p++;
      const shownMax = Math.max(p, ...[...mask.querySelectorAll('.sb-cell.hint')].map((c) => Number(c.dataset.i) + 1), 0);
      let idx = shownMax;
      while (idx < w.word.length && !isLetter(w.word[idx])) idx++;
      if (idx >= w.word.length) {
        hintBtn.disabled = true;
        input.focus();
        return;
      }
      hints++;
      for (const cell of mask.querySelectorAll('.sb-cell[data-i]')) {
        const i = Number(cell.dataset.i);
        if (i > idx) break;
        if (!cell.classList.contains('hint')) {
          cell.querySelector('b').textContent = w.word[i];
          cell.classList.add('hint');
          if (i === idx) {
            cell.classList.add('flash');
            IS.fx.burstAt(cell, { count: 10, speed: 0.5, ring: 18 });
          }
        }
      }
      input.value = w.word.slice(0, idx + 1);
      const left = [...w.word.slice(idx + 1)].some(isLetter);
      if (!left) hintBtn.disabled = true;
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }

    checkBtn.addEventListener('click', check);
    hintBtn.addEventListener('click', hint);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        check();
      }
    });
    IS.ui.listen(document, 'keydown', (e) => {
      if (e.key !== 'Enter' || e.target === input || e.target.closest?.('button, a, input')) return;
      e.preventDefault();
      check();
    });

    showWord(false);
  }

  function stars(p) {
    const n = p >= 90 ? 3 : p >= 70 ? 2 : p >= 40 ? 1 : 0;
    return `<div class="result-stars">${[0, 1, 2].map((i) => `<span class="${i < n ? '' : 'off'}">${IS.star(40)}</span>`).join('')}</div>`;
  }
  const cheer = (p) =>
    p === 100 ? 'Ни одной ошибки' : p >= 90 ? 'Почти без ошибок' : p >= 70 ? 'Хороший раунд. Ещё немного — и будет без ошибок' : p >= 40 ? 'Неплохо. Повтори ошибки — и станет легче' : 'Повтори слова в списке и попробуй ещё раз';

  function trainResult(app, ss) {
    const total = ss.results.length;
    const ok = ss.results.filter((r) => r.ok).length;
    const p = IS.util.pct(ok, total);
    const mistakes = ss.results.filter((r) => !r.ok);
    IS.progress.remember(ID, note(ss, true));

    app.innerHTML = `<div class="game result sb-result">
      ${stars(p)}
      <div class="big"><span id="sb-score">0</span><span class="sb-of">/${total}</span></div>
      <p class="sb-result-line">${p}% верно · ${esc(ss.label)}${ss.newLearned ? ` · <span class="sb-new">+${ss.newLearned} ${plural(ss.newLearned, ['новое слово', 'новых слова', 'новых слов'])} в копилке</span>` : ''}</p>
      <p class="lead">${cheer(p)}</p>
      ${mistakes.length ? `<h3 class="sb-list-title">Ошибки</h3><ul class="list sb-mistakes stagger">${mistakes.map((r) => `<li><b>${esc(r.word)}</b><span>${esc(r.tr)}</span></li>`).join('')}</ul>` : ''}
      <div class="actions sb-result-actions">
        ${mistakes.length ? `<button class="btn" id="sb-retry">${IS.icon('rotate-ccw')}Повторить ошибки</button>` : ''}
        <button class="btn ${mistakes.length ? 'ghost' : ''}" id="sb-again">Ещё раунд</button>
        <a class="btn ghost" href="#/">В космос</a>
      </div>
    </div>`;
    window.scrollTo(0, 0);
    IS.fx.countUp(app.querySelector('#sb-score'), ok, 700);
    if (p >= 90) IS.ui.later(() => IS.fx.confetti(), 350);
    else if (p >= 70) IS.ui.later(() => IS.fx.burstAt(app.querySelector('.result-stars'), { count: 30, ring: 80 }), 450);

    app.querySelector('#sb-retry')?.addEventListener('click', () => {
      session = makeSession('train', shuffle(mistakes.map(({ ok: _o, answer: _a, hinted: _h, ...w }) => w)), 'Работа над ошибками');
      IS.go('spelling/play');
    });
    app.querySelector('#sb-again').addEventListener('click', () => {
      session = makeSession('train');
      IS.go('spelling/play');
    });
  }

  // =====================================================================
  // Олимпиада (жюри)
  // =====================================================================
  function olympiad(app) {
    if (!session || session.kind !== 'olympiad' || session.i >= session.words.length) session = makeSession('olympiad');
    const ss = session;
    if (!ss.words.length) {
      IS.ui.toast('В выбранных раундах нет слов', 'bad');
      return IS.go('spelling');
    }
    IS.progress.remember(ID, note(ss));

    app.innerHTML = `<div class="game sb-olymp">
      <div class="gtop">
        <a class="quit" href="#/spelling" aria-label="Выйти">${IS.icon('x')}</a>
        <div class="bar-progress"><i id="sb-bar" style="width:0%"></i></div>
        <span id="sb-num"></span>
      </div>
      <span class="badge sb-jury">${IS.icon('gavel', 14)}Экран жюри · ученик называет слово по буквам</span>
      <div class="sb-ocard" id="sb-ocard">
        <div class="prompt sb-oword" id="sb-oword"></div>
        <div class="sb-spell" id="sb-spell" aria-hidden="true"></div>
        <div class="sub sb-otr" id="sb-otr"></div>
      </div>
      <div class="sb-score">
        <span class="badge good">${IS.icon('check', 14)}<b id="sb-ok">0</b></span>
        <span class="badge bad">${IS.icon('x', 14)}<b id="sb-bad">0</b></span>
      </div>
      <div class="actions sb-verdict">
        <button class="btn sb-yes" id="sb-yes">${IS.icon('check')}Верно <span class="kbd">1</span></button>
        <button class="btn danger sb-no" id="sb-no">${IS.icon('x')}Неверно <span class="kbd">2</span></button>
      </div>
      <div class="actions">
        <button class="btn ghost sm" id="sb-tt">Перевод <span class="kbd">T</span></button>
        <button class="btn ghost sm" id="sb-undo">${IS.icon('undo-2')}Отменить <span class="kbd">Z</span></button>
      </div>
      <div class="sb-trail" id="sb-trail" aria-label="Ответы"></div>
    </div>`;

    const $ = (sel) => app.querySelector(sel);
    const card = $('#sb-ocard');
    let showTr = false;
    let tick = 0;

    function fill() {
      const w = ss.words[ss.i];
      const word = $('#sb-oword');
      word.textContent = w.word;
      word.className = `prompt sb-oword ${sizeClass(w.word)}`;
      $('#sb-spell').innerHTML = [...w.word]
        .map((c, k) => (c === ' ' ? '<i class="sb-gap"></i>' : `<span style="--k:${k}">${esc(c.toUpperCase())}</span>`))
        .join('');
      showTr = false;
      paintTr();
      $('#sb-num').textContent = `${ss.i + 1} / ${ss.words.length}`;
      $('#sb-bar').style.width = `${(ss.results.length / ss.words.length) * 100}%`;
      const ok = ss.results.filter((r) => r.ok).length;
      $('#sb-ok').textContent = ok;
      $('#sb-bad').textContent = ss.results.length - ok;
      $('#sb-undo').disabled = ss.results.length === 0;
      $('#sb-trail').innerHTML = ss.results
        .map((r, i) => `<i class="${r.ok ? 'ok' : 'bad'} ${i === ss.results.length - 1 ? 'last' : ''}" title="${esc(r.word)}"></i>`)
        .join('');
    }
    function paintTr() {
      const w = ss.words[ss.i];
      const el = $('#sb-otr');
      el.classList.toggle('on', showTr);
      el.innerHTML = showTr ? esc(w.tr || 'перевода нет') : 'перевод скрыт<span class="sb-khint"> · нажми <span class="kbd">T</span></span>';
    }
    function swap() {
      const my = ++tick;
      card.classList.remove('sb-enter');
      card.classList.add('sb-leave');
      IS.ui.later(() => {
        if (my !== tick) return;
        fill();
        card.classList.remove('sb-leave');
        void card.offsetWidth;
        card.classList.add('sb-enter');
      }, 160);
    }

    function verdict(ok) {
      if (ss.finished || ss.i >= ss.words.length) return;
      const w = ss.words[ss.i];
      const wasLearned = isLearned(load(), w);
      ss.results.push({ ...w, ok, wasLearned });
      IS.progress.record(ID, ok, { tags: [w.level], item: w.word, el: $('#sb-oword') });
      if (ok && !wasLearned) setLearned(w, true);
      const btn = ok ? $('#sb-yes') : $('#sb-no');
      if (ok) IS.fx.burstAt(btn, { count: 16, colors: ['#4cc38a', '#a6e3c4', '#eef0f5'] });
      else IS.fx.shake(card);
      ss.i++;
      if (ss.i >= ss.words.length) {
        tick++;
        ss.finished = true;
        return IS.ui.later(() => olympiadResult(app, ss), ok ? 450 : 350);
      }
      swap();
    }
    function undo() {
      if (!ss.results.length || ss.finished) return;
      const r = ss.results.pop();
      ss.i--;
      if (r.ok && !r.wasLearned) setLearned(r, false);
      IS.ui.toast(`Отменено: ${r.word}`);
      swap();
    }
    function toggleTr() {
      showTr = !showTr;
      paintTr();
    }

    $('#sb-yes').addEventListener('click', () => verdict(true));
    $('#sb-no').addEventListener('click', () => verdict(false));
    $('#sb-tt').addEventListener('click', toggleTr);
    $('#sb-undo').addEventListener('click', undo);
    const keys = { 1: () => verdict(true), 2: () => verdict(false), t: toggleTr, е: toggleTr, z: undo, я: undo };
    IS.ui.listen(document, 'keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea, select')) return;
      const fn = keys[e.key.toLowerCase()];
      if (fn) {
        e.preventDefault();
        fn();
      }
    });

    fill();
  }

  function olympiadResult(app, ss) {
    const total = ss.results.length;
    const ok = ss.results.filter((r) => r.ok).length;
    const p = IS.util.pct(ok, total);
    IS.progress.remember(ID, note(ss, true));
    app.innerHTML = `<div class="game result sb-result">
      ${stars(p)}
      <div class="big"><span id="sb-score">0</span><span class="sb-of">/${total}</span></div>
      <p class="sb-result-line">Олимпиада · ${esc(ss.label)} · ${p}% верно</p>
      <p class="lead">${cheer(p)}</p>
      <ul class="list sb-olist stagger">${ss.results
        .map((r, i) => `<li class="${r.ok ? 'ok' : 'bad'}"><span class="sb-onum">${i + 1}</span><b>${esc(r.word)}</b><span>${esc(r.tr)}</span><em>${IS.icon(r.ok ? 'check' : 'x', 16)}</em></li>`)
        .join('')}</ul>
      <div class="actions sb-result-actions">
        <button class="btn" id="sb-again">Новая олимпиада</button>
        <a class="btn ghost" href="#/spelling">К настройкам</a>
        <a class="btn ghost" href="#/">В космос</a>
      </div>
    </div>`;
    window.scrollTo(0, 0);
    IS.fx.countUp(app.querySelector('#sb-score'), ok, 700);
    if (p >= 90) IS.ui.later(() => IS.fx.confetti(), 350);
    app.querySelector('#sb-again').addEventListener('click', () => {
      session = makeSession('olympiad');
      IS.go('spelling/olympiad');
    });
  }

  // =====================================================================
  // Список слов
  // =====================================================================
  const PAGE = 60;
  let listState = null;

  function wordsPage(app) {
    const s = load();
    if (!listState || !LEVELS.some((l) => l.id === listState.level)) listState = { level: s.level, round: '', q: '', only: '' };
    const ls = listState;

    app.innerHTML = `<div class="wrap sb sb-words">
      <a class="back" href="#/spelling">${IS.icon('arrow-left', 16)}Spelling Bee</a>
      <header class="sb-words-head">
        <div>
          <h1>Список слов</h1>
          <p class="lead">Готовься к олимпиаде: ищи слова, смотри перевод и отмечай выученные — нажми на кружок справа.</p>
        </div>
        <button class="btn sb-train-these" id="sb-train">${IS.icon('play')}Учить невыученные</button>
      </header>
      <div class="panel sb-filters">
        <label class="sb-search"><span aria-hidden="true">${IS.icon('search')}</span><input class="input" id="sb-q" type="search" placeholder="Поиск по слову или переводу" value="${esc(ls.q)}" autocomplete="off" spellcheck="false"></label>
        <div class="chips sb-flevels" id="sb-flevels"></div>
        <div class="chips sb-frounds" id="sb-frounds"></div>
      </div>
      <div class="sb-list-head">
        <span id="sb-found"></span>
        <div class="chips sb-only" id="sb-only">
          <button class="chip" data-only="">Все</button>
          <button class="chip" data-only="new">Не выучены</button>
          <button class="chip" data-only="done">Выучены</button>
        </div>
      </div>
      <ol class="sb-wlist" id="sb-wlist"></ol>
      <div class="sb-more"><button class="btn ghost" id="sb-more">Показать ещё</button></div>
    </div>`;

    const $ = (sel) => app.querySelector(sel);
    const list = $('#sb-wlist');
    let filtered = [];
    let shown = 0;

    function paintFilters() {
      $('#sb-flevels').innerHTML = LEVELS.map(
        (l) => `<button class="chip ${l.id === ls.level ? 'on' : ''}" data-flevel="${l.id}">${esc(l.title)}<small>${fmt(levelWords(l.id).length)}</small></button>`,
      ).join('');
      const lvl = level(ls.level);
      $('#sb-frounds').innerHTML =
        `<button class="chip ${ls.round === '' ? 'on' : ''}" data-fround="">Все раунды</button>` +
        lvl.rounds.map((r) => `<button class="chip ${ls.round === r.id ? 'on' : ''}" data-fround="${r.id}">${esc(r.title)}</button>`).join('');
      app.querySelectorAll('[data-only]').forEach((b) => b.classList.toggle('on', b.dataset.only === ls.only));
    }

    const mark = (text, q) => {
      if (!q) return esc(text);
      const i = norm(text).indexOf(q);
      if (i < 0 || norm(text).length !== String(text).length) return esc(text);
      return `${esc(text.slice(0, i))}<mark>${esc(text.slice(i, i + q.length))}</mark>${esc(text.slice(i + q.length))}`;
    };

    function row(w, n, k, st) {
      const learned = isLearned(st, w);
      const r = level(w.level).rounds.find((x) => x.id === w.round);
      const q = norm(ls.q);
      return `<li class="sb-wrow ${learned ? 'learned' : ''}" style="--k:${k}" data-n="${n}">
        <span class="sb-wnum">${n + 1}</span>
        <b class="sb-wword" lang="en">${mark(w.word, q)}</b>
        <span class="sb-wtr">${mark(w.tr, q)}</span>
        <span class="sb-wround" title="${esc(r?.title || '')}">${esc(roundShort(r?.title || ''))}</span>
        <button class="sb-mark" data-n="${n}" aria-pressed="${learned}" aria-label="${learned ? 'Выучено — снять отметку' : 'Отметить как выученное'}" title="${learned ? 'Выучено' : 'Отметить выученным'}"><span>${IS.icon('check', 18)}</span></button>
      </li>`;
    }

    function more() {
      const st = load();
      const part = filtered.slice(shown, shown + PAGE);
      list.insertAdjacentHTML('beforeend', part.map((w, k) => row(w, shown + k, k, st)).join(''));
      shown += part.length;
      const rest = filtered.length - shown;
      const btn = $('#sb-more');
      btn.hidden = rest <= 0;
      btn.textContent = `Показать ещё ${Math.min(PAGE, rest)} · осталось ${fmt(rest)}`;
    }

    function apply() {
      const st = load();
      const q = norm(ls.q);
      filtered = wordsOf(ls.level, ls.round ? [ls.round] : []).filter((w) => {
        if (q && !w.key.includes(q) && !norm(w.tr).includes(q)) return false;
        if (ls.only === 'new' && isLearned(st, w)) return false;
        if (ls.only === 'done' && !isLearned(st, w)) return false;
        return true;
      });
      shown = 0;
      list.innerHTML = '';
      counts();
      if (!filtered.length) {
        list.innerHTML = `<li class="empty sb-empty"><b>${IS.icon('telescope', 22)}</b>${q ? `Ничего не нашлось по запросу «${esc(ls.q)}»` : 'Здесь пока пусто'}</li>`;
        $('#sb-more').hidden = true;
        return;
      }
      more();
    }
    function counts() {
      const st = load();
      const pool = wordsOf(ls.level, ls.round ? [ls.round] : []);
      const got = pool.filter((w) => isLearned(st, w)).length;
      $('#sb-found').innerHTML = `Найдено <b>${fmt(filtered.length)}</b> · выучено <b class="sb-got">${fmt(got)}</b> из ${fmt(pool.length)}`;
    }

    paintFilters();
    apply();

    let qTimer = 0;
    $('#sb-q').addEventListener('input', (e) => {
      ls.q = e.target.value;
      clearTimeout(qTimer);
      qTimer = IS.ui.later(apply, 140);
    });
    app.querySelector('.sb-filters').addEventListener('click', (e) => {
      const lv = e.target.closest('[data-flevel]');
      const rd = e.target.closest('[data-fround]');
      if (lv) {
        ls.level = lv.dataset.flevel;
        ls.round = '';
      } else if (rd) ls.round = rd.dataset.fround;
      else return;
      paintFilters();
      apply();
    });
    $('#sb-only').addEventListener('click', (e) => {
      const b = e.target.closest('[data-only]');
      if (!b) return;
      ls.only = b.dataset.only;
      paintFilters();
      apply();
    });
    $('#sb-more').addEventListener('click', more);
    list.addEventListener('click', (e) => {
      const b = e.target.closest('.sb-mark');
      if (!b) return;
      const w = filtered[Number(b.dataset.n)];
      if (!w) return;
      const on = !isLearned(load(), w);
      setLearned(w, on);
      const li = b.closest('.sb-wrow');
      li.classList.toggle('learned', on);
      b.setAttribute('aria-pressed', on);
      b.setAttribute('aria-label', on ? 'Выучено — снять отметку' : 'Отметить как выученное');
      b.title = on ? 'Выучено' : 'Отметить выученным';
      b.classList.remove('pop');
      void b.offsetWidth;
      b.classList.add('pop');
      if (on) IS.fx.burstAt(b, { count: 12, speed: 0.6, ring: 22, colors: ['#4cc38a', '#a6e3c4', '#eef0f5'] });
      counts();
    });
    $('#sb-train').addEventListener('click', () => {
      const st = load();
      let pool = wordsOf(ls.level, ls.round ? [ls.round] : []).filter((w) => !isLearned(st, w));
      if (!pool.length) {
        IS.ui.toast('Все слова здесь уже выучены', 'good');
        return;
      }
      if (st.shuffle) pool = shuffle(pool);
      pool = pool.slice(0, st.count || pool.length);
      const r = ls.round && level(ls.level).rounds.find((x) => x.id === ls.round);
      session = makeSession('train', pool, `${levelTitle(ls.level)}${r ? ` · ${r.title}` : ''}`);
      IS.go('spelling/play');
    });
  }

  // =====================================================================
  // Маршруты
  // =====================================================================
  IS.route('spelling', home);
  IS.route('spelling/play', play);
  IS.route('spelling/olympiad', olympiad);
  IS.route('spelling/words', wordsPage);
})();

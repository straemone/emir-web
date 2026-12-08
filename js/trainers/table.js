/* Intellect School · Тренажёры — «Звёздная таблица» (таблица умножения).
 *
 * Каждый факт таблицы (6 × 7 и 7 × 6 — один факт) — звезда на карте 10 × 10.
 * Чем увереннее и быстрее ответ, тем ярче она горит:
 *   0 «новая»   — ещё не отвечал;
 *   1 «учу»     — медленнее 6 секунд или с ошибкой;
 *   2 «бегло»   — верно за 6 секунд или быстрее;
 *   3 «освоено» — верно за 3 секунды или быстрее в два разных дня.
 * Повторы — по коробкам Лейтнера: через 0, 1, 2, 4, 8, 16 дней.
 *
 * Маршруты:
 *   #/table           карта и выбор режима
 *   #/table/daily     тренировка дня (~20 вопросов, мягкий таймер, приёмы при ошибке)
 *   #/table/study     изучение одной таблицы (?n=7)
 *   #/table/check     проверка: 25 вопросов по 6 секунд
 *   #/table/test/:id  контрольная от учителя
 */
(() => {
  'use strict';
  const IS = window.IS;
  const { esc, plural, shuffle, clamp } = IS.util;

  // =====================================================================
  // Факты
  // =====================================================================
  const BASE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const EXTENDED = [...BASE, 11, 12];

  const factKey = (a, b) => (a <= b ? `${a}x${b}` : `${b}x${a}`);
  const parseKey = (key) => key.split('x').map(Number);
  const allFacts = (numbers = BASE) => {
    const keys = [];
    for (const a of numbers) for (const b of numbers) if (a <= b) keys.push(factKey(a, b));
    return keys;
  };
  /** Вопрос из ключа: порядок множителей случайный, чтобы знать и 6 × 7, и 7 × 6. */
  const toQuestion = (key) => {
    const [a, b] = parseKey(key);
    return Math.random() < 0.5 ? { key, a, b } : { key, a: b, b: a };
  };

  // =====================================================================
  // Уровни звёзд и повторы (коробки Лейтнера)
  // =====================================================================
  const LEVEL = { NEW: 0, LEARNING: 1, FLUENT: 2, MASTERED: 3 };
  const LEVEL_WORDS = ['новая', 'учу', 'бегло', 'освоено'];
  const LEVEL_TITLES = ['Новые', 'Учу', 'Бегло', 'Освоено'];
  const FLUENT_MS = 6000;
  const MASTERED_MS = 3000;
  const INTERVALS = [0, 1, 2, 4, 8, 16];
  const UNLOCK_CELLS = 80;
  /** Порядок новых фактов: от лёгких таблиц к трудным. */
  const EASY_ORDER = [1, 10, 2, 5, 11, 3, 4, 9, 6, 12, 8, 7];
  const DAILY_SIZE = 20;
  const NEW_LIMIT = 3;
  const CHECK_COUNT = 25;
  const CHECK_SECONDS = 6;

  const blankFact = () => ({ level: 0, box: 0, due: null, seen: 0, right: 0, fastDays: [], lastMs: null, last: null });
  const blankState = () => ({ facts: {}, shown: {}, best: {}, sessions: 0 });

  function load() {
    const s = IS.store.get('table', null) || {};
    return { ...blankState(), ...s, facts: s.facts || {}, shown: s.shown || {}, best: s.best || {} };
  }
  const save = (state) => IS.store.set('table', state);

  const factInfo = (state, key) => ({ ...blankFact(), ...(state.facts[key] || {}) });
  const levelOf = (state, key) => state.facts[key]?.level || 0;

  const dayFrom = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const addDays = (date, n) => {
    const d = new Date(date);
    d.setDate(d.getDate() + n);
    return d;
  };
  /** Через сколько дней повтор: 0 — сегодня (или уже пора). */
  const daysUntil = (due) => (due ? Math.round((dayFrom(due) - dayFrom(IS.util.today())) / 864e5) : 0);
  function dueText(info) {
    const n = daysUntil(info.due);
    if (n <= 0) return 'пора повторить';
    if (n === 1) return 'повтор завтра';
    return `повтор через ${n} ${plural(n, ['день', 'дня', 'дней'])}`;
  }

  /** Записать ответ в уровень факта. Возвращает { from, to }. */
  function recordFact(state, key, { correct, ms, timedOut = false }) {
    const info = factInfo(state, key);
    const from = info.level;
    const today = IS.util.today();
    info.seen += 1;
    info.lastMs = ms;
    info.last = Date.now();
    if (correct) {
      info.right += 1;
      if (ms <= MASTERED_MS && !info.fastDays.includes(today)) info.fastDays = [...info.fastDays, today].slice(-5);
      if (ms <= FLUENT_MS) info.box = Math.min(info.box + 1, INTERVALS.length - 1);
      if (ms <= MASTERED_MS && info.fastDays.length >= 2) info.level = LEVEL.MASTERED;
      else if (ms <= FLUENT_MS) info.level = Math.max(info.level, LEVEL.FLUENT);
      else info.level = Math.max(LEVEL.LEARNING, info.level - 1);
    } else {
      info.box = 0;
      // Ошибка опускает звезду на ступень, но не ниже «учу». Не успел в «Проверке» — без штрафа.
      info.level = timedOut ? Math.max(LEVEL.LEARNING, info.level) : Math.max(LEVEL.LEARNING, info.level - 1);
    }
    info.due = IS.util.dayKey(addDays(new Date(), INTERVALS[info.box]));
    state.facts[key] = info;
    return { from, to: info.level };
  }

  const difficulty = (key) => {
    const [a, b] = parseKey(key);
    return Math.max(EASY_ORDER.indexOf(a), EASY_ORDER.indexOf(b)) * 100 + a * b;
  };

  /** Что повторить сегодня: { review, weak, fresh }. */
  function planToday(state, keys) {
    const today = IS.util.today();
    const seen = keys.filter((k) => factInfo(state, k).seen > 0);
    const review = seen
      .filter((k) => (factInfo(state, k).due || '') <= today && levelOf(state, k) >= LEVEL.FLUENT)
      .sort((x, y) => (factInfo(state, x).due || '').localeCompare(factInfo(state, y).due || ''));
    const weak = seen.filter((k) => levelOf(state, k) === LEVEL.LEARNING).sort((x, y) => factInfo(state, x).box - factInfo(state, y).box);
    const fresh = keys.filter((k) => factInfo(state, k).seen === 0).sort((x, y) => difficulty(x) - difficulty(y));
    return { review, weak, fresh };
  }

  /** Состав тренировки дня: слабые и пора повторить, потом до 3 новых, остальное — пройденное. */
  function buildDailySet(state, keys, size = DAILY_SIZE) {
    const { review, weak, fresh } = planToday(state, keys);
    const picked = new Set();
    const take = (list, limit) => {
      for (const k of list) {
        if (picked.size >= limit) break;
        picked.add(k);
      }
    };
    const freshCount = Math.min(NEW_LIMIT, fresh.length);
    take(weak, size - freshCount);
    take(review, size - freshCount);
    take(fresh.slice(0, freshCount), size);
    const rest = keys
      .filter((k) => factInfo(state, k).seen > 0)
      .sort((x, y) => factInfo(state, x).box - factInfo(state, y).box || levelOf(state, x) - levelOf(state, y));
    take(rest, size);
    take(fresh, size); // совсем новый ученик: только новые факты, от лёгких к трудным
    return { keys: shuffle([...picked]), review, weak, fresh };
  }

  /** Сколько клеток сетки на каждом уровне (6 × 7 и 7 × 6 — две клетки). */
  function cellCounts(facts, numbers = BASE) {
    const counts = [0, 0, 0, 0];
    for (const a of numbers) for (const b of numbers) counts[facts[factKey(a, b)]?.level || 0] += 1;
    return counts;
  }
  const litCells = (facts) => {
    const c = cellCounts(facts, BASE);
    return c[2] + c[3];
  };
  const isUnlocked = (state) => litCells(state.facts) >= UNLOCK_CELLS;
  const numbersFor = (state) => (isUnlocked(state) ? EXTENDED : BASE);

  // =====================================================================
  // Приёмы-подсказки
  // =====================================================================
  const RULES = {
    1: (n) => ({ title: 'Умножение на 1', lines: [`${n} × 1 = ${n}`], text: 'Любое число, умноженное на 1, не меняется.' }),
    10: (n) => ({ title: 'Умножение на 10', lines: [`${n} × 10 = ${n}0`], text: 'Припиши к числу ноль.' }),
    2: (n) => ({ title: 'Удвоение', lines: [`${n} × 2 = ${n} + ${n} = ${n * 2}`], text: 'Умножить на 2 — значит сложить число с самим собой.', array: { rows: 2, cols: n, extra: 1 } }),
    5: (n) => ({ title: 'Половина от × 10', lines: [`${n} × 5 = ${n} × 10 : 2`, `= ${n * 10} : 2 = ${n * 5}`], text: 'Умножь на 10 и раздели пополам.', array: { rows: 5, cols: n, extra: 0 } }),
    9: (n) => ({ title: '× 10 минус число', lines: [`${n} × 9 = ${n} × 10 − ${n}`, `= ${n * 10} − ${n} = ${n * 9}`], text: 'Умножь на 10 и отними само число.', array: { rows: 10, cols: n, minus: 1 } }),
    11: (n) => ({ title: '× 10 плюс число', lines: [`${n} × 11 = ${n} × 10 + ${n}`, `= ${n * 10} + ${n} = ${n * 11}`], text: 'Умножь на 10 и прибавь само число.', array: { rows: 11, cols: n, extra: 1 } }),
    4: (n) => ({ title: 'Удвой дважды', lines: [`${n} × 4 = ${n} × 2 × 2`, `= ${n * 2} × 2 = ${n * 4}`], text: 'Умножить на 4 — это два раза удвоить.', array: { rows: 4, cols: n, extra: 2 } }),
    3: (n) => ({ title: 'Удвой и добавь', lines: [`${n} × 3 = ${n} × 2 + ${n}`, `= ${n * 2} + ${n} = ${n * 3}`], text: `Два ряда по ${n} ты знаешь. Добавь ещё один ряд.`, array: { rows: 3, cols: n, extra: 1 } }),
    6: (n) => ({ title: 'Опора на × 5', lines: [`${n} × 6 = ${n} × 5 + ${n}`, `= ${n * 5} + ${n} = ${n * 6}`], text: `Пять рядов по ${n} — это легко. Добавь ещё один ряд.`, array: { rows: 6, cols: n, extra: 1 } }),
    8: (n) => ({ title: 'Удвой × 4', lines: [`${n} × 8 = ${n} × 4 × 2`, `= ${n * 4} × 2 = ${n * 8}`], text: 'Умножь на 4 и удвой результат.', array: { rows: 8, cols: n, extra: 4 } }),
    12: (n) => ({ title: '× 10 и × 2', lines: [`${n} × 12 = ${n} × 10 + ${n} × 2`, `= ${n * 10} + ${n * 2} = ${n * 12}`], text: 'Разложи 12 на 10 и 2.', array: { rows: 12, cols: n, extra: 2 } }),
    7: (n) => ({ title: 'Опора на × 5', lines: [`${n} × 7 = ${n} × 5 + ${n} × 2`, `= ${n * 5} + ${n * 2} = ${n * 7}`], text: `Пять рядов по ${n} плюс ещё два ряда.`, array: { rows: 7, cols: n, extra: 2 } }),
  };
  const PRIORITY = [1, 10, 2, 5, 11, 9, 4, 3, 6, 8, 12, 7];

  function nearSquare(a, b) {
    const small = Math.min(a, b), big = Math.max(a, b);
    return {
      title: 'Опора на квадрат',
      lines: [`${a} × ${b} = ${small} × ${small} + ${small}`, `= ${small * small} + ${small} = ${a * b}`],
      text: `Квадрат ${small} × ${small} ты знаешь. Добавь ещё один ряд из ${small}.`,
      array: { rows: big, cols: small, extra: 1 },
    };
  }

  /** Подсказка для a × b (в том порядке, как видит ученик). */
  function hintFor(a, b) {
    if (Math.abs(a - b) === 1 && Math.min(a, b) >= 6) return nearSquare(a, b);
    const k = PRIORITY.find((n) => n === a || n === b);
    const n = k === a ? b : a;
    const hint = RULES[k](n);
    hint.lines = hint.lines.slice();
    if (k === a && a !== b) hint.lines[0] = hint.lines[0].replace(`${n} × ${k}`, `${k} × ${n}`);
    if (!hint.array) hint.array = { rows: Math.min(a, b) || 1, cols: Math.max(a, b), extra: 0 };
    return hint;
  }

  const FORMULAS = {
    1: 'n × 1 = n', 2: 'n × 2 = n + n', 3: 'n × 3 = n × 2 + n', 4: 'n × 4 = n × 2 × 2',
    5: 'n × 5 = n × 10 : 2', 6: 'n × 6 = n × 5 + n', 7: 'n × 7 = n × 5 + n × 2', 8: 'n × 8 = n × 4 × 2',
    9: 'n × 9 = n × 10 − n', 10: 'n × 10 = n0', 11: 'n × 11 = n × 10 + n', 12: 'n × 12 = n × 10 + n × 2',
  };
  const PATTERNS = {
    2: 'Все ответы чётные: оканчиваются на 0, 2, 4, 6 или 8.',
    3: 'Ответы идут через один: нечётный, чётный, нечётный… А сумма цифр ответа всегда делится на 3.',
    4: 'Все ответы чётные. Это каждый второй ответ таблицы на 2: 4, 8, 12, 16…',
    5: 'Ответы оканчиваются то на 5, то на 0.',
    6: 'Все ответы чётные. 6 × чётное число оканчивается тем же числом: 6 × 2 = 12, 6 × 4 = 24, 6 × 6 = 36, 6 × 8 = 48.',
    7: 'Половину ты уже знаешь: 7 × 1, 7 × 2, 7 × 5 и 7 × 10 — из лёгких таблиц. Запомни квадрат: 7 × 7 = 49.',
    8: 'Последние цифры ответов ходят по кругу: 8, 6, 4, 2, 0, 8, 6, 4, 2, 0.',
    9: 'Десятки растут на 1, единицы падают на 1. Сумма цифр ответа всегда 9.',
    10: 'Ответ — это само число с нулём на конце.',
    11: 'До 9 × 11 ответ — это цифра, написанная дважды: 33, 44, 55.',
    12: 'Все ответы чётные и делятся на 3, на 4 и на 6.',
  };
  function ruleForTable(k) {
    const ex = RULES[k](7);
    return { title: ex.title, formula: FORMULAS[k], text: ex.text, example: ex.lines.join(' ') };
  }

  /** Картинка из точек: rows рядов по cols, «добавка» подсвечена. */
  function dotsHTML(arr, small = false) {
    const { rows, cols, extra = 0, minus = 0 } = arr;
    if (rows * cols > 144) return '';
    let html = `<div class="mt-dots${small ? ' sm' : ''}" style="--cols:${cols}" aria-hidden="true">`;
    let i = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cls = r >= rows - extra ? 'x' : r >= rows - minus ? 'm' : '';
        html += `<i class="${cls}" style="--i:${i++}"></i>`;
      }
    }
    return html + '</div>';
  }

  // =====================================================================
  // Звёздная карта
  // =====================================================================
  const twinkle = (a, b) => (((a * 7 + b * 13) % 17) / 17) * 3;

  function mapHTML(facts, { numbers = BASE, size = 'big', fresh = {}, hl = null } = {}) {
    const big = size === 'big';
    const tag = big ? 'button' : 'span';
    let h = `<div class="mt-map mt-map--${size}" style="--n:${numbers.length}" role="group" aria-label="Звёздная карта таблицы умножения">`;
    h += '<span class="mt-h mt-corner" aria-hidden="true">×</span>';
    for (const b of numbers) h += `<span class="mt-h" data-col="${b}" aria-hidden="true">${b}</span>`;
    for (const a of numbers) {
      h += `<span class="mt-h" data-row="${a}" aria-hidden="true">${a}</span>`;
      for (const b of numbers) {
        const key = factKey(a, b);
        const lv = facts[key]?.level || 0;
        const cls = ['mt-cell', `s${lv}`];
        if (fresh[key]) cls.push('is-fresh');
        if (hl === key) cls.push('is-hl');
        h += `<${tag} class="${cls.join(' ')}"${big ? ' type="button"' : ''} data-a="${a}" data-b="${b}" style="--d:${(a + b) * (big ? 22 : 12)}ms;--tw:${twinkle(a, b).toFixed(2)}s" aria-label="${a} × ${b}, ${LEVEL_WORDS[lv]}"><b></b><i></i></${tag}>`;
      }
    }
    return h + '</div>';
  }

  /** Одна звезда как значок (легенда, чипы, «сейчас»). */
  const starIcon = (lv, extra = '') => `<span class="mt-star s${lv} ${extra}" aria-hidden="true"><b></b><i></i></span>`;

  function legendHTML(counts) {
    const notes = ['не встречались', 'медленно', 'за 6 секунд', 'за 3 с · 2 дня'];
    return `<ul class="mt-legend">${[0, 1, 2, 3]
      .map((lv) => `<li>${starIcon(lv)}<span><b>${LEVEL_TITLES[lv]}</b> <em>${counts[lv]}</em><small>${notes[lv]}</small></span></li>`)
      .join('')}</ul>`;
  }

  /** Подсказка над звездой и «площадь» a × b на карте. */
  function bindMap(wrap, state) {
    const map = wrap.querySelector('.mt-map');
    const tip = wrap.querySelector('.mt-tip');
    const area = wrap.querySelector('.mt-area');
    let current = null;
    const clear = () => {
      current = null;
      tip.classList.remove('on');
      area.classList.remove('on');
      wrap.querySelectorAll('.is-pair, .mt-h.on').forEach((x) => x.classList.remove('is-pair', 'on'));
    };
    const show = (cell) => {
      if (cell === current) return;
      current = cell;
      const a = Number(cell.dataset.a), b = Number(cell.dataset.b);
      const key = factKey(a, b);
      const info = factInfo(state, key);
      const lv = info.level;
      tip.innerHTML =
        lv === 0
          ? `<b>${a} × ${b}</b><span>новая звезда — загорится, когда ответишь</span>`
          : `<b>${a} × ${b} = ${a * b}</b><span class="mt-l${lv}">${LEVEL_WORDS[lv]}</span><span>${dueText(info)}</span>${info.lastMs ? `<span>последний ответ ${IS.util.seconds(info.lastMs)}</span>` : ''}`;
      wrap.querySelectorAll('.is-pair, .mt-h.on').forEach((x) => x.classList.remove('is-pair', 'on'));
      if (a !== b) map.querySelector(`.mt-cell[data-a="${b}"][data-b="${a}"]`)?.classList.add('is-pair');
      map.querySelector(`[data-row="${a}"]`)?.classList.add('on');
      map.querySelector(`[data-col="${b}"]`)?.classList.add('on');
      // Площадь: a рядов по b звёзд — столько и будет a × b.
      const w = wrap.getBoundingClientRect();
      const first = map.querySelector('.mt-cell[data-a="1"][data-b="1"]').getBoundingClientRect();
      const r = cell.getBoundingClientRect();
      area.style.left = `${first.left - w.left}px`;
      area.style.top = `${first.top - w.top}px`;
      area.style.width = `${r.right - first.left}px`;
      area.style.height = `${r.bottom - first.top}px`;
      area.classList.add('on');
      tip.classList.add('on');
      const tw = tip.offsetWidth;
      const x = clamp(r.left - w.left + r.width / 2 - tw / 2, 0, w.width - tw);
      const above = r.top - w.top > tip.offsetHeight + 14;
      tip.style.left = `${x}px`;
      tip.style.top = above ? `${r.top - w.top - tip.offsetHeight - 10}px` : `${r.bottom - w.top + 10}px`;
      tip.classList.toggle('below', !above);
    };
    map.addEventListener('pointerover', (e) => {
      const c = e.target.closest('.mt-cell');
      if (c) show(c);
    });
    map.addEventListener('focusin', (e) => {
      const c = e.target.closest('.mt-cell');
      if (c) show(c);
    });
    map.addEventListener('click', (e) => {
      const c = e.target.closest('.mt-cell');
      if (c) {
        current = null;
        show(c);
      }
    });
    map.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && clear());
    map.addEventListener('focusout', (e) => !map.contains(e.relatedTarget) && clear());
    IS.ui.listen(window, 'resize', clear);
  }

  /** Звёзды, которые стали ярче с прошлого показа карты, загораются. */
  function freshSinceShown(state, numbers) {
    const fresh = {};
    for (const key of allFacts(numbers)) {
      const lv = levelOf(state, key);
      if (lv > (state.shown[key] || 0)) fresh[key] = true;
      if (lv) state.shown[key] = lv;
      else delete state.shown[key];
    }
    return fresh;
  }

  function igniteFresh(root, delay = 900) {
    const cells = [...root.querySelectorAll('.mt-cell.is-fresh')].slice(0, 10);
    cells.forEach((c, i) =>
      IS.ui.later(() => {
        const lv = Number((c.className.match(/s(\d)/) || [])[1]);
        IS.fx.burstAt(c, { count: lv >= 3 ? 22 : 12, speed: 0.6, ring: 22 });
      }, delay + i * 140),
    );
  }

  // =====================================================================
  // Страница тренажёра
  // =====================================================================
  const trainer = () => IS.trainer('table');
  const ARROW = () => IS.icon('arrow-right', 16);
  const BACK = (href, text) => `<a class="back" href="${href}">${IS.icon('arrow-left', 16)}${text}</a>`;
  const examples = (keys, n = 2) => keys.slice(0, n).map((k) => k.replace('x', ' × ')).join(', ');

  function home(app) {
    const state = load();
    const nums = numbersFor(state);
    const keys = allFacts(nums);
    const unlocked = nums.length > 10;
    const counts = cellCounts(state.facts, nums);
    const lit = counts[2] + counts[3];
    const total = nums.length * nums.length;
    const fresh = freshSinceShown(state, nums);
    save(state);

    const plan = buildDailySet(state, keys);
    const set = plan.keys;
    const review = set.filter((k) => plan.review.includes(k));
    const weak = set.filter((k) => plan.weak.includes(k));
    const freshK = set.filter((k) => plan.fresh.includes(k));
    const other = set.length - review.length - weak.length - freshK.length;
    const newbie = !Object.keys(state.facts).length;
    const litBase = litCells(state.facts);
    const best = state.best.check;
    const tests = IS.auth.isGuest() ? [] : IS.tests.mine().filter((t) => (t.trainer || 'table') === 'table');

    app.innerHTML = `
      <div class="wrap mt-page">
        ${BACK('#/', 'Все тренажёры')}
        <div class="trainer-head">
          ${IS.ui.planet(trainer(), { size: 'md' })}
          <div>
            <h1>Звёздная таблица</h1>
            <p class="lead">Таблица умножения ${unlocked ? '1–12' : '1–10'}. Каждый пример — звезда: чем увереннее и быстрее ответ, тем ярче она горит.</p>
          </div>
        </div>

        <div class="mt-home">
          <div class="mt-col mt-col-side">
          <section class="panel mt-daily">
            <div class="mt-daily-head">
              <span class="badge">Тренировка дня</span>
              <span class="mt-meta">≈ 3 мин</span>
            </div>
            <h2>${newbie ? 'Зажги первые звёзды' : `${set.length} ${plural(set.length, ['вопрос', 'вопроса', 'вопросов'])} на сегодня`}</h2>
            <ul class="mt-mix">
              <li><b>${review.length + other}</b><span>повторить<small>${review.length + other ? 'пора вспомнить' : 'пока нечего'}</small></span></li>
              <li><b>${weak.length}</b><span>${plural(weak.length, ['слабый', 'слабых', 'слабых'])}<small>${weak.length ? esc(examples(weak)) : 'нет'}</small></span></li>
              <li><b>${freshK.length}</b><span>${plural(freshK.length, ['новый', 'новых', 'новых'])}<small>${freshK.length ? esc(examples(freshK)) : 'все изучены'}</small></span></li>
            </ul>
            <a class="btn big block mt-go" href="#/table/daily">Начать тренировку <span class="mt-arrow">${ARROW()}</span></a>
            <p class="muted small mt-daily-note">Мягкий таймер не обрывает вопрос — он только решает, насколько ярко загорится звезда.</p>
          </section>

          <div class="mt-modes">
            <a class="panel hover mt-mode" href="#/table/study" data-spark>
              <span class="mt-mode-ico">${IS.icon('book-open', 20)}</span>
              <b>Изучение</b>
              <span class="muted small">Одна таблица: правило, закономерности и вопросы без таймера.</span>
              <span class="mt-mode-go">Выбрать таблицу ${IS.icon('arrow-right', 14)}</span>
            </a>
            <a class="panel hover mt-mode" href="#/table/check" data-spark>
              <span class="mt-mode-ico">${IS.icon('timer', 20)}</span>
              <b>Проверка</b>
              <span class="muted small">${CHECK_COUNT} вопросов по ${CHECK_SECONDS} секунд, без подсказок.</span>
              <span class="mt-mode-go">${best ? `Рекорд <span class="mt-num">${best.score} / ${best.total}</span>` : `Проверить себя ${IS.icon('arrow-right', 14)}`}</span>
            </a>
          </div>

          ${tests.length ? `<div class="mt-tests">${tests
            .map(
              (t) => `<a class="panel hover mt-testcard" href="#/table/test/${esc(t.id)}">
                <span class="mt-mode-ico">${IS.icon('file-pen-line', 20)}</span>
                <span><b>${esc(t.title || 'Контрольная')}</b><span class="muted small">От учителя · <span class="mt-num">${t.count}</span> ${plural(t.count, ['вопрос', 'вопроса', 'вопросов'])} · <span class="mt-num">${t.seconds} с</span> на ответ</span></span>
                <span class="mt-mode-go">${t.result ? 'Пересдать' : 'Начать'} ${IS.icon('arrow-right', 14)}</span>
              </a>`,
            )
            .join('')}</div>` : ''}
          </div>

          <div class="mt-col mt-col-map">
          <section class="panel mt-mapcard">
            <div class="mt-map-head">
              <div><h2>Звёздная карта</h2><p class="muted small">Наведи или нажми на звезду, чтобы узнать подробности</p></div>
              <div class="mt-lit"><b id="mt-lit">0</b><span>из <span class="mt-num">${total}</span><small>горят</small></span></div>
            </div>
            <div class="mt-mapwrap ${lit ? '' : 'is-dark'}">
              <div class="mt-area" aria-hidden="true"></div>
              ${mapHTML(state.facts, { numbers: nums, fresh })}
              <div class="mt-tip" role="status"></div>
              ${lit ? '' : '<p class="mt-darksky">Небо пока тёмное.<br>Каждый верный ответ зажигает звезду.</p>'}
            </div>
            ${legendHTML(counts)}
          </section>

          <section class="panel mt-lock ${unlocked ? 'open' : ''}">
            <div class="mt-lock-ico">${unlocked ? '12' : IS.icon('lock', 22)}</div>
            <div class="mt-lock-body">
              <b>Уровень «11 и 12» ${unlocked ? '<span class="badge good">открыт</span>' : ''}</b>
              <p class="muted small">${unlocked ? 'На карте появились таблицы на 11 и 12 — тренировка дня уже включает их.' : `+44 факта для старших. Откроется, когда ${UNLOCK_CELLS} клеток из 100 будут гореть «бегло».`}</p>
              ${unlocked ? '' : `<div class="bar"><i data-width="${Math.min(100, (litBase / UNLOCK_CELLS) * 100)}%"></i></div><span class="mt-meta mt-lock-n">${litBase} / ${UNLOCK_CELLS}</span>`}
            </div>
          </section>
          </div>
        </div>
      </div>`;

    IS.fx.countUp(app.querySelector('#mt-lit'), lit, 1100);
    bindMap(app.querySelector('.mt-mapwrap'), state);
    igniteFresh(app.querySelector('.mt-map'), 1000);
  }

  // =====================================================================
  // Экран вопросов (общий для всех режимов)
  // =====================================================================
  /**
   * o.kind     — 'daily' | 'study' | 'check' | 'test'
   * o.label    — подпись
   * o.questions — [{ key, a, b }]
   * o.timer    — 'soft' | 'hard' | 'none'
   * o.seconds  — для 'hard'
   * o.hints    — при ошибке показать приём и вернуть пример через 2 вопроса
   * o.state    — состояние (для «сейчас» и уровней)
   * o.quit     — куда «✕»; o.confirmQuit — спросить перед выходом
   * o.onAnswer(q, ans) → { from, to } ; o.onFinish(answers, ms)
   */
  function runSession(app, o) {
    const queue = o.questions.map((q, index) => ({ ...q, index }));
    const total = queue.length;
    const marks = new Array(total).fill('');
    const answers = [];
    const started = Date.now();
    const seconds = o.seconds || CHECK_SECONDS;
    let pos = 0, shownAt = 0, phase = 'ask', qTimers = [];

    app.innerHTML = `
      <div class="game mt-game mt-${o.kind}">
        <div class="gtop">
          <a class="quit" href="#/${o.quit}" aria-label="Выйти">${IS.icon('x', 18)}</a>
          <div class="bar-progress"><i id="mt-prog" style="width:0%"></i></div>
          <span id="mt-count">1 / ${total}</span>
        </div>
        <div class="mt-trail" aria-hidden="true">${marks.map(() => '<i></i>').join('')}</div>
        <div class="mt-label"><span class="badge">${esc(o.label)}</span><span id="mt-retry"></span></div>
        <div class="mt-stage">
          <div class="mt-promptbox" id="mt-pbox"></div>
          <div class="mt-timerbox" id="mt-tbox"></div>
          <form class="mt-form" id="mt-form" autocomplete="off">
            <input class="answer mt-answer" id="mt-input" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" enterkeyhint="done" aria-label="Ответ" placeholder="ответ">
          </form>
          <div class="feedback mt-fb" id="mt-fb" aria-live="polite"></div>
          <div class="mt-now" id="mt-now"></div>
          <p class="muted small mt-keys"><span class="kbd">Enter</span> — ответить${o.hints ? ' · ошибся — покажем приём' : ''}</p>
        </div>
      </div>`;

    const $ = (s) => app.querySelector(s);
    const input = $('#mt-input');
    const fb = $('#mt-fb');
    const trail = [...app.querySelectorAll('.mt-trail i')];

    const clearQ = () => {
      qTimers.forEach((id) => {
        clearTimeout(id);
        clearInterval(id);
      });
      qTimers = [];
    };

    function drawProgress() {
      const done = answers.filter((a) => !a.retry).length;
      $('#mt-prog').style.width = `${(done / total) * 100}%`;
      $('#mt-count').textContent = `${Math.min(done + 1, total)} / ${total}`;
      const q = queue[pos];
      trail.forEach((t, i) => (t.className = marks[i] || (q && !q.retry && i === q.index ? 'now' : '')));
    }

    function nowHTML(q) {
      if (o.kind !== 'daily' && o.kind !== 'study') return '';
      const lv = levelOf(o.state, q.key);
      const goal =
        lv === 0 ? 'Новый пример. Не спеши — главное ответить верно.'
          : lv === 1 ? (o.kind === 'study' ? 'Ответь верно — звезда станет ярче.' : 'Ответишь быстрее 6 секунд — станет «бегло».')
            : lv === 2 ? 'Быстрее 3 секунд в два разных дня — и звезда «освоена».'
              : 'Уже освоено. Просто подтверди.';
      return `${starIcon(lv, 'mt-nowstar')}<span class="mt-nowtext"><b>${q.a} × ${q.b}</b> — «${LEVEL_WORDS[lv]}». ${goal}</span>`;
    }

    function show() {
      const q = queue[pos];
      phase = 'ask';
      clearQ();
      $('#mt-pbox').innerHTML = `<div class="prompt mt-prompt"><span>${q.a}</span><span class="mt-op">×</span><span>${q.b}</span><span class="mt-op">=</span><span class="mt-q">?</span></div>`;
      $('#mt-retry').innerHTML = q.retry ? `<span class="badge mt-retrybadge">${IS.icon('rotate-ccw', 14)}Повтор после подсказки</span>` : '';
      input.value = '';
      input.readOnly = false;
      input.classList.remove('good', 'bad');
      fb.innerHTML = '';
      $('#mt-now').innerHTML = nowHTML(q);
      drawProgress();

      const tbox = $('#mt-tbox');
      if (o.timer === 'soft') {
        tbox.innerHTML = `<div class="mt-timer soft"><i></i><span class="mt-tick" style="left:50%"></span></div><span class="mt-zone z0">молния</span>`;
        const zone = tbox.querySelector('.mt-zone');
        qTimers.push(IS.ui.later(() => ((zone.className = 'mt-zone z1'), (zone.textContent = 'бегло')), MASTERED_MS));
        qTimers.push(IS.ui.later(() => ((zone.className = 'mt-zone z2'), (zone.textContent = 'не спеши, думай')), FLUENT_MS));
      } else if (o.timer === 'hard') {
        tbox.innerHTML = `<div class="mt-timer hard" style="--t:${seconds}s"><i></i></div><span class="mt-zone mt-secs" id="mt-secs">${seconds} с</span>`;
        const secs = tbox.querySelector('#mt-secs');
        const t0 = performance.now();
        qTimers.push(
          IS.ui.every(() => {
            const left = Math.max(0, seconds * 1000 - (performance.now() - t0));
            secs.textContent = `${Math.ceil(left / 1000)} с`;
            secs.classList.toggle('low', left < 2500);
          }, 100),
        );
        qTimers.push(IS.ui.later(() => submit(true), seconds * 1000));
      } else {
        tbox.innerHTML = '<span class="mt-zone z1">Без таймера — подумай спокойно</span>';
      }
      shownAt = performance.now();
      input.focus({ preventScroll: true });
    }

    function feedbackFor(ans, q, up) {
      if (!ans.correct) return '';
      const timed = o.timer !== 'none';
      const t = IS.util.seconds(ans.ms);
      let word = 'Верно';
      let cls = 'good';
      if (timed && ans.ms <= MASTERED_MS) (word = 'Молния'), (cls = 'good mt-zap');
      else if (timed && ans.ms <= FLUENT_MS) (word = 'Бегло'), (cls = 'good mt-fluent');
      const extra = up && up.to > up.from && up.to >= LEVEL.FLUENT ? `<span class="mt-up">${IS.star(14)}${q.a} × ${q.b} теперь «${LEVEL_WORDS[up.to]}»</span>` : '';
      return `<span class="${cls} mt-pop">${word}</span><small class="mt-time">${timed ? t : ''}</small>${extra}`;
    }

    function submit(timedOut = false) {
      if (phase !== 'ask') return;
      const text = input.value.trim();
      if (!timedOut && !text) return IS.fx.shake(input);
      phase = 'wait';
      clearQ();
      const q = queue[pos];
      const ms = timedOut ? seconds * 1000 : Math.round(performance.now() - shownAt);
      const given = timedOut || text === '' ? null : Number(text);
      const correct = given === q.a * q.b;
      const ans = { key: q.key, a: q.a, b: q.b, given, correct, ms, timedOut, retry: !!q.retry };
      answers.push(ans);
      if (!q.retry) marks[q.index] = correct ? 'ok' : 'miss';
      const up = o.onAnswer?.(q, ans);
      const tags = [...new Set([String(q.a), String(q.b)])];
      IS.progress.record('table', correct, { tags, item: `${Math.min(q.a, q.b)}×${Math.max(q.a, q.b)}`, el: input });
      drawProgress();
      app.querySelector('.mt-timer')?.classList.add('stop');
      const qEl = app.querySelector('.mt-q');
      input.readOnly = true;

      if (correct) {
        input.classList.add('good');
        if (qEl) (qEl.textContent = q.a * q.b), qEl.classList.add('ok');
        fb.innerHTML = feedbackFor(ans, q, up);
        const fast = o.timer !== 'none' && ms <= FLUENT_MS;
        if (fast) IS.fx.burstAt(qEl || input, { count: ms <= MASTERED_MS ? 30 : 18, speed: ms <= MASTERED_MS ? 1.2 : 0.8 });
        if (up) levelUpStar(up);
        if (up && up.to === LEVEL.MASTERED && up.from < LEVEL.MASTERED) {
          IS.fx.burstAt(input, { count: 44, speed: 1.6, ring: 90, colors: ['#fff3d1', '#ffd98f', '#f2b85b', '#ffffff'] });
          IS.ui.toast(`${q.a} × ${q.b} = ${q.a * q.b} — освоено`, 'good');
        }
        qTimers.push(IS.ui.later(next, fast ? 700 : 850));
        return;
      }

      input.classList.add('bad');
      IS.fx.shake(input);
      if (qEl) (qEl.textContent = q.a * q.b), qEl.classList.add('bad');
      if (up) levelUpStar(up);
      if (o.hints) {
        if (!q.retry) queue.splice(Math.min(pos + 3, queue.length), 0, { ...q, retry: true });
        return showHint(q, given);
      }
      fb.innerHTML = `<span class="bad mt-pop">${timedOut ? 'Время вышло' : 'Неверно'}</span><small class="mt-time">${q.a} × ${q.b} = <b>${q.a * q.b}</b>${given !== null ? ` · твой ответ ${esc(given)}` : ''}</small>`;
      qTimers.push(IS.ui.later(next, o.kind === 'test' ? 1100 : 1500));
    }

    function levelUpStar(up) {
      const s = app.querySelector('.mt-nowstar');
      if (!s || up.to === up.from) return;
      s.className = `mt-star s${up.to} mt-nowstar ${up.to > up.from ? 'lvl-up' : 'lvl-down'}`;
      const word = app.querySelector('.mt-nowtext b')?.nextSibling;
      if (word) word.textContent = ` — «${LEVEL_WORDS[up.to]}». ${up.to > up.from ? 'Звезда стала ярче' : 'Ничего, вспомним'}`;
      if (up.to > up.from) IS.fx.burstAt(s, { count: 14, speed: 0.6, ring: 20 });
    }

    function showHint(q, given) {
      phase = 'hint';
      const hint = hintFor(q.a, q.b);
      fb.innerHTML = `
        <div class="mt-hint">
          <div class="mt-hint-top">
            <span class="bad">${given !== null ? `Твой ответ <s>${esc(given)}</s>` : 'Не ответил'}</span>
            <span class="mt-hint-ans">${q.a} × ${q.b} = <b>${q.a * q.b}</b></span>
          </div>
          <div class="mt-hint-body">
            ${dotsHTML(hint.array)}
            <div class="mt-hint-text">
              <span class="badge gold">Приём · ${esc(hint.title)}</span>
              ${hint.lines.map((l) => `<p class="mt-formula">${esc(l)}</p>`).join('')}
              <p class="muted small">${esc(hint.text)}</p>
            </div>
          </div>
          <div class="mt-hint-foot">
            <span class="muted small mt-hint-note">${q.retry ? 'Запомни приём — он пригодится' : `${IS.icon('rotate-ccw', 14)}Этот пример вернётся через 2 вопроса`}</span>
            <button class="btn sm" type="button" id="mt-gotit">Понятно <span class="kbd">Enter</span></button>
          </div>
        </div>`;
      fb.querySelector('#mt-gotit').addEventListener('click', next);
    }

    function next() {
      if (phase === 'ask' || phase === 'done') return;
      phase = 'leave';
      clearQ();
      const p = app.querySelector('.mt-prompt');
      p?.classList.add('mt-leave');
      fb.querySelector('.mt-hint')?.classList.add('mt-leave');
      IS.ui.later(() => {
        pos += 1;
        if (pos >= queue.length) return finish();
        show();
      }, 170);
    }

    function finish() {
      phase = 'done';
      clearQ();
      o.onFinish(answers, Date.now() - started);
    }

    $('#mt-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (phase === 'ask') submit();
      else if (phase === 'hint') next();
    });
    input.addEventListener('input', () => {
      if (input.readOnly) return;
      input.value = input.value.replace(/\D/g, '').slice(0, 3);
      const qEl = app.querySelector('.mt-q');
      if (qEl) {
        qEl.textContent = input.value || '?';
        qEl.classList.toggle('typed', !!input.value);
      }
    });
    IS.ui.listen(document, 'keydown', (e) => {
      if (e.key !== 'Enter' || phase !== 'hint') return;
      e.preventDefault();
      next();
    });
    if (o.confirmQuit) {
      app.querySelector('.quit').addEventListener('click', async (e) => {
        e.preventDefault();
        if (await IS.ui.confirm(o.confirmQuit, { ok: 'Выйти', danger: true })) IS.go(o.quit);
        else input.focus();
      });
    }
    show();
  }

  /** 3 · 2 · 1 · Старт! */
  function countdown(app, label, done) {
    app.innerHTML = `<div class="game mt-countdown"><p class="muted">${esc(label)}</p><div class="mt-cd" id="mt-cd"></div></div>`;
    const box = app.querySelector('#mt-cd');
    const steps = ['3', '2', '1', 'Старт'];
    steps.forEach((s, i) =>
      IS.ui.later(() => {
        box.innerHTML = `<b class="${i === 3 ? 'go' : ''}">${s}</b>`;
        if (i === 3) IS.fx.burstAt(box, { count: 26, speed: 1.2 });
      }, i * 650),
    );
    IS.ui.later(done, steps.length * 650 + 150);
  }

  // =====================================================================
  // Итог серии
  // =====================================================================
  const snapshot = (state) => Object.fromEntries(Object.entries(state.facts).map(([k, v]) => [k, v.level]));
  const starsFor = (pct) => (pct >= 0.95 ? 3 : pct >= 0.8 ? 2 : pct >= 0.5 ? 1 : 0);
  const starsHTML = (n) => `<div class="result-stars">${[0, 1, 2].map((i) => `<span class="${i < n ? '' : 'off'}">${IS.star(40)}</span>`).join('')}</div>`;
  const duration = (ms) => {
    const m = Math.floor(ms / 60000), s = Math.round((ms % 60000) / 1000);
    return m ? `${m} мин ${s} с` : `${s} с`;
  };

  function result(app, { title, answers, ms, before, again, kind, state }) {
    const first = answers.filter((a) => !a.retry);
    const right = first.filter((a) => a.correct).length;
    const n = first.length;
    const pct = n ? right / n : 0;
    const timed = first.filter((a) => !a.timedOut && a.correct);
    const avg = timed.length ? timed.reduce((s, a) => s + a.ms, 0) / timed.length : 0;
    const nums = numbersFor(state);
    const ups = [...new Set(first.map((a) => a.key))]
      .map((key) => ({ key, from: before[key] ?? 0, to: levelOf(state, key) }))
      .filter((u) => u.to > u.from && u.to >= LEVEL.FLUENT)
      .sort((x, y) => y.to - x.to);
    const fresh = Object.fromEntries(ups.map((u) => [u.key, true]));
    // Эти звёзды уже вспыхнули на итоге — на карте второй раз не зажигаем.
    for (const key of allFacts(nums)) {
      const lv = levelOf(state, key);
      if (lv) state.shown[key] = lv;
    }
    let isRecord = false;
    if (kind === 'check' && right > 0 && (!state.best.check || right > state.best.check.score)) {
      isRecord = !!state.best.check;
      state.best.check = { score: right, total: n, at: Date.now() };
    }
    state.sessions = (state.sessions || 0) + 1;
    save(state);
    const mistakes = first.filter((a) => !a.correct);
    const head = ups.length
      ? `Зажглось ${ups.length} ${plural(ups.length, ['звезда', 'звезды', 'звёзд'])}`
      : right === n ? 'Без единой ошибки' : pct >= 0.7 ? 'Хорошая работа' : 'Тренировка засчитана';

    app.innerHTML = `
      <div class="wrap mt-result">
        <div class="result">
          ${starsHTML(starsFor(pct))}
          <p class="mt-result-title">${esc(title)}</p>
          <div class="big"><span id="mt-score">0</span><small>/${n}</small></div>
          <h2 class="mt-result-head">${esc(head)}${isRecord ? ' <span class="badge gold">новый рекорд</span>' : ''}</h2>
          <div class="mt-stats">
            <div><b>${Math.round(pct * 100)}%</b><span>верно</span></div>
            <div><b>${avg ? IS.util.seconds(avg) : '—'}</b><span>среднее время</span></div>
            <div><b>${duration(ms)}</b><span>длительность</span></div>
          </div>
        </div>
        <div class="mt-result-grid">
          <section class="panel mt-result-map">
            <div class="panel-title"><h3>Карта звёзд</h3><span class="muted small">${ups.length ? 'новые вспыхивают' : 'твоё небо сейчас'}</span></div>
            ${mapHTML(state.facts, { numbers: nums, size: 'mid', fresh })}
          </section>
          <section class="panel mt-result-side">
            ${ups.length ? `<h3>Звёзды стали ярче</h3><ul class="mt-ups">${ups
              .slice(0, 6)
              .map((u) => {
                const [a, b] = parseKey(u.key);
                return `<li>${starIcon(u.to)}<span class="mt-fact">${a} × ${b} = ${a * b}</span><span class="muted">${LEVEL_WORDS[u.from]}</span><span class="mt-arr">${IS.icon('arrow-right', 14)}</span><b class="mt-l${u.to}">${LEVEL_WORDS[u.to]}</b></li>`;
              })
              .join('')}</ul>${ups.length > 6 ? `<p class="muted small">и ещё ${ups.length - 6} — смотри на карте</p>` : ''}` : ''}
            ${mistakes.length ? `<h3>${kind === 'check' ? 'Ошибки и пропуски' : 'Ещё повторить'}</h3><div class="mt-miss">${mistakes
              .slice(0, 12)
              .map((a) => `<span>${a.a} × ${a.b} = <b>${a.a * a.b}</b>${a.given !== null ? `<s>${esc(a.given)}</s>` : '<em>—</em>'}</span>`)
              .join('')}</div><p class="muted small">Эти примеры придут в тренировке дня.</p>` : ''}
            ${!ups.length && !mistakes.length ? '<h3>Идеально</h3><p class="muted">Все ответы верные. Звёзды горят ровно.</p>' : ''}
          </section>
        </div>
        <div class="actions">
          <button class="btn big" id="mt-again">Ещё раз <span class="mt-arrow">${ARROW()}</span></button>
          <a class="btn ghost big" href="#/table">К карте</a>
        </div>
      </div>`;
    const score = app.querySelector('#mt-score');
    IS.fx.countUp(score, right, 900);
    app.querySelector('#mt-again').addEventListener('click', again);
    igniteFresh(app.querySelector('.mt-map'), 700);
    if (pct >= 0.9 && n >= 5) IS.ui.later(() => IS.fx.confetti(), 450);
    window.scrollTo(0, 0);
  }

  // =====================================================================
  // Режимы
  // =====================================================================
  function daily(app) {
    const state = load();
    const set = buildDailySet(state, allFacts(numbersFor(state))).keys;
    const before = snapshot(state);
    IS.progress.remember('table', 'Тренировка дня');
    runSession(app, {
      kind: 'daily',
      label: 'Тренировка дня',
      questions: set.map(toQuestion),
      timer: 'soft',
      hints: true,
      state,
      quit: 'table',
      onAnswer: (q, ans) => {
        if (ans.retry) return null;
        const up = recordFact(state, q.key, ans);
        save(state);
        return up;
      },
      onFinish: (answers, ms) => {
        const first = answers.filter((a) => !a.retry);
        IS.progress.remember('table', `Тренировка дня · ${first.filter((a) => a.correct).length}/${first.length} верно`);
        result(app, { title: 'Тренировка дня завершена', answers, ms, before, state, kind: 'daily', again: () => IS.go('table/daily') });
      },
    });
  }

  function studyPage(app) {
    const state = load();
    const nums = numbersFor(state);
    const tables = nums.filter((n) => n >= 2);
    let table = Number(IS.query().get('n'));
    if (!tables.includes(table)) {
      // По умолчанию — самая слабая таблица из тех, что ещё не освоены.
      const avg = (n) => BASE.reduce((s, b) => s + levelOf(state, factKey(n, b)), 0);
      table = tables.slice().sort((x, y) => avg(x) - avg(y) || EASY_ORDER.indexOf(x) - EASY_ORDER.indexOf(y))[0];
    }

    const chip = (n) => {
      const lv = Math.min(...BASE.map((b) => levelOf(state, factKey(n, b))));
      return `<button class="chip mt-tchip${n === table ? ' on' : ''}" data-n="${n}" type="button" role="tab" aria-selected="${n === table}">${starIcon(lv)}× ${n}</button>`;
    };

    app.innerHTML = `
      <div class="wrap mt-page">
        ${BACK('#/table', 'Звёздная таблица')}
        <h1>Изучение</h1>
        <p class="lead">Выбери таблицу. Сначала разберись, как она устроена, потом отвечай сам. Таймера нет.</p>
        <div class="chips mt-tchips" role="tablist">${tables.map(chip).join('')}</div>
        <div id="mt-study"></div>
      </div>`;

    const box = app.querySelector('#mt-study');
    const draw = () => {
      const rule = ruleForTable(table);
      const rows = BASE.map((n, i) => {
        const v = table * n;
        const lv = levelOf(state, factKey(table, n));
        const val = table === 9 ? `<em class="t">${Math.floor(v / 10) || ''}</em><em class="o">${v % 10}</em>` : v;
        return `<li style="--i:${i}">${starIcon(lv)}<span>${table} × ${n}</span><span class="mt-eq">=</span><b>${val}</b></li>`;
      }).join('');
      box.innerHTML = `
        <div class="mt-study-grid">
          <section class="panel mt-rule">
            <span class="badge">Приём · ${esc(rule.title)}</span>
            <h2 class="mt-bigformula">${esc(rule.formula)}</h2>
            <p class="mt-rule-text">${esc(rule.text)}</p>
            <p class="muted small">Например: ${esc(rule.example)}</p>
            ${dotsHTML(hintFor(table, 7).array, true)}
            ${PATTERNS[table] ? `<div class="mt-pattern"><b>Заметь закономерность</b><p>${esc(PATTERNS[table])}</p></div>` : ''}
            <div class="start"><button class="btn big" id="mt-try">Попробовать самому <span class="mt-arrow">${ARROW()}</span></button><span class="hint small">10 вопросов · с подсказками</span></div>
          </section>
          <section class="panel mt-factlist">
            <div class="panel-title"><h3>Все примеры × ${table}</h3></div>
            <ol class="${table === 9 ? 'nine' : ''}">${rows}</ol>
          </section>
        </div>`;
      box.querySelector('#mt-try').addEventListener('click', () => practice(app, table));
    };
    draw();

    app.querySelectorAll('.mt-tchip').forEach((c) =>
      c.addEventListener('click', () => {
        table = Number(c.dataset.n);
        app.querySelectorAll('.mt-tchip').forEach((x) => {
          x.classList.toggle('on', x === c);
          x.setAttribute('aria-selected', String(x === c));
        });
        history.replaceState(null, '', `#/table/study?n=${table}`);
        box.classList.remove('mt-swap');
        void box.offsetWidth;
        box.classList.add('mt-swap');
        draw();
      }),
    );
  }

  function practice(app, table) {
    const state = load();
    const before = snapshot(state);
    const questions = shuffle(BASE).map((n) => (Math.random() < 0.5 ? { a: table, b: n } : { a: n, b: table })).map((q) => ({ ...q, key: factKey(q.a, q.b) }));
    IS.progress.remember('table', `Изучение · × ${table}`);
    window.scrollTo(0, 0);
    runSession(app, {
      kind: 'study',
      label: `Изучение · × ${table}`,
      questions,
      timer: 'none',
      hints: true,
      state,
      quit: `table/study?n=${table}`,
      onAnswer: (q, ans) => {
        if (ans.retry) return null;
        const up = recordFact(state, q.key, ans);
        save(state);
        return up;
      },
      onFinish: (answers, ms) => {
        const first = answers.filter((a) => !a.retry);
        IS.progress.remember('table', `Изучение × ${table} · ${first.filter((a) => a.correct).length}/${first.length} верно`);
        result(app, { title: `Таблица × ${table} пройдена`, answers, ms, before, state, kind: 'study', again: () => practice(app, table) });
      },
    });
  }

  function checkPage(app) {
    const state = load();
    const best = state.best.check;
    app.innerHTML = `
      <div class="wrap narrow mt-page">
        ${BACK('#/table', 'Звёздная таблица')}
        <section class="panel mt-intro">
          <span class="mt-intro-ico">${IS.icon('timer', 24)}</span>
          <h1>Проверка</h1>
          <p class="lead">${CHECK_COUNT} случайных примеров, на каждый — ${CHECK_SECONDS} секунд. Подсказок нет.</p>
          <ul class="mt-facts-row">
            <li><b>${CHECK_COUNT}</b><span>вопросов</span></li>
            <li><b>${CHECK_SECONDS} с</b><span>на ответ</span></li>
            <li><b>${best ? `${best.score}/${best.total}` : '—'}</b><span>рекорд</span></li>
          </ul>
          <p class="muted small">Не успел — без штрафа: пример просто вернётся в тренировку дня.</p>
          <div class="actions"><button class="btn big" id="mt-start">Начать <span class="mt-arrow">${ARROW()}</span></button></div>
        </section>
      </div>`;
    app.querySelector('#mt-start').addEventListener('click', () => runCheck(app));
    app.querySelector('#mt-start').focus();
  }

  function runCheck(app) {
    const state = load();
    const before = snapshot(state);
    const keys = shuffle(allFacts(numbersFor(state))).slice(0, CHECK_COUNT);
    IS.progress.remember('table', 'Проверка');
    countdown(app, 'Проверка · приготовься', () =>
      runSession(app, {
        kind: 'check',
        label: `Проверка · ${CHECK_SECONDS} с на ответ`,
        questions: keys.map(toQuestion),
        timer: 'hard',
        seconds: CHECK_SECONDS,
        hints: false,
        state,
        quit: 'table',
        onAnswer: (q, ans) => {
          const up = recordFact(state, q.key, ans);
          save(state);
          return up;
        },
        onFinish: (answers, ms) => {
          const ok = answers.filter((a) => a.correct).length;
          IS.progress.remember('table', `Проверка · ${ok}/${answers.length} верно`);
          result(app, { title: 'Проверка завершена', answers, ms, before, state, kind: 'check', again: () => runCheck(app) });
        },
      }),
    );
  }

  // =====================================================================
  // Контрольная от учителя
  // =====================================================================
  function notice(app, { icon, title, text, actions }) {
    app.innerHTML = `
      <div class="wrap narrow mt-page">
        ${BACK('#/table', 'Звёздная таблица')}
        <section class="panel mt-intro mt-notice">
          <span class="mt-intro-ico">${IS.icon(icon, 24)}</span>
          <h2>${title}</h2>
          <p class="lead">${text}</p>
          <div class="actions">${actions}</div>
        </section>
      </div>`;
  }

  function buildTestQuestions(test) {
    const tables = [...new Set((test.tables || []).map(Number).filter((n) => n >= 1 && n <= 12))];
    const pool = [];
    for (const a of tables) for (let b = 1; b <= 10; b++) pool.push({ a, b, key: factKey(a, b) });
    if (!pool.length) return [];
    const count = Math.max(1, Number(test.count) || 10);
    let out = [];
    while (out.length < count) {
      let part = shuffle(pool);
      if (out.length && part[0].key === out[out.length - 1].key && part.length > 1) part = [...part.slice(1), part[0]];
      out = out.concat(part);
    }
    return out.slice(0, count);
  }

  function testResultHTML(test, r, { fresh = false } = {}) {
    const pct = r.total ? r.score / r.total : 0;
    const rows = (r.answers || [])
      .map(
        (a, i) => `<li class="${a.ok ? 'ok' : 'miss'}" style="--i:${i}"><span>${a.a} × ${a.b}</span><b>${a.given ?? '—'}</b><em>${a.ok ? IS.icon('check', 16) : `${IS.icon('x', 16)}${a.a * a.b}`}</em><small>${IS.util.seconds(a.ms || 0)}</small></li>`,
      )
      .join('');
    return `
      <div class="result">
        ${starsHTML(starsFor(pct))}
        <p class="mt-result-title">${esc(test.title || 'Контрольная')}</p>
        <div class="big"><span id="mt-score">${fresh ? 0 : r.score}</span><small>/${r.total}</small></div>
        <h2 class="mt-result-head">${pct >= 0.9 ? 'Отлично' : pct >= 0.7 ? 'Хорошо' : pct >= 0.5 ? 'Неплохо — есть над чем поработать' : 'Нужно ещё потренироваться'}</h2>
        <p class="muted">${Math.round(pct * 100)}% верно · ${IS.util.date(r.at || Date.now(), true)}${fresh ? ' · результат отправлен учителю' : ''}</p>
      </div>
      <section class="panel mt-testlist"><div class="panel-title"><h3>Ответы</h3><span class="mt-meta">${r.score} из ${r.total}</span></div><ol>${rows}</ol></section>`;
  }

  function testPage(app, { id }) {
    const test = IS.tests.get(id);
    const me = IS.auth.current();
    if (!test) {
      return notice(app, { icon: 'telescope', title: 'Контрольная не найдена', text: 'Возможно, учитель её удалил. Проверь ссылку.', actions: '<a class="btn" href="#/table">К звёздной карте</a>' });
    }
    if (IS.auth.isGuest()) {
      return notice(app, {
        icon: 'lock',
        title: esc(test.title || 'Контрольная'),
        text: 'Контрольную можно пройти только после входа — так учитель увидит твой результат.',
        actions: `<a class="btn" href="#/login?next=${encodeURIComponent(`table/test/${id}`)}">Войти</a><a class="btn ghost" href="#/table">Пока потренируюсь</a>`,
      });
    }
    const teacherPreview = IS.auth.isTeacher();
    if (!(me.classIds || []).includes(test.classId) && !teacherPreview) {
      return notice(app, { icon: 'orbit', title: 'Это контрольная другого класса', text: 'Попроси у учителя код класса и вступи в него в профиле — тогда контрольная откроется.', actions: '<a class="btn" href="#/profile">В профиль</a><a class="btn ghost" href="#/table">К карте</a>' });
    }
    const prev = teacherPreview ? null : IS.tests.resultOf(id, me.id);
    if (prev && !test.retake) {
      app.innerHTML = `<div class="wrap narrow mt-page mt-result">${BACK('#/table', 'Звёздная таблица')}
        <p class="badge good mt-done-badge">${IS.icon('check', 14)}Контрольная уже пройдена</p>${testResultHTML(test, prev)}
        <div class="actions"><a class="btn" href="#/table">К звёздной карте</a></div></div>`;
      return;
    }
    if (!test.open && !teacherPreview) {
      return notice(app, { icon: 'lock', title: 'Контрольная закрыта', text: 'Учитель пока закрыл эту контрольную. Загляни позже.', actions: '<a class="btn" href="#/table">К карте</a>' });
    }
    const questions = buildTestQuestions(test);
    const secs = Number(test.seconds) || 0;
    app.innerHTML = `
      <div class="wrap narrow mt-page">
        ${BACK('#/table', 'Звёздная таблица')}
        <section class="panel mt-intro">
          <span class="badge">${IS.icon('file-pen-line', 14)}Контрольная от учителя${IS.classes.get(test.classId) ? ` · ${esc(IS.classes.get(test.classId).name)}` : ''}</span>
          <h1>${esc(test.title || 'Контрольная')}</h1>
          <p class="lead">Таблицы: ${esc((test.tables || []).join(', '))}. Подсказок не будет — отвечай сам.</p>
          <ul class="mt-facts-row">
            <li><b>${questions.length}</b><span>${plural(questions.length, ['вопрос', 'вопроса', 'вопросов'])}</span></li>
            <li><b>${secs ? `${secs} с` : '∞'}</b><span>на ответ</span></li>
            <li><b>${test.retake ? 'да' : 'нет'}</b><span>пересдача</span></li>
          </ul>
          ${prev ? `<p class="muted small">Прошлый результат: ${prev.score} из ${prev.total}. Засчитается последняя попытка.</p>` : ''}
          ${teacherPreview ? '<p class="badge">Режим учителя: результат не сохранится</p>' : ''}
          <div class="actions"><button class="btn big" id="mt-start" ${questions.length ? '' : 'disabled'}>Начать <span class="mt-arrow">${ARROW()}</span></button></div>
        </section>
      </div>`;
    app.querySelector('#mt-start').focus();
    app.querySelector('#mt-start').addEventListener('click', () => {
      const state = load();
      IS.progress.remember('table', `Контрольная · ${test.title || ''}`.trim());
      countdown(app, test.title || 'Контрольная', () =>
        runSession(app, {
          kind: 'test',
          label: test.title || 'Контрольная',
          questions,
          timer: secs ? 'hard' : 'none',
          seconds: secs,
          hints: false,
          state,
          quit: 'table',
          confirmQuit: 'Выйти из контрольной? Ответы не сохранятся.',
          onAnswer: (q, ans) => {
            const up = recordFact(state, q.key, ans);
            save(state);
            return up;
          },
          onFinish: (answers) => {
            const list = answers.map((a) => ({ a: a.a, b: a.b, given: a.given, ok: a.correct, ms: a.ms }));
            const score = list.filter((a) => a.ok).length;
            const r = teacherPreview
              ? { score, total: list.length, answers: list, at: Date.now() }
              : IS.tests.saveResult({ testId: test.id, userId: me.id, answers: list, score, total: list.length });
            IS.progress.remember('table', `Контрольная · ${score}/${list.length} верно`);
            app.innerHTML = `<div class="wrap narrow mt-page mt-result">${testResultHTML(test, r, { fresh: !teacherPreview })}
              <div class="actions"><a class="btn big" href="#/table">К звёздной карте</a><a class="btn ghost big" href="#/">В космос</a></div></div>`;
            IS.fx.countUp(app.querySelector('#mt-score'), score, 900);
            if (score / list.length >= 0.9) IS.ui.later(() => IS.fx.confetti(), 400);
            window.scrollTo(0, 0);
          },
        }),
      );
    });
  }

  // =====================================================================
  // Регистрация
  // =====================================================================
  IS.registerTrainer({
    id: 'table',
    title: 'Звёздная таблица',
    subject: 'math',
    glyph: '×',
    cls: 'violet',
    color: '#9d8cf0',
    tagline: 'Таблица умножения',
    summary(userId) {
      const s = IS.store.getFor(userId, 'table', {}) || {};
      const facts = s.facts || {};
      const sum = allFacts(BASE).reduce((acc, k) => acc + (facts[k]?.level || 0), 0);
      const lit = litCells(facts);
      return {
        pct: sum / (55 * 3),
        line: lit ? `${lit} ${plural(lit, ['звезда горит', 'звезды горят', 'звёзд горят'])}` : 'Таблица умножения',
      };
    },
    tags: [{ tag: '', label: 'Вся таблица' }, ...[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ tag: String(n), label: `Таблица на ${n}` }))],
  });

  IS.route('table', home);
  IS.route('table/daily', daily);
  IS.route('table/study', studyPage);
  IS.route('table/check', checkPage);
  IS.route('table/test/:id', testPage);
})();

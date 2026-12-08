/* Intellect School · Тренажёры — «Анзан» (ментальная арифметика).
 *
 * Числа по одному вспыхивают на экране, ученик складывает и вычитает их в уме и вводит ответ.
 * Логика перенесена из PlatformForStudents/trainers/anzan (TypeScript) на обычный JS:
 *   — генератор: промежуточная сумма никогда не уходит ниже нуля (как на абакусе);
 *     в режиме «только −» первое число — «запас», подобранный под вычитаемые;
 *   — расписание показа: отсчёт «На старт / Внимание / Марш», числа и короткие паузы между ними;
 *   — серия, итог серии, режим класса (2–10 игроков на одном экране).
 * Звуков и озвучки нет — так попросили.
 *
 * Маршруты: #/anzan — выбор уровня и режима, #/anzan/play — один ученик / серия, #/anzan/class — класс.
 */
(() => {
  'use strict';
  const IS = window.IS;
  const { esc, plural, clamp } = IS.util;

  // =====================================================================
  // Настройки
  // =====================================================================
  const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const LIMITS = {
    digits: { min: 1, max: 4 },
    count: { min: 2, max: 30 },
    intervalMs: { min: 100, max: 9900, step: 100 },
  };
  const MODES = [
    { id: 'plus', sign: '+', label: 'только +' },
    { id: 'minus', sign: '−', label: 'только −' },
    { id: 'mixed', sign: '±', label: '+ и −' },
  ];
  const modeOf = (id) => MODES.find((m) => m.id === id) || MODES[0];

  const PRESETS = [
    { id: 'novice', title: 'Новичок', icon: 'sprout', note: 'Первые шаги', s: { mode: 'plus', digitsPlus: 1, count: 5, intervalMs: 1200 } },
    { id: 'pupil', title: 'Ученик', icon: 'book-open', note: 'Плюс и минус', s: { mode: 'mixed', digitsPlus: 1, count: 6, intervalMs: 1000 } },
    { id: 'expert', title: 'Знаток', icon: 'brain', note: 'Двузначные', s: { mode: 'plus', digitsPlus: 2, count: 6, intervalMs: 1000 } },
    { id: 'master', title: 'Мастер', icon: 'gauge', note: 'Быстро и сложно', s: { mode: 'mixed', digitsPlus: 2, count: 8, intervalMs: 700 } },
    { id: 'custom', title: 'Свои', icon: 'sliders-horizontal', note: 'Настрой сам' },
  ];
  const presetOf = (id) => PRESETS.find((p) => p.id === id) || PRESETS[0];
  /** Иконка уровня (линейная, цвет от текста). */
  const presetIcon = (p, size = 14) => IS.icon(p.icon, size);

  const DEFAULT_CUSTOM = { mode: 'plus', digitsPlus: 1, digitsMinus: 1, split: false, allowed: ALL.slice(), count: 5, intervalMs: 1000 };

  function cleanInt(v, fallback, lo, hi) {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(Math.round(n), lo, hi) : fallback;
  }
  function cleanDigits(v) {
    if (!Array.isArray(v)) return ALL.slice();
    const d = [...new Set(v.filter((x) => Number.isInteger(x) && x >= 1 && x <= 9))].sort((a, b) => a - b);
    return d.length ? d : ALL.slice();
  }
  /** Любые настройки (например, сохранённые старой версией) → правильный вид. */
  function normSettings(raw) {
    const r = raw || {};
    const { digits, count, intervalMs } = LIMITS;
    const interval = cleanInt(r.intervalMs, DEFAULT_CUSTOM.intervalMs, intervalMs.min, intervalMs.max);
    const digitsPlus = cleanInt(r.digitsPlus, 1, digits.min, digits.max);
    return {
      mode: MODES.some((m) => m.id === r.mode) ? r.mode : 'plus',
      digitsPlus,
      digitsMinus: cleanInt(r.digitsMinus, digitsPlus, digits.min, digits.max),
      split: r.split === true,
      allowed: cleanDigits(r.allowed),
      count: cleanInt(r.count, DEFAULT_CUSTOM.count, count.min, count.max),
      intervalMs: clamp(Math.round(interval / intervalMs.step) * intervalMs.step, intervalMs.min, intervalMs.max),
    };
  }
  /** Разрядность вычитаемых: своя, только если включено «отдельно для + и −». */
  const minusDigits = (s) => (s.split ? s.digitsMinus : s.digitsPlus);

  const fmtInterval = (ms) =>
    `${(ms / 1000).toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} с`;
  const range = (d) => `${d === 1 ? 1 : 10 ** (d - 1)}–${10 ** d - 1}`;
  const countText = (n) => `${n} ${plural(n, ['число', 'числа', 'чисел'])}`;

  /** Короткие метки настроек: «5 чисел», «1–9», «только +», «1,2 с». */
  function pills(s) {
    let digits;
    if (s.mode === 'plus') digits = range(s.digitsPlus);
    else if (s.mode === 'minus') digits = range(minusDigits(s));
    else digits = s.split && s.digitsPlus !== s.digitsMinus ? `+${range(s.digitsPlus)} / −${range(s.digitsMinus)}` : range(s.digitsPlus);
    const out = [countText(s.count), digits, modeOf(s.mode).label, fmtInterval(s.intervalMs)];
    if (s.allowed.length < 9) out.push(`цифры ${s.allowed.join(',')}`);
    return out;
  }
  const describe = (s) => pills(s).join(' · ');

  // =====================================================================
  // Генератор примеров
  // =====================================================================
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  /** Число из `digits` цифр: первая — из разрешённых, остальные — из разрешённых или 0. */
  function randomNumber(digits, allowed) {
    const rest = [0, ...allowed];
    let text = String(pick(allowed));
    for (let i = 1; i < digits; i++) text += String(pick(rest));
    return Number(text);
  }
  const smallestNumber = (digits, allowed) => Math.min(...allowed) * 10 ** (digits - 1);
  const ATTEMPTS = 40;

  function subtrahend(s, limit) {
    const d = minusDigits(s);
    for (let i = 0; i < ATTEMPTS; i++) {
      const n = randomNumber(d, s.allowed);
      if (n <= limit) return n;
    }
    return smallestNumber(d, s.allowed);
  }

  function plusOnly(s) {
    return Array.from({ length: s.count }, () => randomNumber(s.digitsPlus, s.allowed));
  }
  /** Только «−»: сначала вычитаемые, потом «запас» = их сумма + ещё одно число. Ответ ≥ 0. */
  function minusOnly(s) {
    const d = minusDigits(s);
    const minus = Array.from({ length: s.count - 1 }, () => randomNumber(d, s.allowed));
    const rest = randomNumber(d, s.allowed);
    const start = minus.reduce((sum, n) => sum + n, rest);
    return [start, ...minus.map((n) => -n)];
  }
  /** «±»: первое прибавляется, дальше случайно, но промежуточная сумма не ниже нуля. */
  function mixed(s) {
    const first = randomNumber(s.digitsPlus, s.allowed);
    const numbers = [first];
    let sum = first;
    const minSub = smallestNumber(minusDigits(s), s.allowed);
    for (let i = 1; i < s.count; i++) {
      if (Math.random() < 0.5 && sum >= minSub) {
        const n = subtrahend(s, sum);
        numbers.push(-n);
        sum -= n;
      } else {
        const n = randomNumber(s.digitsPlus, s.allowed);
        numbers.push(n);
        sum += n;
      }
    }
    return numbers;
  }
  function generate(s) {
    const numbers = s.mode === 'plus' ? plusOnly(s) : s.mode === 'minus' ? minusOnly(s) : mixed(s);
    return { numbers, answer: numbers.reduce((a, n) => a + n, 0) };
  }
  function runningTotals(numbers) {
    let sum = 0;
    return numbers.map((n) => (sum += n));
  }
  const fmtNum = (n) => (n < 0 ? `−${Math.abs(n)}` : String(n));
  const chainText = (ex) => ex.numbers.map((n, i) => (i === 0 ? fmtNum(n) : n < 0 ? `−${-n}` : `+${n}`)).join('');
  const exampleLine = (ex) =>
    `${ex.numbers.map((n, i) => (i === 0 ? fmtNum(n) : n < 0 ? `− ${-n}` : `+ ${n}`)).join(' ')} = ${ex.answer}`;

  function parseAnswer(raw) {
    const text = String(raw || '').replace(/\s+/g, '').replace('−', '-');
    return /^-?\d+$/.test(text) ? Number(text) : null;
  }

  // =====================================================================
  // Расписание показа
  // =====================================================================
  const COUNTDOWN = ['На старт', 'Внимание', 'Марш'];
  const COUNTDOWN_STEP_MS = 900;
  /** Короткая пауза перед следующим числом: два одинаковых числа подряд видны как два. */
  const blankMs = (interval) => Math.min(150, Math.round(interval * 0.2));

  function buildTimeline(count, intervalMs, withCountdown = true) {
    const steps = [];
    let at = 0;
    if (withCountdown) {
      COUNTDOWN.forEach((text, k) => {
        steps.push({ at, show: 'countdown', text, k });
        at += COUNTDOWN_STEP_MS;
      });
    }
    const gap = blankMs(intervalMs);
    for (let index = 0; index < count; index++) {
      steps.push({ at, show: 'number', index });
      steps.push({ at: at + intervalMs - gap, show: 'blank' });
      at += intervalMs;
    }
    steps.push({ at, show: 'done' });
    return steps;
  }

  /** Запускает расписание на таймерах экрана. Возвращает «стоп». */
  function runTimeline(steps, handlers) {
    const t0 = performance.now();
    let next = 0, timer = null, alive = true;
    const tick = () => {
      if (!alive) return;
      const now = performance.now() - t0;
      // Догоняем все шаги, время которых наступило (если вкладка подвисла).
      while (alive && next < steps.length && steps[next].at <= now + 4) {
        const step = steps[next++];
        handlers[step.show](step);
      }
      const up = steps[next];
      if (alive && up) timer = IS.ui.later(tick, Math.max(0, up.at - (performance.now() - t0)));
    };
    tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }

  // =====================================================================
  // Итоги и время
  // =====================================================================
  function fmtDuration(ms) {
    const safe = Math.max(0, ms);
    if (safe < 10000) return `${(Math.round(safe / 100) / 10).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} с`;
    const sec = Math.round(safe / 1000);
    if (sec < 60) return `${sec} с`;
    return `${Math.floor(sec / 60)} мин ${String(sec % 60).padStart(2, '0')} с`;
  }
  const starsFor = (pct) => (pct >= 90 ? 3 : pct >= 70 ? 2 : pct >= 40 ? 1 : 0);

  // =====================================================================
  // Личное состояние
  // =====================================================================
  const PLAYERS = { min: 2, max: 10 };
  const HUES = [32, 265, 180, 340, 140, 210, 52, 295, 8, 165];
  const DEF_STATS = { solved: 0, correct: 0, bestStreak: 0, streak: 0, history: [] };

  function normLevel(raw) {
    if (!raw || typeof raw !== 'object') return null;
    return {
      mode: MODES.some((m) => m.id === raw.mode) ? raw.mode : 'plus',
      digits: cleanInt(raw.digits, 1, LIMITS.digits.min, LIMITS.digits.max),
    };
  }
  function load() {
    const raw = IS.store.get('anzan', {}) || {};
    const stats = { ...DEF_STATS, ...(raw.stats || {}) };
    stats.history = Array.isArray(stats.history) ? stats.history.slice(0, 8) : [];
    return {
      preset: PRESETS.some((p) => p.id === raw.preset) ? raw.preset : 'novice',
      custom: normSettings(raw.custom || DEFAULT_CUSTOM),
      mode: ['one', 'series', 'class'].includes(raw.mode) ? raw.mode : 'one',
      seriesLen: [5, 10, 20].includes(raw.seriesLen) ? raw.seriesLen : 10,
      players: cleanInt(raw.players, 3, PLAYERS.min, PLAYERS.max),
      names: Array.isArray(raw.names) ? raw.names.map((n) => String(n || '').slice(0, 20)) : [],
      levels: Array.isArray(raw.levels) ? raw.levels.map(normLevel) : [],
      stats,
    };
  }
  const save = (st) => IS.store.set('anzan', st);
  /** Настройки выбранного уровня. */
  function settingsOf(st) {
    if (st.preset === 'custom') return normSettings(st.custom);
    return normSettings({ ...DEFAULT_CUSTOM, ...presetOf(st.preset).s, allowed: ALL });
  }
  const withLevel = (base, lvl) =>
    lvl ? { ...base, mode: lvl.mode, digitsPlus: lvl.digits, digitsMinus: lvl.digits, split: false, allowed: ALL.slice() } : base;
  const levelText = (lvl) => (lvl ? `${modeOf(lvl.mode).sign} · ${range(lvl.digits)}` : 'как у всех');
  const playerName = (st, i) => (st.names[i] || '').trim() || `Игрок ${i + 1}`;

  // =====================================================================
  // Общие части экрана
  // =====================================================================
  const touchFirst = () => matchMedia('(pointer: coarse)').matches;
  const typing = (e) => !!e.target?.closest?.('input, textarea, select, [contenteditable="true"]');
  const modalOpen = () => !!document.querySelector('.modal-back');

  // ---------- Полный экран ----------
  const canFs = () => !!(document.fullscreenEnabled && document.documentElement.requestFullscreen);
  const fsButton = () =>
    canFs()
      ? `<button class="btn ghost sm az-fs-btn" id="az-fs" type="button" title="Клавиша F"><i class="az-fs-ico" aria-hidden="true"></i><span>На весь экран</span><span class="kbd">F</span></button>`
      : '';
  function fsToggle() {
    if (!canFs()) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  }
  function bindFullscreen(root) {
    const sync = () => {
      const on = !!document.fullscreenElement;
      document.body.classList.toggle('az-fs', on);
      const b = root.querySelector('#az-fs');
      if (b) {
        b.querySelector('span').textContent = on ? 'Обычный экран' : 'На весь экран';
        b.classList.toggle('on', on);
      }
    };
    root.querySelector('#az-fs')?.addEventListener('click', fsToggle);
    IS.ui.listen(document, 'fullscreenchange', sync);
    IS.ui.onLeave(() => document.body.classList.remove('az-fs'));
    sync();
  }

  // ---------- Быстрые кнопки «Чисел» и «Горит» ----------
  function quickHtml(s) {
    return `<div class="az-quick" id="az-quick">
      <div class="az-q"><span>Чисел</span><div class="stepper"><button type="button" data-q="count" data-d="-1" aria-label="Меньше чисел">−</button><b id="az-q-count">${s.count}</b><button type="button" data-q="count" data-d="1" aria-label="Больше чисел">+</button></div></div>
      <div class="az-q"><span>Горит</span><div class="stepper"><button type="button" data-q="intervalMs" data-d="-1" aria-label="Быстрее">−</button><b id="az-q-int">${fmtInterval(s.intervalMs)}</b><button type="button" data-q="intervalMs" data-d="1" aria-label="Медленнее">+</button></div></div>
    </div>`;
  }
  /** get() — текущие настройки, set(next) — сохранить. Возвращает setEnabled(bool). */
  function bindQuick(root, get, set) {
    const box = root.querySelector('#az-quick');
    const step = (key, dir) => {
      if (box.classList.contains('off')) return;
      const s = get();
      const st = key === 'count' ? 1 : LIMITS.intervalMs.step;
      const { min, max } = LIMITS[key];
      const value = clamp(s[key] + dir * st, min, max);
      if (value === s[key]) return;
      set({ ...s, [key]: value });
      const el = box.querySelector(key === 'count' ? '#az-q-count' : '#az-q-int');
      el.textContent = key === 'count' ? value : fmtInterval(value);
      el.classList.remove('az-bump');
      void el.offsetWidth;
      el.classList.add('az-bump');
    };
    box.querySelectorAll('[data-q]').forEach((b) => holdRepeat(b, () => step(b.dataset.q, Number(b.dataset.d))));
    return (on) => {
      box.classList.toggle('off', !on);
      box.querySelectorAll('button').forEach((b) => (b.disabled = !on));
    };
  }

  /** Кнопка, которая повторяет действие, пока её держат. Клавиатура — обычный click. */
  function holdRepeat(btn, fn) {
    let wait = null, rep = null;
    const stop = () => {
      clearTimeout(wait);
      clearInterval(rep);
      wait = rep = null;
    };
    btn.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      fn();
      stop();
      wait = IS.ui.later(() => (rep = IS.ui.every(fn, 75)), 420);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => btn.addEventListener(t, stop));
    btn.addEventListener('click', (e) => {
      if (e.detail === 0) fn();
    });
  }

  // ---------- Экранная клавиатура ----------
  const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '−', '0', '⌫'];
  function numpadHtml(ok = 'Проверить') {
    return `<div class="az-pad" role="group" aria-label="Клавиатура с цифрами">
      ${KEYS.map((k) => `<button type="button" class="az-key ${k === '⌫' || k === '−' ? 'soft' : ''}" data-key="${k}" aria-label="${k === '⌫' ? 'Стереть' : k === '−' ? 'Минус' : k}">${k === '⌫' ? IS.icon('delete', 24) : k}</button>`).join('')}
      <button type="button" class="az-key ok" data-key="ok">${esc(ok)}</button>
    </div>`;
  }
  function pressKey(value, key) {
    if (key === '⌫') return value.slice(0, -1);
    if (key === '−') return value.startsWith('−') ? value.slice(1) : `−${value}`;
    const digits = value.replace('−', '');
    if (digits.length >= 9) return value;
    if (digits === '0') return value.replace('0', key);
    return value + key;
  }
  function bindNumpad(root, target, onOk) {
    const pad = root.querySelector('.az-pad');
    if (!pad) return;
    // Фокус остаётся в поле, системная клавиатура не выскакивает.
    pad.addEventListener('pointerdown', (e) => e.preventDefault());
    pad.addEventListener('click', (e) => {
      const b = e.target.closest('[data-key]');
      if (!b) return;
      b.classList.remove('hit');
      void b.offsetWidth;
      b.classList.add('hit');
      if (b.dataset.key === 'ok') return onOk();
      const input = target();
      if (!input || input.readOnly) return;
      input.value = pressKey(input.value, b.dataset.key);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  // ---------- Вспышка числа ----------
  function flashHtml(n, k) {
    const t = fmtNum(n);
    return `<span class="az-halo ${n < 0 ? 'minus' : ''}"></span><span class="az-num ${n < 0 ? 'minus' : 'plus'} ${k % 2 ? 'alt' : ''}" style="--len:${t.length}">${t}</span>`;
  }
  const countdownHtml = (text, k) => `<span class="az-cd az-cd-${k}">${esc(text)}</span>`;

  // ---------- Окно «Сложность игрока» ----------
  function editLevel(name, base, current, onPick) {
    let lvl = current ? { ...current } : null;
    const html = `
      <p class="muted small">Скорость и количество чисел у всех общие — числа вспыхивают одновременно. А действие и разрядность можно сделать своими.</p>
      <div class="setting"><span>Сложность</span><div class="chips" id="az-l-same">
        <button type="button" class="chip" data-same="1">Как у всех</button><button type="button" class="chip" data-same="0">Своя</button></div></div>
      <div class="az-l-own">
        <div class="setting"><span>Действие</span><div class="chips" id="az-l-mode">
          ${MODES.map((m) => `<button type="button" class="chip az-sign" data-mode="${m.id}">${m.sign}<small>${m.label}</small></button>`).join('')}</div></div>
        <div class="setting"><span>Разрядность</span><div class="chips" id="az-l-dig">
          ${[1, 2, 3, 4].map((d) => `<button type="button" class="chip" data-dig="${d}">${d}<small>${range(d)}</small></button>`).join('')}</div></div>
      </div>
      <p class="az-l-sum" id="az-l-sum"></p>`;
    IS.ui.modal({
      title: `Сложность: ${name}`,
      html,
      actions: [
        { label: 'Отмена', kind: 'ghost' },
        { label: 'Готово', onClick: (close) => (onPick(lvl), close()) },
      ],
      onOpen(back) {
        const fromBase = () => ({ mode: base.mode, digits: base.digitsPlus });
        const sync = () => {
          back.querySelectorAll('[data-same]').forEach((b) => b.classList.toggle('on', (b.dataset.same === '1') === !lvl));
          back.querySelector('.az-l-own').classList.toggle('dim', !lvl);
          const eff = lvl || fromBase();
          back.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', !!lvl && b.dataset.mode === eff.mode));
          back.querySelectorAll('[data-dig]').forEach((b) => b.classList.toggle('on', !!lvl && Number(b.dataset.dig) === eff.digits));
          back.querySelector('#az-l-sum').textContent = lvl ? `Свои примеры: ${modeOf(lvl.mode).label}, числа ${range(lvl.digits)}` : `Как у всех: ${describe(base)}`;
        };
        back.querySelector('.modal-body').addEventListener('click', (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          if (b.dataset.same) lvl = b.dataset.same === '1' ? null : lvl || fromBase();
          if (b.dataset.mode) lvl = { ...(lvl || fromBase()), mode: b.dataset.mode };
          if (b.dataset.dig) lvl = { ...(lvl || fromBase()), digits: Number(b.dataset.dig) };
          sync();
        });
        sync();
      },
    });
  }

  // =====================================================================
  // Тренажёр
  // =====================================================================
  IS.registerTrainer({
    id: 'anzan',
    title: 'Анзан',
    subject: 'math',
    glyph: '+',
    cls: 'cyan',
    color: '#4fc4bd',
    tagline: 'Ментальная арифметика',
    summary(userId) {
      const st = IS.store.getFor(userId, 'anzan', {}) || {};
      const s = st.stats || {};
      return {
        pct: Math.min((s.correct || 0) / 100, 1),
        line: s.bestStreak ? `Лучшая серия: ${s.bestStreak}` : 'Счёт в уме',
      };
    },
    tags: [
      { tag: '', label: 'Любой уровень' },
      { tag: 'novice', label: 'Новичок' },
      { tag: 'pupil', label: 'Ученик' },
      { tag: 'expert', label: 'Знаток' },
      { tag: 'master', label: 'Мастер' },
      { tag: 'custom', label: 'Свои настройки' },
    ],
  });

  // =====================================================================
  // Страница: уровни, режим, свои настройки, статистика
  // =====================================================================
  IS.route('anzan', (app) => {
    const trainer = IS.trainer('anzan');
    const st = load();
    const commit = () => save(st);
    const today = IS.progress.sum('anzan', Date.now()).c;
    const acc = st.stats.solved ? Math.round((st.stats.correct / st.stats.solved) * 100) : 0;

    const levelCard = (p, i) => {
      const s = p.id === 'custom' ? normSettings(st.custom) : settingsOf({ ...st, preset: p.id });
      const done = IS.progress.sum(`anzan:${p.id}`).c;
      return `<button type="button" class="panel hover az-lvl ${st.preset === p.id ? 'on' : ''}" data-preset="${p.id}" style="--d:${i}">
        <span class="az-lvl-emoji">${presetIcon(p, 20)}</span>
        <b class="az-lvl-title">${esc(p.title)}</b>
        <span class="az-lvl-note">${esc(p.note)}</span>
        <span class="az-lvl-tags" data-tags="${p.id}">${pills(s).slice(0, 4).map((t) => `<i>${esc(t)}</i>`).join('')}</span>
        <span class="az-lvl-done">${done ? `${IS.star(12)} ${done} верно` : 'ещё не играли'}</span>
        <span class="az-lvl-check" aria-hidden="true">${IS.icon('check', 14)}</span>
      </button>`;
    };

    const hist = st.stats.history;
    app.innerHTML = `
      <div class="wrap az-page">
        <a class="back" href="#/">${IS.icon('arrow-left', 16)}Все тренажёры</a>
        <div class="trainer-head">
          ${IS.ui.planet(trainer, { size: 'md' })}
          <div>
            <h1>Анзан</h1>
            <p class="lead">Числа вспыхивают на экране одно за другим — считай в уме и назови сумму. Тренирует внимание, память и скорость счёта.</p>
          </div>
        </div>

        <section class="panel glow az-hero">
          <div class="az-hero-main">
            <div class="az-demo" aria-hidden="true"><div class="az-demo-screen" id="az-demo"></div><div class="az-demo-dots" id="az-demo-dots"></div></div>
            <div class="az-hero-info">
              <span class="label">Сейчас выбран уровень</span>
              <div class="az-hero-level"><span class="az-hero-emoji" id="az-h-emoji"></span><b id="az-h-title"></b></div>
              <div class="az-hero-pills" id="az-h-pills"></div>
            </div>
            <button class="btn big az-play-btn" id="az-play" type="button"><span class="az-play-ico">${IS.icon('play', 14)}</span><span id="az-play-text">Играть</span></button>
          </div>
          <div class="az-mode">
            <div class="tabs" id="az-tabs" role="tablist">
              <button type="button" data-mode="one">Один пример</button>
              <button type="button" data-mode="series">Серия</button>
              <button type="button" data-mode="class">Режим класса</button>
            </div>
            <div class="az-mode-extra" id="az-extra"></div>
          </div>
        </section>

        <div class="az-sec-title"><h2>Уровень</h2><span class="muted small">Выбери готовый или настрой свой</span></div>
        <div class="az-levels stagger" id="az-levels">${PRESETS.map(levelCard).join('')}</div>

        <details class="settings panel az-custom" id="az-custom" ${st.preset === 'custom' ? 'open' : ''}>
          <summary>Свои настройки</summary>
          <div class="az-custom-grid" id="az-custom-body"></div>
        </details>

        <div class="az-bottom">
          <section class="panel az-stats">
            <div class="panel-title"><h3>Моя статистика</h3><span class="az-today" title="Верных ответов сегодня">${IS.star(14)}<b>${today}</b> сегодня</span></div>
            <div class="az-tiles">
              <div class="az-tile-stat"><b data-count="${st.stats.solved}">0</b><span>${plural(st.stats.solved, ['пример решён', 'примера решено', 'примеров решено'])}</span></div>
              <div class="az-tile-stat"><b><span data-count="${acc}">0</span>%</b><span>точность</span><div class="bar good"><i data-width="${acc}%"></i></div></div>
              <div class="az-tile-stat"><b data-count="${st.stats.bestStreak}">0</b><span>лучшая серия подряд</span></div>
            </div>
            <h3 class="az-hist-title">Последние серии</h3>
            ${hist.length
              ? `<ul class="az-hist">${hist.map((h) => `<li><span class="az-hist-p">${presetIcon(presetOf(h.preset), 16)}${esc(presetOf(h.preset).title)}</span><span class="az-hist-s ${h.correct === h.len ? 'good' : ''}"><b>${h.correct}</b>/${h.len}</span><span class="muted">${fmtDuration(h.ms)}</span><span class="muted">${IS.util.date(h.at)}</span></li>`).join('')}</ul>`
              : '<p class="muted small az-hist-empty">Сыграй серию — здесь появятся результаты.</p>'}
          </section>
          <section class="panel az-how">
            <h3>Как играть</h3>
            <ol class="az-steps">
              <li><b>${IS.icon('eye')}</b><span><strong>Смотри</strong> — числа вспыхивают по одному в центре экрана.</span></li>
              <li><b>${IS.icon('brain')}</b><span><strong>Считай в уме</strong> — прибавляй и вычитай, ничего не записывая.</span></li>
              <li><b>${IS.icon('keyboard')}</b><span><strong>Введи сумму</strong> и нажми <span class="kbd">Enter</span>. Разбор покажет, где сбился счёт.</span></li>
            </ol>
            <p class="muted small">Во время игры: <span class="kbd">F</span> — на весь экран, <span class="kbd">Esc</span> — выйти.</p>
          </section>
        </div>
      </div>`;

    const $ = (sel) => app.querySelector(sel);

    // ---------- Герой: выбранный уровень и кнопка ----------
    function drawHero() {
      const p = presetOf(st.preset);
      const s = settingsOf(st);
      $('#az-h-emoji').innerHTML = presetIcon(p, 24);
      $('#az-h-title').textContent = p.id === 'custom' ? 'Свои настройки' : p.title;
      $('#az-h-pills').innerHTML = pills(s).map((t, i) => `<span class="badge" style="--d:${i}">${esc(t)}</span>`).join('');
      $('#az-play-text').textContent =
        st.mode === 'series' ? `Начать серию · ${st.seriesLen}` : st.mode === 'class' ? 'Начать игру класса' : 'Играть';
      app.querySelectorAll('.az-lvl').forEach((c) => c.classList.toggle('on', c.dataset.preset === st.preset));
      const tags = app.querySelector('[data-tags="custom"]');
      if (tags) tags.innerHTML = pills(normSettings(st.custom)).slice(0, 4).map((t) => `<i>${esc(t)}</i>`).join('');
      restartDemo();
    }

    // ---------- Режим ----------
    function drawMode() {
      app.querySelectorAll('#az-tabs [data-mode]').forEach((b) => {
        b.classList.toggle('on', b.dataset.mode === st.mode);
        b.setAttribute('aria-selected', b.dataset.mode === st.mode);
      });
      const extra = $('#az-extra');
      if (st.mode === 'one') {
        extra.innerHTML = `<p class="muted az-mode-note">Примеры идут один за другим, пока не остановишься. После каждого — разбор по шагам.</p>`;
      } else if (st.mode === 'series') {
        extra.innerHTML = `<div class="az-mode-row"><span class="label">Примеров в серии</span><div class="chips">${[5, 10, 20]
          .map((n) => `<button type="button" class="chip ${n === st.seriesLen ? 'on' : ''}" data-series="${n}">${n}</button>`)
          .join('')}</div></div>
          <p class="muted az-mode-note">В конце — итог: сколько верно, время всей серии и среднее время ответа.</p>`;
      } else {
        extra.innerHTML = `<div class="az-mode-row"><span class="label">Игроков</span><div class="chips">${Array.from({ length: PLAYERS.max - PLAYERS.min + 1 }, (_, i) => i + PLAYERS.min)
          .map((n) => `<button type="button" class="chip az-pc ${n === st.players ? 'on' : ''}" data-players="${n}">${n}</button>`)
          .join('')}</div></div>
          <p class="muted az-mode-note">Для урока с проектором: у каждого свой пример, числа вспыхивают у всех одновременно. ${IS.icon('settings', 14)} — своя сложность игрока.</p>
          <div class="az-names" id="az-names"></div>`;
        drawNames();
      }
      extra.classList.remove('az-swap');
      void extra.offsetWidth;
      extra.classList.add('az-swap');
      drawHero();
    }

    function drawNames() {
      const box = $('#az-names');
      if (!box) return;
      box.innerHTML = Array.from({ length: st.players }, (_, i) => {
        const lvl = st.levels[i] || null;
        return `<div class="az-name-row" style="--h:${HUES[i]};--d:${i}">
          <span class="az-ndot">${i + 1}</span>
          <input class="input az-name" data-i="${i}" maxlength="20" placeholder="Игрок ${i + 1}" value="${esc(st.names[i] || '')}" aria-label="Имя игрока ${i + 1}">
          <button type="button" class="az-nlvl ${lvl ? 'own' : ''}" data-level="${i}" title="Сложность игрока">${IS.icon('settings', 16)}<span>${esc(levelText(lvl))}</span></button>
        </div>`;
      }).join('');
    }

    // ---------- Свои настройки ----------
    function drawCustom() {
      const s = normSettings(st.custom);
      const digitChips = (key, value) =>
        [1, 2, 3, 4].map((d) => `<button type="button" class="chip ${d === value ? 'on' : ''}" data-dkey="${key}" data-d="${d}">${d}<small>${range(d)}</small></button>`).join('');
      const allOn = s.allowed.length === 9;
      $('#az-custom-body').innerHTML = `
        <div class="setting"><span>Действие</span><div class="chips">
          ${MODES.map((m) => `<button type="button" class="chip az-sign ${s.mode === m.id ? 'on' : ''}" data-cmode="${m.id}">${m.sign}<small>${m.label}</small></button>`).join('')}
        </div></div>
        <div class="setting">
          <span class="az-split-row">Разрядность
            <label class="switch az-split"><input type="checkbox" id="az-split" ${s.split ? 'checked' : ''}><i></i><em>отдельно для + и −</em></label>
          </span>
          ${s.split
            ? `<div class="az-dig-line"><b class="az-dsign plus">+</b><div class="chips">${digitChips('digitsPlus', s.digitsPlus)}</div></div>
               <div class="az-dig-line"><b class="az-dsign minus">−</b><div class="chips">${digitChips('digitsMinus', s.digitsMinus)}</div></div>`
            : `<div class="chips">${digitChips('digitsPlus', s.digitsPlus)}</div>`}
        </div>
        <div class="setting az-wide"><span>Цифры в числах <em class="muted">(0 добавляется сам, кроме первой цифры)</em></span><div class="chips az-digits">
          <button type="button" class="chip ${allOn ? 'on' : ''}" data-allow="all">все</button>
          ${ALL.map((d) => `<button type="button" class="chip az-dchip ${s.allowed.includes(d) && !allOn ? 'on' : ''} ${allOn ? 'soft' : ''}" data-allow="${d}">${d}</button>`).join('')}
        </div></div>
        <div class="setting"><span>Сколько чисел</span><div class="stepper"><button type="button" data-cstep="count" data-d="-1" aria-label="Меньше">−</button><b id="az-c-count">${s.count}</b><button type="button" data-cstep="count" data-d="1" aria-label="Больше">+</button></div></div>
        <div class="setting"><span>Сколько горит одно число</span><div class="stepper"><button type="button" data-cstep="intervalMs" data-d="-1" aria-label="Быстрее">−</button><b id="az-c-int">${fmtInterval(s.intervalMs)}</b><button type="button" data-cstep="intervalMs" data-d="1" aria-label="Медленнее">+</button></div></div>
        <p class="az-custom-sum az-wide"><span class="muted">Получится:</span> <b id="az-c-sum">${esc(describe(s))}</b></p>`;
      app.querySelectorAll('[data-cstep]').forEach((b) =>
        holdRepeat(b, () => {
          const key = b.dataset.cstep;
          const cur = normSettings(st.custom);
          const stp = key === 'count' ? 1 : LIMITS.intervalMs.step;
          const v = clamp(cur[key] + Number(b.dataset.d) * stp, LIMITS[key].min, LIMITS[key].max);
          if (v === cur[key]) return;
          setCustom({ [key]: v }, false);
          const el = $(key === 'count' ? '#az-c-count' : '#az-c-int');
          el.textContent = key === 'count' ? v : fmtInterval(v);
          el.classList.remove('az-bump');
          void el.offsetWidth;
          el.classList.add('az-bump');
        }),
      );
    }
    /** Изменение своих настроек сразу выбирает уровень «Свои». */
    function setCustom(patch, redraw = true) {
      st.custom = normSettings({ ...st.custom, ...patch });
      st.preset = 'custom';
      commit();
      if (redraw) drawCustom();
      else {
        const sum = $('#az-c-sum');
        if (sum) sum.textContent = describe(st.custom);
      }
      drawHero();
    }

    // ---------- Демо-экран в герое ----------
    let demoTimer = null;
    function restartDemo() {
      clearInterval(demoTimer);
      const screen = $('#az-demo'), dots = $('#az-demo-dots');
      const s = settingsOf(st);
      let ex = generate({ ...s, count: Math.min(s.count, 6) });
      let k = -1;
      const tick = () => {
        k++;
        if (k > ex.numbers.length) {
          ex = generate({ ...s, count: Math.min(s.count, 6) });
          k = 0;
        }
        dots.innerHTML = ex.numbers.map((_, i) => `<i class="${i < k + 1 && k < ex.numbers.length ? 'on' : ''}"></i>`).join('');
        screen.innerHTML = k < ex.numbers.length ? flashHtml(ex.numbers[k], k) : `<span class="az-num az-q" style="--len:1">?</span>`;
      };
      tick();
      demoTimer = IS.ui.every(tick, 1100);
    }

    // ---------- События ----------
    IS.ui.listen(app, 'click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.preset) {
        st.preset = b.dataset.preset;
        commit();
        drawHero();
        IS.fx.burstAt(b.querySelector('.az-lvl-emoji'), { count: 14, speed: 0.7 });
        if (st.preset === 'custom') {
          $('#az-custom').open = true;
          IS.ui.later(() => $('#az-custom').scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60);
        }
      } else if (b.dataset.mode && b.closest('#az-tabs')) {
        st.mode = b.dataset.mode;
        commit();
        drawMode();
      } else if (b.dataset.series) {
        st.seriesLen = Number(b.dataset.series);
        commit();
        drawMode();
      } else if (b.dataset.players) {
        st.players = Number(b.dataset.players);
        commit();
        app.querySelectorAll('[data-players]').forEach((c) => c.classList.toggle('on', c === b));
        drawNames();
      } else if (b.dataset.level) {
        const i = Number(b.dataset.level);
        editLevel(playerName(st, i), settingsOf(st), st.levels[i] || null, (lvl) => {
          st.levels[i] = lvl;
          commit();
          drawNames();
        });
      } else if (b.dataset.cmode) {
        setCustom({ mode: b.dataset.cmode });
      } else if (b.dataset.dkey) {
        setCustom({ [b.dataset.dkey]: Number(b.dataset.d) });
      } else if (b.dataset.allow) {
        let allowed = normSettings(st.custom).allowed;
        if (b.dataset.allow === 'all') allowed = ALL.slice();
        else {
          const d = Number(b.dataset.allow);
          // Из «все» нажатие оставляет только эту цифру; дальше — переключает.
          if (allowed.length === 9) allowed = [d];
          else allowed = allowed.includes(d) ? allowed.filter((x) => x !== d) : [...allowed, d];
        }
        setCustom({ allowed });
      } else if (b.id === 'az-play') {
        IS.go(st.mode === 'class' ? 'anzan/class' : 'anzan/play');
      }
    });
    IS.ui.listen(app, 'change', (e) => {
      if (e.target.id === 'az-split') setCustom({ split: e.target.checked, digitsMinus: normSettings(st.custom).digitsPlus });
    });
    IS.ui.listen(app, 'input', (e) => {
      if (!e.target.classList.contains('az-name')) return;
      st.names[Number(e.target.dataset.i)] = e.target.value.slice(0, 20);
      commit();
    });

    drawCustom();
    drawMode();
    app.querySelectorAll('[data-count]').forEach((el) => IS.fx.countUp(el, Number(el.dataset.count), 1100));
  });

  // =====================================================================
  // Один ученик / серия
  // =====================================================================
  IS.route('anzan/play', (app) => {
    let st = load();
    const preset = presetOf(st.preset);
    let settings = settingsOf(st);
    const series = st.mode === 'series' ? { len: st.seriesLen, answers: [], startedAt: performance.now() } : null;
    let phase = 'idle';
    let stopFlash = () => {};
    let current = null;
    let goNext = () => {};

    IS.progress.remember('anzan', `${preset.title} · ${series ? `серия ${series.len}` : 'один пример'}`);

    app.innerHTML = `
      <div class="game az-game">
        <div class="gtop az-gtop">
          <button class="quit" id="az-quit" type="button" aria-label="Выйти" title="Выйти (Esc)">${IS.icon('x')}</button>
          <span class="badge az-lvl-badge">${presetIcon(preset)}${esc(preset.id === 'custom' ? 'Свои' : preset.title)}</span>
          ${series
            ? `<div class="bar-progress"><i id="az-prog" style="width:0%"></i></div><span class="az-count" id="az-count">1 / ${series.len}</span>`
            : `<span class="az-spacer"></span><span class="badge az-streak" id="az-streak" title="Верных ответов подряд">${IS.icon('flame', 14)}подряд <b>${st.stats.streak}</b></span>`}
        </div>
        <div class="az-toolbar">
          ${quickHtml(settings)}
          <span class="az-spacer"></span>
          ${fsButton()}
        </div>
        <section class="panel glow az-stage" id="az-stage" aria-live="polite">
          <div class="az-screen" id="az-screen"></div>
          <div class="az-dots" id="az-dots"></div>
        </section>
      </div>`;

    const $ = (sel) => app.querySelector(sel);
    const screen = $('#az-screen');
    const stage = $('#az-stage');
    bindFullscreen(app);
    const setQuick = bindQuick(
      app,
      () => settings,
      (next) => {
        settings = next;
        // Свои настройки запоминаются; у готового уровня правка — только на эту игру.
        if (st.preset === 'custom') {
          st = load();
          st.custom = normSettings({ ...st.custom, count: next.count, intervalMs: next.intervalMs });
          save(st);
        }
      },
    );

    const show = (html, kind) => {
      screen.className = `az-screen is-${kind}`;
      screen.innerHTML = html;
    };
    const drawDots = (n, lit) => {
      $('#az-dots').innerHTML = n > 30 ? '' : Array.from({ length: n }, (_, i) => `<i class="${i < lit ? 'on' : ''}"></i>`).join('');
    };

    function play(example) {
      stopFlash();
      phase = 'flash';
      setQuick(false);
      stage.classList.remove('good', 'bad');
      const ex = example || generate(settings);
      current = ex;
      drawDots(ex.numbers.length, 0);
      let shown = 0;
      stopFlash = runTimeline(buildTimeline(ex.numbers.length, settings.intervalMs), {
        countdown: (s) => show(countdownHtml(s.text, s.k), 'countdown'),
        number: (s) => {
          show(flashHtml(ex.numbers[s.index], shown), 'number');
          shown++;
          drawDots(ex.numbers.length, shown);
        },
        blank: () => show('', 'blank'),
        done: () => ask(ex),
      });
    }

    function ask(ex) {
      phase = 'ask';
      setQuick(true);
      const touch = touchFirst();
      show(
        `<form class="az-ask" id="az-form" autocomplete="off">
          <p class="az-ask-title">Сколько получилось?</p>
          <input class="answer az-answer" id="az-input" inputmode="${touch ? 'none' : 'numeric'}" enterkeyhint="done" autocomplete="off" aria-label="Ответ" placeholder="?">
          ${touch ? numpadHtml('Проверить') : `<div class="actions"><button class="btn" type="submit">Проверить</button></div><p class="muted small az-hint">или нажми <span class="kbd">Enter</span></p>`}
        </form>`,
        'ask',
      );
      const form = $('#az-form');
      const input = $('#az-input');
      const askedAt = performance.now();
      input.focus();
      bindNumpad(form, () => input, () => form.requestSubmit());
      input.addEventListener('input', () => input.classList.remove('bad'));
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (phase !== 'ask') return;
        const given = parseAnswer(input.value);
        if (given === null) {
          IS.fx.shake(input);
          input.focus();
          return;
        }
        check(ex, given, input, performance.now() - askedAt);
      });
    }

    function check(ex, given, input, ms) {
      phase = 'checking';
      const correct = given === ex.answer;
      input.readOnly = true;
      input.classList.add(correct ? 'good' : 'bad');
      st = load();
      const s = st.stats;
      s.solved++;
      if (correct) s.correct++;
      s.streak = correct ? s.streak + 1 : 0;
      s.bestStreak = Math.max(s.bestStreak, s.streak);
      save(st);
      IS.progress.record('anzan', correct, { tags: [preset.id], item: chainText(ex), el: input });
      if (correct) IS.fx.burstAt(input, { count: 30, speed: 1.1, colors: ['#4fc4bd', '#4cc38a', '#eef0f5', '#f2b85b'] });
      else IS.fx.shake(input);
      stage.classList.add(correct ? 'good' : 'bad');
      const streakEl = $('#az-streak b');
      if (streakEl) {
        streakEl.textContent = s.streak;
        streakEl.parentElement.classList.remove('az-bump');
        void streakEl.offsetWidth;
        streakEl.parentElement.classList.add('az-bump');
      }
      if (series) {
        series.answers.push({ ex, given, correct, ms });
        $('#az-prog').style.width = `${(series.answers.length / series.len) * 100}%`;
      }
      IS.ui.later(() => result(ex, given, correct), correct ? 520 : 720);
    }

    function result(ex, given, correct) {
      phase = 'result';
      const totals = runningTotals(ex.numbers);
      const seriesDone = series && series.answers.length >= series.len;
      // Если ученик пропустил ровно одно число — подскажем, какое.
      const missed = correct ? -1 : ex.numbers.findIndex((n, i) => i > 0 && ex.answer - n === given);
      const nextText = seriesDone ? 'Итог серии' : series ? `Дальше · ${series.answers.length + 1} из ${series.len}` : 'Следующий';
      show(
        `<div class="az-res ${correct ? 'good' : 'bad'}">
          <div class="az-verdict">${correct ? `<i>${IS.icon('check')}</i> Верно` : `<i>${IS.icon('x')}</i> Неверно`}</div>
          <div class="az-res-num" id="az-res-num">${correct ? 0 : ex.answer}</div>
          ${correct ? `<p class="az-given muted">${s0(ex)}</p>` : `<p class="az-given">Твой ответ: <b class="az-wrong">${esc(fmtNum(given))}</b> · правильно <b>${ex.answer}</b></p>`}
          <details class="az-break" ${correct ? '' : 'open'}>
            <summary>Разбор примера по шагам</summary>
            <p class="az-line">${esc(exampleLine(ex))}</p>
            <ol class="az-chain">${ex.numbers
              .map((n, i) => `<li class="${n < 0 ? 'minus' : 'plus'} ${i === missed ? 'missed' : ''}" style="--i:${i}"><b>${i === 0 ? fmtNum(n) : n < 0 ? fmtNum(n) : `+${n}`}</b><em>${totals[i]}</em></li>`)
              .join('')}</ol>
            <p class="muted small">${missed > 0 ? `Похоже, потерялось число <b>${fmtNum(ex.numbers[missed])}</b> (шаг ${missed + 1}).` : 'Под каждым числом — сумма на этом шаге. Так видно, где сбился счёт.'}</p>
          </details>
          <div class="actions">
            <button class="btn" id="az-next" type="button">${nextText} <span class="kbd">Enter</span></button>
            ${series ? '' : `<button class="btn ghost" id="az-again" type="button">${IS.icon('rotate-ccw', 16)}Повторить этот же</button>`}
          </div>
        </div>`,
        'result',
      );
      $('#az-dots').innerHTML = '';
      const num = $('#az-res-num');
      if (correct) {
        IS.fx.countUp(num, ex.answer, Math.min(900, 300 + ex.answer));
        IS.ui.later(() => IS.fx.burstAt(num, { count: 22, speed: 0.9 }), 250);
      }
      goNext = () => (seriesDone ? summary() : play());
      $('#az-next').addEventListener('click', () => goNext());
      $('#az-again')?.addEventListener('click', () => play(current));
      $('#az-next').focus({ preventScroll: true });
    }
    // Короткая подсказка под верным ответом.
    const s0 = (ex) => `${countText(ex.numbers.length)} за ${fmtInterval(settings.intervalMs)} каждое`;

    function summary() {
      phase = 'summary';
      stopFlash();
      const total = series.answers.length;
      const correct = series.answers.filter((a) => a.correct).length;
      const pct = total ? Math.round((correct / total) * 100) : 0;
      const totalMs = performance.now() - series.startedAt;
      const avg = total ? series.answers.reduce((a, x) => a + x.ms, 0) / total : 0;
      const stars = starsFor(pct);
      st = load();
      st.stats.history = [{ at: Date.now(), preset: preset.id, len: total, correct, ms: Math.round(totalMs) }, ...st.stats.history].slice(0, 8);
      save(st);
      IS.progress.remember('anzan', `${preset.title} · серия ${total} · ${correct} верно`);
      const title = pct === 100 ? 'Без единой ошибки' : pct >= 70 ? 'Отличная серия' : pct >= 40 ? 'Хорошо, есть куда расти' : 'Попробуй уровень полегче';
      app.innerHTML = `
        <div class="game az-game az-summary">
          <div class="gtop"><button class="quit" id="az-quit" type="button" aria-label="Выйти">${IS.icon('x')}</button><span class="az-spacer"></span><span class="badge">${presetIcon(preset)}${esc(preset.title)} · серия ${total}</span></div>
          <section class="panel glow result az-sum-card">
            <div class="result-stars">${[0, 1, 2].map((i) => `<span class="${i < stars ? '' : 'off'}">${IS.star(40)}</span>`).join('')}</div>
            <p class="az-sum-title">${title}</p>
            <div class="big"><span id="az-sum-c">0</span><small>/${total}</small></div>
            <p class="muted">верных ответов</p>
            <div class="az-tiles az-sum-tiles stagger">
              <div class="az-tile-stat"><b>${pct}%</b><span>точность</span><div class="bar good"><i data-width="${pct}%"></i></div></div>
              <div class="az-tile-stat"><b>${fmtDuration(totalMs)}</b><span>вся серия</span></div>
              <div class="az-tile-stat"><b>${fmtDuration(avg)}</b><span>в среднем на ответ</span></div>
            </div>
            <ol class="list az-sum-list stagger">
              ${series.answers
                .map(
                  (a, i) => `<li class="${a.correct ? 'good' : 'bad'}">
                    <i class="az-mark">${IS.icon(a.correct ? 'check' : 'x', 14)}</i>
                    <span class="az-sum-line"><em>${i + 1}.</em> ${esc(exampleLine(a.ex))}</span>
                    <span class="az-sum-given">${a.correct ? '' : `ответ ${esc(fmtNum(a.given))}`}</span>
                    <span class="az-sum-time">${fmtDuration(a.ms)}</span>
                  </li>`,
                )
                .join('')}
            </ol>
            <div class="actions">
              <button class="btn big" id="az-again-series" type="button">Ещё серия <span class="kbd">Enter</span></button>
              <a class="btn ghost" href="#/anzan">К уровням</a>
            </div>
          </section>
        </div>`;
      IS.ui.animateIn(app);
      IS.fx.countUp($('#az-sum-c'), correct, 900);
      $('#az-quit').addEventListener('click', () => IS.go('anzan'));
      $('#az-again-series').addEventListener('click', () => IS.render());
      $('#az-again-series').focus({ preventScroll: true });
      window.scrollTo({ top: 0 });
      if (correct === total && total > 0) IS.ui.later(() => IS.fx.confetti(), 350);
      else if (stars) IS.ui.later(() => IS.fx.burstAt(app.querySelector('.result-stars'), { count: 30 }), 500);
    }

    $('#az-quit').addEventListener('click', () => IS.go('anzan'));
    IS.ui.listen(document, 'keydown', (e) => {
      if (modalOpen()) return;
      if (e.key === 'Escape') return IS.go('anzan');
      if (['f', 'F', 'а', 'А'].includes(e.key) && !typing(e) && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        return fsToggle();
      }
      if (e.key === 'Enter' && !typing(e) && !e.target.closest?.('button, a, summary')) {
        if (phase === 'result') {
          e.preventDefault();
          goNext();
        } else if (phase === 'summary') {
          e.preventDefault();
          IS.render();
        }
      }
    });
    IS.ui.onLeave(() => stopFlash());
    play();
  });

  // =====================================================================
  // Режим класса
  // =====================================================================
  IS.route('anzan/class', (app) => {
    const st = load();
    let settings = settingsOf(st);
    const n = st.players;
    const levels = Array.from({ length: n }, (_, i) => st.levels[i] || null);
    let players = Array.from({ length: n }, (_, i) => ({ i, name: playerName(st, i), points: 0, correct: 0, streak: 0, best: 0 }));
    let examples = [];
    let confirmed = [];
    let phase = 'ready';
    let round = 0;
    let stopFlash = () => {};
    let autoReveal = null;
    let lastFocused = null;
    const touch = touchFirst();
    const preset = presetOf(st.preset);

    const cols = n <= 3 ? n : n === 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : 5;
    app.innerHTML = `
      <div class="az-class">
        <div class="az-cbar">
          <button class="quit" id="az-quit" type="button" aria-label="Выйти" title="Выйти (Esc)">${IS.icon('x')}</button>
          <div class="az-ctitle"><b>Режим класса</b><span class="badge" id="az-round">Раунд 0</span><span class="badge">${presetIcon(preset)}${esc(preset.id === 'custom' ? 'Свои' : preset.title)}</span></div>
          <span class="az-spacer"></span>
          ${quickHtml(settings)}
          ${fsButton()}
        </div>
        <div class="az-arena ${n >= 7 ? 'many' : ''}" id="az-arena" style="--cols:${cols};--cols-md:${Math.min(cols, 3)};--cols-sm:${Math.min(cols, 2)}">
          ${players
            .map(
              (p) => `<section class="az-tile" data-i="${p.i}" style="--h:${HUES[p.i]};--d:${p.i}">
                <header class="az-thead">
                  <span class="az-ndot">${p.i + 1}</span>
                  <b class="az-tname">${esc(p.name)}</b>
                  <button class="az-tlvl" type="button" data-level="${p.i}"></button>
                  <span class="az-tpts"><b>0</b><small>очк.</small></span>
                </header>
                <div class="az-tscreen is-idle"><span class="az-tready">Готов?</span></div>
              </section>`,
            )
            .join('')}
        </div>
        <div class="az-cpad" id="az-cpad" hidden>${numpadHtml('Готово')}</div>
        <div class="actions az-cactions">
          <button class="btn ghost" id="az-reveal" type="button" disabled>Показать ответы</button>
          <button class="btn big" id="az-start" type="button">Старт <span class="kbd">Пробел</span></button>
          <button class="btn ghost" id="az-finish" type="button">Закончить</button>
        </div>
        <p class="muted small az-chint">Пробел — старт. После показа каждый вписывает ответ и жмёт <span class="kbd">Enter</span> — «принято». Когда ответят все, ответы откроются сами. За верный ответ +10 очков.</p>
        <section class="panel az-board">
          <div class="panel-title"><h3>Таблица мест</h3><span class="muted small">+10 за верный ответ</span></div>
          <ol class="az-rows" id="az-rows"></ol>
        </section>
      </div>`;

    const $ = (sel) => app.querySelector(sel);
    const tiles = [...app.querySelectorAll('.az-tile')];
    const screens = tiles.map((t) => t.querySelector('.az-tscreen'));
    const startBtn = $('#az-start');
    const revealBtn = $('#az-reveal');
    const pad = $('#az-cpad');
    bindFullscreen(app);
    const setQuick = bindQuick(app, () => settings, (next) => (settings = next));

    const placesOf = (list) => list.map((p) => 1 + list.filter((o) => o.points > p.points).length);

    function drawHeads() {
      const between = phase === 'ready' || phase === 'reveal';
      tiles.forEach((tile, i) => {
        const lvl = levels[i];
        const b = tile.querySelector('.az-tlvl');
        b.innerHTML = lvl ? `${IS.icon('settings', 14)}${esc(modeOf(lvl.mode).sign)}${lvl.digits}` : IS.icon('settings', 14);
        b.title = lvl ? `Своя сложность: ${levelText(lvl)}` : 'Сложность как у всех';
        b.classList.toggle('own', !!lvl);
        b.disabled = !between;
      });
    }

    function drawBoard(animate) {
      const rows = $('#az-rows');
      const before = new Map([...rows.children].map((li) => [li.dataset.i, li.getBoundingClientRect().top]));
      const pl = placesOf(players);
      const max = Math.max(10, ...players.map((p) => p.points));
      const sorted = players.slice().sort((a, b) => b.points - a.points || a.i - b.i);
      sorted.forEach((p) => {
        let li = rows.querySelector(`[data-i="${p.i}"]`);
        if (!li) {
          li = document.createElement('li');
          li.dataset.i = p.i;
          li.style.setProperty('--h', HUES[p.i]);
          li.innerHTML = `<span class="az-place"></span><span class="az-ndot">${p.i + 1}</span><b class="az-rname">${esc(p.name)}</b><span class="az-rbar"><i></i></span><span class="az-rpts"></span>`;
        }
        const place = pl[p.i];
        li.querySelector('.az-place').textContent = p.points ? place : '–';
        li.querySelector('.az-rbar i').style.width = `${(p.points / max) * 100}%`;
        li.querySelector('.az-rpts').innerHTML = `<b>${p.points}</b> <small>${p.streak > 1 ? `${IS.icon('flame', 12)}${p.streak}` : ''}</small>`;
        li.classList.toggle('lead', p.points > 0 && place === 1);
        rows.appendChild(li);
      });
      if (!animate) return;
      sorted.forEach((p) => {
        const li = rows.querySelector(`[data-i="${p.i}"]`);
        const was = before.get(String(p.i));
        if (was === undefined) return;
        const dy = was - li.getBoundingClientRect().top;
        if (Math.abs(dy) < 1) return;
        li.animate(
          [{ transform: `translateY(${dy}px)`, zIndex: dy > 0 ? 2 : 1 }, { transform: 'translateY(0)', zIndex: dy > 0 ? 2 : 1 }],
          { duration: 750, easing: 'cubic-bezier(0.34, 1.3, 0.64, 1)' },
        );
        if (dy > 0) {
          li.classList.remove('up');
          void li.offsetWidth;
          li.classList.add('up');
        }
      });
    }

    function setPhase(next) {
      phase = next;
      startBtn.disabled = next === 'running' || next === 'answer';
      revealBtn.disabled = next !== 'answer';
      startBtn.innerHTML = round === 0 ? 'Старт <span class="kbd">Пробел</span>' : 'Следующий раунд <span class="kbd">Пробел</span>';
      setQuick(next === 'ready' || next === 'reveal');
      pad.hidden = !(touch && next === 'answer');
      app.querySelector('.az-class').classList.toggle('is-running', next === 'running');
      drawHeads();
    }

    const showAll = (html, kind) =>
      screens.forEach((s, i) => {
        s.className = `az-tscreen is-${kind}`;
        s.innerHTML = html(i);
      });

    function start() {
      if (phase === 'running' || phase === 'answer') return;
      round++;
      const rb = $('#az-round');
      rb.textContent = `Раунд ${round}`;
      rb.classList.remove('az-bump');
      void rb.offsetWidth;
      rb.classList.add('az-bump');
      examples = players.map((_, i) => generate(withLevel(settings, levels[i])));
      confirmed = players.map(() => false);
      tiles.forEach((t) => t.classList.remove('good', 'bad', 'locked'));
      setPhase('running');
      let shown = 0;
      stopFlash = runTimeline(buildTimeline(settings.count, settings.intervalMs), {
        countdown: (s) => showAll(() => countdownHtml(s.text, s.k), 'countdown'),
        number: (s) => {
          const k = shown++;
          showAll((i) => flashHtml(examples[i].numbers[s.index], k), 'number');
        },
        blank: () => showAll(() => '', 'blank'),
        done: askAnswers,
      });
    }

    const inputs = () => [...app.querySelectorAll('.az-tinput')];

    function confirm(i) {
      const input = inputs()[i];
      if (!input || phase !== 'answer') return;
      if (parseAnswer(input.value) === null) {
        IS.fx.shake(input);
        return input.focus();
      }
      confirmed[i] = true;
      input.readOnly = true;
      tiles[i].classList.add('locked');
      const nextInput = inputs().find((o, k) => !confirmed[k] && o !== input);
      if (nextInput) nextInput.focus();
      else input.blur();
      if (confirmed.every(Boolean)) {
        clearTimeout(autoReveal);
        autoReveal = IS.ui.later(reveal, 700);
      }
    }
    function unlock(i) {
      const input = inputs()[i];
      if (!input || phase !== 'answer' || !confirmed[i]) return;
      clearTimeout(autoReveal);
      confirmed[i] = false;
      input.readOnly = false;
      tiles[i].classList.remove('locked');
      input.focus();
    }

    function askAnswers() {
      showAll(
        (i) => `<input class="az-tinput" inputmode="${touch ? 'none' : 'numeric'}" enterkeyhint="done" autocomplete="off" placeholder="Ответ" aria-label="Ответ: ${esc(players[i].name)}">
          <span class="az-tok" aria-hidden="true">${IS.icon('check', 14)}принято</span>`,
        'answer',
      );
      inputs().forEach((input, i) => {
        input.addEventListener('focus', () => (lastFocused = input));
        input.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          confirm(i);
        });
        input.addEventListener('click', () => unlock(i));
      });
      setPhase('answer');
      inputs()[0]?.focus();
    }

    function reveal() {
      if (phase !== 'answer') return;
      clearTimeout(autoReveal);
      const values = inputs().map((x) => x.value);
      const verdicts = examples.map((ex, i) => {
        const given = parseAnswer(values[i]);
        return { given, correct: given === ex.answer };
      });
      players = players.map((p, i) =>
        verdicts[i].correct
          ? { ...p, points: p.points + 10, correct: p.correct + 1, streak: p.streak + 1, best: Math.max(p.best, p.streak + 1) }
          : { ...p, streak: 0 },
      );
      screens.forEach((s, i) => {
        const ex = examples[i], v = verdicts[i];
        tiles[i].classList.remove('locked');
        tiles[i].classList.add(v.correct ? 'good' : 'bad');
        s.className = 'az-tscreen is-result';
        s.innerHTML = `
          <p class="az-tverdict">${v.correct ? `${IS.icon('check', 16)}Верно` : v.given === null ? 'Нет ответа' : `${IS.icon('x', 16)}Ответ ${esc(fmtNum(v.given))}`}</p>
          <p class="az-tanswer">${ex.answer}</p>
          <p class="az-texample">${esc(exampleLine(ex))}</p>
          ${v.correct ? '<span class="az-plus10">+10</span>' : ''}`;
        const pts = tiles[i].querySelector('.az-tpts b');
        pts.dataset.from = pts.textContent;
        IS.fx.countUp(pts, players[i].points, 700);
      });
      setPhase('reveal');
      verdicts.forEach((v, i) => v.correct && IS.ui.later(() => IS.fx.burstAt(tiles[i].querySelector('.az-tanswer'), { count: 16, speed: 0.8 }), 120 + i * 60));
      IS.ui.later(() => drawBoard(true), 450);
      startBtn.focus({ preventScroll: true });
    }

    function finish() {
      stopFlash();
      clearTimeout(autoReveal);
      if (round === 0) return IS.go('anzan');
      phase = 'final';
      const pl = placesOf(players);
      const sorted = players.slice().sort((a, b) => b.points - a.points || a.i - b.i);
      const winners = sorted.filter((p) => pl[p.i] === 1 && p.points > 0);
      const podium = [sorted[1], sorted[0], sorted[2]].filter(Boolean);
      app.innerHTML = `
        <div class="wrap az-final">
          <div class="gtop"><button class="quit" id="az-quit" type="button" aria-label="Выйти">${IS.icon('x')}</button><span class="az-spacer"></span><span class="badge">Режим класса · ${round} ${plural(round, ['раунд', 'раунда', 'раундов'])}</span></div>
          <section class="panel glow result az-final-card">
            <p class="label">Итог игры</p>
            ${winners.length
              ? `<div class="az-crown">${IS.icon('crown', 48)}</div><h1 class="az-winner"><span class="gold-text">${winners.map((w) => esc(w.name)).join(', ')}</span></h1>
                 <p class="lead">${winners.length > 1 ? 'Делят первое место' : 'Победитель'} · ${winners[0].points} очков</p>`
              : `<div class="az-crown">${IS.icon('handshake', 48)}</div><h1 class="az-winner">Ничья</h1><p class="lead">Никто не набрал очков — попробуйте уровень полегче</p>`}
            <div class="az-podium">
              ${podium
                .map((p) => {
                  const place = pl[p.i];
                  return `<div class="az-pod az-pod-${sorted.indexOf(p) + 1}" style="--h:${HUES[p.i]}">
                    <span class="az-pod-name">${esc(p.name)}</span>
                    <span class="az-pod-pts">${p.points}</span>
                    <div class="az-pod-col"><b>${p.points ? place : '–'}</b></div>
                  </div>`;
                })
                .join('')}
            </div>
            <ol class="list az-final-list stagger">
              ${sorted
                .map(
                  (p) => `<li style="--h:${HUES[p.i]}"><span class="az-place">${p.points ? pl[p.i] : '–'}</span><b class="az-rname">${esc(p.name)}</b><span class="muted">${p.correct} из ${round} верно${p.best > 1 ? ` · ${IS.icon('flame', 14)}${p.best} подряд` : ''}</span><span class="az-rpts"><b>${p.points}</b> очк.</span></li>`,
                )
                .join('')}
            </ol>
            <div class="actions">
              <button class="btn big" id="az-again" type="button">Ещё игра</button>
              <a class="btn ghost" href="#/anzan">К тренажёру</a>
            </div>
          </section>
        </div>`;
      $('#az-quit').addEventListener('click', () => IS.go('anzan'));
      $('#az-again').addEventListener('click', () => IS.render());
      window.scrollTo({ top: 0 });
      if (winners.length) IS.ui.later(() => IS.fx.confetti(), 300);
    }

    bindNumpad(pad, () => lastFocused, () => {
      const i = lastFocused ? inputs().indexOf(lastFocused) : -1;
      if (i >= 0) confirm(i);
    });

    $('#az-arena').addEventListener('click', (e) => {
      const b = e.target.closest('[data-level]');
      if (!b || b.disabled) return;
      const i = Number(b.dataset.level);
      editLevel(players[i].name, settings, levels[i], (lvl) => {
        levels[i] = lvl;
        const saved = load();
        saved.levels[i] = lvl;
        save(saved);
        drawHeads();
      });
    });
    $('#az-quit').addEventListener('click', () => IS.go('anzan'));
    startBtn.addEventListener('click', start);
    revealBtn.addEventListener('click', reveal);
    $('#az-finish').addEventListener('click', finish);
    IS.ui.listen(document, 'keydown', (e) => {
      if (modalOpen() || phase === 'final') {
        if (phase === 'final' && e.key === 'Escape' && !modalOpen()) IS.go('anzan');
        return;
      }
      if (e.key === 'Escape') return IS.go('anzan');
      if (typing(e)) return;
      if (['f', 'F', 'а', 'А'].includes(e.key) && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        return fsToggle();
      }
      if (e.key === ' ' && !e.target.closest?.('button, a')) {
        e.preventDefault();
        start();
      }
    });
    IS.ui.onLeave(() => stopFlash());
    setPhase('ready');
    drawBoard(false);
  });
})();

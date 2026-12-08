/* Intellect School · Тренажёры — общие страницы и детали кабинетов.
 *
 *   IS.kit       — куски разметки, которыми пользуются кабинеты ученика и учителя
 *   #/           — гость: стартовая страница; ученик и учитель: свой кабинет (js/student.js, js/teacher.js)
 *   #/cabinet, #/login, #/register (главная — js/hub.js, #/settings — js/settings.js, #/rating и #/help — js/extra.js)
 */
(() => {
  'use strict';
  const IS = window.IS;
  const { esc, plural, count, date } = IS.util;
  const STARS = ['звезда', 'звезды', 'звёзд'];

  // =====================================================================
  // Ранги и награды ученика
  // =====================================================================
  const RANKS = [
    { at: 0, title: 'Новичок', ic: 'sprout' },
    { at: 50, title: 'Пилот', ic: 'satellite' },
    { at: 200, title: 'Штурман', ic: 'compass' },
    { at: 500, title: 'Капитан', ic: 'rocket' },
    { at: 1000, title: 'Командор', ic: 'medal' },
    { at: 2500, title: 'Легенда галактики', ic: 'crown' },
  ].map((r) => ({ ...r, icon: IS.icon(r.ic, 16) }));
  function rankOf(stars) {
    let i = 0;
    while (i + 1 < RANKS.length && stars >= RANKS[i + 1].at) i++;
    const cur = RANKS[i], next = RANKS[i + 1];
    return { ...cur, level: i + 1, next, toNext: next ? next.at - stars : 0, ratio: next ? (stars - cur.at) / (next.at - cur.at) : 1 };
  }

  function maxStreak(p) {
    const days = Object.keys(p.days).filter((k) => p.days[k].t).sort();
    let best = 0, run = 0, prev = null;
    for (const k of days) {
      const d = new Date(k);
      run = prev && (d - prev) / 864e5 === 1 ? run + 1 : 1;
      best = Math.max(best, run);
      prev = d;
    }
    return best;
  }

  /** Награды считаются из прогресса: [{ id, icon, title, desc, cur, target, done }] */
  function achievements(userId) {
    const p = IS.progress.getFor(userId);
    const s = IS.progress.statsFor(userId);
    const sum = (k) => IS.progress.sumFor(userId, k).c;
    const pctOf = (id) => IS.trainer(id)?.summary(userId).pct || 0;
    const bestDay = Math.max(0, ...Object.values(p.days).map((d) => d.stars || 0));
    const weekAnswers = s.week.reduce((n, d) => n + (p.days[d.key]?.t || 0), 0);
    const tests = IS.db.get('testResults', []).filter((r) => r.userId === userId);
    const user = IS.auth.user(userId);
    const doneTasks = user
      ? IS.assignments.all().filter((a) => (user.classIds || []).includes(a.classId) && IS.assignments.progress(a, userId).complete).length
      : 0;
    const triedAll = ['spelling', 'table', 'anzan'].every((id) => IS.progress.sumFor(userId, id).t > 0);
    const list = [
      ['first', IS.star(20), 'Первая звезда', 'Ответь верно в любом тренажёре', s.totalStars, 1],
      ['goal', IS.icon('target'), 'Цель дня', 'Набери 20 звёзд за один день', bestDay, 20],
      ['streak3', IS.icon('flame'), 'Три дня подряд', 'Занимайся 3 дня без пропусков', maxStreak(p), 3],
      ['streak7', IS.icon('milestone'), 'Неделя огня', 'Занимайся 7 дней без пропусков', maxStreak(p), 7],
      ['stars100', IS.icon('telescope'), 'Звездочёт', 'Собери 100 звёзд', s.totalStars, 100],
      ['stars500', IS.icon('orbit'), 'Млечный путь', 'Собери 500 звёзд', s.totalStars, 500],
      ['planets', IS.icon('compass'), 'Исследователь', 'Позанимайся во всех трёх тренажёрах', triedAll ? 1 : 0, 1],
      ['words', IS.icon('spell-check'), 'Знаток слов', '200 верных слов в Spelling Bee', sum('spelling'), 200],
      ['table', IS.icon('grid-3x3'), 'Пол-неба', 'Зажги половину «Звёздной таблицы»', Math.round(pctOf('table') * 100), 50],
      ['anzan', IS.icon('zap'), 'Молния', '100 верных примеров в Анзане', sum('anzan'), 100],
      ['sniper', IS.icon('crosshair'), 'Снайпер', '90% верных за неделю (от 50 ответов)', weekAnswers >= 50 ? s.weekAccuracy || 0 : 0, 90],
      ['task', IS.icon('pin'), 'Исполнитель', 'Выполни задание учителя', doneTasks, 1],
      ['test', IS.icon('trophy'), 'Отличник', 'Напиши контрольную на 100%', tests.some((r) => r.score === r.total) ? 1 : 0, 1],
    ];
    return list.map(([id, icon, title, desc, cur, target]) => ({ id, icon, title, desc, cur: Math.min(cur, target), target, done: cur >= target }));
  }

  // =====================================================================
  // Куски разметки
  // =====================================================================
  const weekHtml = (week) =>
    `<div class="week">${week
      .map((d) => `<div class="wday ${d.done ? 'done' : ''} ${d.today ? 'today' : ''}">${d.label}<i title="${count(d.stars, STARS)}">${d.done ? IS.star(16) : ''}</i></div>`)
      .join('')}</div>`;

  /** Плитка-показатель: подпись и число. Без иконок — число говорит само. */
  function statTile(value, label, _icon, tone = '') {
    return `<div class="panel stat-tile hover ${tone}"><span class="st-label">${label}</span><b data-count="${value ?? ''}">${value ?? '—'}</b></div>`;
  }
  function runCountUps(root) {
    root.querySelectorAll('[data-count]').forEach((el) => {
      const n = Number(el.dataset.count);
      if (el.dataset.count !== '' && Number.isFinite(n)) {
        el.dataset.from = 0;
        el.textContent = '0';
        IS.fx.countUp(el, n);
      }
    });
  }

  /** Тепловая карта занятий за N недель (как у GitHub). */
  function heatmap(userIds, weeks = 16) {
    const ids = [].concat(userIds);
    const ps = ids.map((id) => IS.progress.getFor(id));
    const end = new Date();
    const start = new Date(end);
    start.setDate(end.getDate() - ((end.getDay() + 6) % 7) - (weeks - 1) * 7);
    let cells = '';
    let max = 1;
    const vals = [];
    for (let i = 0; i < weeks * 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const k = IS.util.dayKey(d);
      const v = ps.reduce((n, p) => n + (p.days[k]?.stars || 0), 0);
      vals.push({ d, k, v, future: d > end });
      max = Math.max(max, v);
    }
    for (const x of vals) {
      const lvl = x.future ? -1 : x.v === 0 ? 0 : Math.ceil((x.v / max) * 4);
      cells += `<i class="hm l${lvl}" title="${date(x.d)}: ${count(x.v, STARS)}" style="--i:${vals.indexOf(x)}"></i>`;
    }
    return `<div class="heatmap-wrap"><div class="hm-days"><span>Пн</span><span></span><span>Ср</span><span></span><span>Пт</span><span></span><span>Вс</span></div><div class="heatmap" style="--w:${weeks}">${cells}</div></div>
      <div class="hm-legend"><span class="muted small">Меньше</span><i class="hm l0"></i><i class="hm l1"></i><i class="hm l2"></i><i class="hm l3"></i><i class="hm l4"></i><span class="muted small">Больше</span></div>`;
  }

  /** Столбики звёзд по дням. */
  function dayChart(userIds, days = 14) {
    const ids = [].concat(userIds);
    const ps = ids.map((id) => IS.progress.getFor(id));
    const goal = IS.progress.GOAL * Math.max(1, ids.length);
    const list = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const k = IS.util.dayKey(d);
      list.push({ d, k, v: ps.reduce((n, p) => n + (p.days[k]?.stars || 0), 0) });
    }
    const max = Math.max(ids.length === 1 ? goal : 1, ...list.map((x) => x.v));
    return `<div class="chart" style="grid-template-columns:repeat(${days},1fr)">${list
      .map(
        (x, i) => `<div class="chart-col ${x.k === IS.util.today() ? 'today' : ''}" title="${date(x.d)}: ${count(x.v, STARS)}">
          <i style="--h:${(x.v / max) * 100}%;--i:${i}" class="${ids.length === 1 && x.v >= IS.progress.GOAL ? 'goal' : ''}"></i></div>`,
      )
      .join('')}</div>
      <div class="chart-labels" style="grid-template-columns:repeat(${days},1fr)">${list.map((x, i) => `<span>${i % 2 === days % 2 ? '' : x.d.getDate()}</span>`).join('')}</div>`;
  }

  /** Карточка тренажёра с двумя кнопками — выбор всегда за учеником. */
  function trainerCard(t, userId) {
    const s = t.summary(userId);
    const tot = IS.progress.sumFor(userId, t.id);
    const today = IS.progress.getFor(userId).days[IS.util.today()]?.by?.[t.id] || [0, 0];
    return `<div class="panel hover trainer-tile" style="--c:${t.color}">
      <div class="tt-top">${IS.ui.planet(t, { size: 'md', pct: s.pct })}
        <div><span class="badge">${t.subject === 'english' ? 'Английский' : 'Математика'}</span><h2>${esc(t.title)}</h2><p class="muted">${esc(t.tagline || '')}</p></div></div>
      <div class="tt-stats">
        <div><b>${Math.round(s.pct * 100)}%</b><span>пройдено</span></div>
        <div><b>${today[0]}</b><span>сегодня верно</span></div>
        <div><b>${tot.t ? Math.round((tot.c / tot.t) * 100) + '%' : '—'}</b><span>точность</span></div>
      </div>
      <p class="tt-line">${esc(s.line)}</p>
      <div class="row"><a class="btn" href="#/${t.id}">Открыть</a></div>
    </div>`;
  }

  function assignmentCard(a) {
    const t = IS.trainer(a.trainer);
    const tagLabel = t?.tags?.find((x) => x.tag === (a.tag || ''))?.label || '';
    const overdue = a.due && !a.complete && a.due < IS.util.today();
    return `<a class="panel hover assign ${a.complete ? 'done' : ''}" href="#/${a.trainer}" data-spark>
      ${t ? IS.ui.planet(t, { size: 'sm', ring: false }) : ''}
      <div class="assign-body">
        <div class="row between"><b>${esc(a.title || (t ? t.title : 'Задание'))}</b>
          ${a.complete ? '<span class="badge good">Готово</span>' : a.due ? `<span class="badge ${overdue ? 'bad' : ''}">${overdue ? 'Просрочено' : 'до ' + date(a.due)}</span>` : ''}</div>
        <span class="muted small">${esc(IS.classes.get(a.classId)?.name || '')} · ${esc(t?.title || '')}${tagLabel ? ' · ' + esc(tagLabel) : ''}</span>
        <div class="bar ${a.complete ? 'good' : ''}"><i data-width="${Math.round(a.ratio * 100)}%"></i></div>
        <span class="small muted"><span class="mono">${a.done} из ${a.target}</span> верных ответов</span>
      </div>
    </a>`;
  }

  function badgeHtml(b) {
    return `<div class="award ${b.done ? 'done' : ''}" title="${esc(b.desc)}">
      <span class="aw-icon">${b.icon}</span>
      <b>${esc(b.title)}</b>
      <span class="muted small">${esc(b.desc)}</span>
      ${b.done ? '<span class="badge good">Получено</span>' : `<div class="bar"><i data-width="${Math.round((b.cur / b.target) * 100)}%"></i></div><span class="muted small mono">${b.cur} / ${b.target}</span>`}
    </div>`;
  }

  /**
   * Каркас кабинета: слева меню, справа содержимое.
   * shell(app, { nav: [{ id, href, icon, label, count }], active, side: 'html над меню', html })
   */
  function shell(app, { nav, active, side = '', html }) {
    app.innerHTML = `
      <div class="cab">
        <aside class="cab-side">
          ${side}
          <nav class="cab-nav">${nav
            .map((n) => `<a href="${n.href}" class="${n.id === active ? 'on' : ''}"><i>${IS.icon.has(n.icon) ? IS.icon(n.icon) : n.icon}</i><span>${esc(n.label)}</span>${n.count ? `<em>${n.count}</em>` : ''}</a>`)
            .join('')}</nav>
        </aside>
        <div class="cab-main">
          <nav class="cab-chips">${nav.map((n) => `<a href="${n.href}" class="chip ${n.id === active ? 'on' : ''}">${esc(n.label)}${n.count ? ` <small>${n.count}</small>` : ''}</a>`).join('')}</nav>
          <div class="cab-body stagger">${html}</div>
        </div>
      </div>`;
    runCountUps(app);
    return app.querySelector('.cab-body');
  }

  IS.kit = { RANKS, rankOf, maxStreak, achievements, weekHtml, statTile, runCountUps, heatmap, dayChart, trainerCard, assignmentCard, badgeHtml, shell, STARS };

  // =====================================================================
  // Гость: стартовая страница с космосом
  // =====================================================================
  function starMap(userId) {
    const planets = IS.trainers
      .map((t) => {
        const s = t.summary(userId);
        return `<a class="orbit-planet" href="#/${t.id}" style="--c:${t.color}">
          ${IS.ui.planet(t, { size: 'lg', pct: s.pct })}
          <div class="op-name"><b>${esc(t.title)}</b><span>${esc(s.line)}</span></div>
        </a>`;
      })
      .join('');
    return `<div class="orbit-map"><div class="orbit-line" aria-hidden="true"></div>${planets}
      <div class="orbit-planet soon" aria-hidden="true"><div class="pl pl-md"><div class="pl-ball soon"><span class="pl-glyph">?</span></div></div><div class="op-name"><b>Скоро</b><span>новая планета</span></div></div></div>`;
  }

  // Кабинет: у ученика и учителя свой (js/student.js, js/teacher.js).
  IS.route('cabinet', (app) => {
    const me = IS.auth.current();
    if (IS.auth.isTeacher()) return IS.teacherHome(app, me);
    IS.studentHome(app, me);
  }, { auth: 'user', tab: 'cabinet' });

  // =====================================================================
  // Вход и регистрация
  // =====================================================================
  function authShell(app, mode) {
    const next = IS.query().get('next') || '';
    app.innerHTML = `
      <section class="auth-page">
        <div class="auth-art" aria-hidden="true">
          <div class="auth-orbit"><span></span><span></span><span></span></div>
          ${IS.trainers.map((t, i) => `<div class="auth-pl auth-pl-${i}">${IS.ui.planet(t, { size: 'md', ring: false })}</div>`).join('')}
        </div>
        <div class="panel glow auth-card">
          <div class="tabs auth-tabs">
            <a href="#/login${next ? '?next=' + encodeURIComponent(next) : ''}" class="${mode === 'login' ? 'on' : ''}">Вход</a>
            <a href="#/register${next ? '?next=' + encodeURIComponent(next) : ''}" class="${mode === 'register' ? 'on' : ''}">Регистрация</a>
          </div>
          <div id="auth-body"></div>
        </div>
      </section>`;
    return { body: app.querySelector('#auth-body'), next };
  }

  IS.route('login', (app) => {
    if (!IS.auth.isGuest()) return IS.go('');
    const { body, next } = authShell(app, 'login');
    body.innerHTML = `
      <h2>Вход</h2>
      <p class="muted">Логин и пароль, которые ты придумал при регистрации</p>
      <form class="form" id="f" autocomplete="on" style="margin-top:20px">
        <label class="field"><span>Логин</span><input class="input" name="login" autocomplete="username" required></label>
        <label class="field"><span>Пароль</span><input class="input" name="password" type="password" autocomplete="current-password" required></label>
        <div class="form-error" id="err"></div>
        <button class="btn block big" type="submit">Войти</button>
      </form>
      <p class="muted small center" style="margin-top:16px">Нет аккаунта? <a class="link" href="#/register">Регистрация</a></p>`;
    body.querySelector('#f').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        const u = await IS.auth.login(f.get('login'), f.get('password'));
        IS.fx.burstAt(e.target.querySelector('.btn'), { count: 40, speed: 1.6 });
        IS.ui.toast(`Вы вошли как ${u.name.split(' ')[0]}`, 'good');
        IS.go(next || '');
      } catch (err) {
        body.querySelector('#err').textContent = err.message;
        IS.fx.shake(e.target);
      }
    });
  });

  IS.route('register', (app) => {
    if (!IS.auth.isGuest()) return IS.go('');
    const { body, next } = authShell(app, 'register');
    let role = 'student';
    const draw = () => {
      body.innerHTML = `
        <h2>Регистрация</h2>
        <p class="muted">Кто ты</p>
        <div class="role-pick">
          <button type="button" class="role-card ${role === 'student' ? 'on' : ''}" data-role="student" data-spark><span>${IS.icon('user-round', 22)}</span><b>Ученик</b><small>Тренируюсь и зажигаю звёзды</small></button>
          <button type="button" class="role-card ${role !== 'student' ? 'on' : ''}" data-role="teacher" data-spark><span>${IS.icon('graduation-cap', 22)}</span><b>Учитель</b><small>Веду классы и смотрю отчёты</small></button>
        </div>
        <form class="form" id="f" autocomplete="on">
          <label class="field"><span>Имя и фамилия</span><input class="input" name="name" autocomplete="name" placeholder="${role === 'student' ? 'Айдана Садыкова' : 'Гульнара Асановна'}" required></label>
          <div class="grid2">
            <label class="field"><span>Логин</span><input class="input" name="login" autocomplete="username" placeholder="латиницей, от 3 букв" required></label>
            <label class="field"><span>Пароль</span><input class="input" name="password" type="password" autocomplete="new-password" placeholder="от 6 символов" required></label>
          </div>
          ${role === 'student'
            ? '<label class="field"><span>Код класса <span class="muted">— можно ввести позже в настройках</span></span><input class="input code-input" name="classCode" placeholder="например, K7QX2M" maxlength="8"></label>'
            : `<label class="field"><span>Должность</span><select class="input select" name="role"><option value="teacher">Учитель / классный руководитель</option><option value="headTeacher">Завуч — видит все классы</option></select></label>
               <p class="muted small">После регистрации создайте класс — сайт выдаст код, который вы дадите ученикам.</p>`}
          <div class="form-error" id="err"></div>
          <button class="btn block big" type="submit">Создать аккаунт</button>
        </form>
        <p class="muted small center" style="margin-top:16px">Аккаунт хранится на сервере — входи с любого компьютера или телефона</p>`;
      body.querySelectorAll('[data-role]').forEach((b) =>
        b.addEventListener('click', () => {
          role = b.dataset.role;
          draw();
          IS.fx.burstAt(body.querySelector(`[data-role="${b.dataset.role}"]`), { count: 18 });
        }),
      );
      body.querySelector('#f').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        try {
          const u = await IS.auth.register({
            role: role === 'student' ? 'student' : f.get('role') || 'teacher',
            name: f.get('name'),
            login: f.get('login'),
            password: f.get('password'),
            classCode: f.get('classCode'),
          });
          IS.fx.confetti();
          IS.ui.toast(`Аккаунт создан: ${u.name.split(' ')[0]}`, 'good');
          IS.go(next || '');
        } catch (err) {
          body.querySelector('#err').textContent = err.message;
          IS.fx.shake(e.target);
        }
      });
    };
    draw();
  });

  IS.route('profile', () => IS.go('settings'));
})();

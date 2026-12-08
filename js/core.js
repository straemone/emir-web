/* Intellect School · Тренажёры — ядро.
 *
 * Обычные <script> без сборки: сайт открывается и двойным щелчком по index.html.
 * Всё лежит в одном глобальном объекте window.IS:
 *
 *   IS.util      мелкие помощники (esc, plural, shuffle…)
 *   IS.db        данные сайта (аккаунты, классы, задания, контрольные, прогресс);
 *                копия лежит в localStorage, а у вошедших — ещё и на сервере (js/cloud.js)
 *   IS.auth      регистрация, вход, роли и права (can)
 *   IS.store     личное хранилище текущего пользователя
 *   IS.progress  звёзды, цель дня, серия, статистика тренажёров
 *   IS.classes / IS.assignments / IS.tests — работа учителя
 *   IS.ui        таймеры экрана, всплывающие окна, кольца прогресса, планеты
 *   IS.route / IS.go — маршруты (#/путь)
 *   IS.registerTrainer — каждый тренажёр сообщает о себе сам
 *
 * Сервер — Supabase (js/cloud.js): вход по логину и паролю, данные учеников и учителей
 * сохраняются в базе и доступны с любого устройства. Гость занимается без сервера,
 * его прогресс хранится только в этом браузере.
 */
(() => {
  'use strict';

  const IS = (window.IS = window.IS || {});
  const bus = new EventTarget();
  IS.on = (type, fn) => bus.addEventListener(type, (e) => fn(e.detail));
  IS.emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));

  // =====================================================================
  // Помощники
  // =====================================================================
  const util = (IS.util = {
    esc: (s) =>
      String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
    rand: (a, b) => a + Math.floor(Math.random() * (b - a + 1)),
    pick: (arr) => arr[Math.floor(Math.random() * arr.length)],
    shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
    /** plural(5, ['звезда', 'звезды', 'звёзд']) → «звёзд» */
    plural(n, [one, few, many]) {
      const m10 = Math.abs(n) % 10, m100 = Math.abs(n) % 100;
      if (m10 === 1 && m100 !== 11) return one;
      if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
      return many;
    },
    /** count(5, [...]) → «5 звёзд» */
    count: (n, forms) => `${util.fmt(n)} ${util.plural(n, forms)}`,
    fmt: (n) => Number(n).toLocaleString('ru-RU'),
    pct: (part, whole) => (whole ? Math.round((part / whole) * 100) : 0),
    clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
    dayKey: (d = new Date()) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    today: () => util.dayKey(new Date()),
    /** «4 дек» / «4 дек, 14:05» */
    date(ts, withTime = false) {
      const d = new Date(ts);
      const s = d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '');
      return withTime ? `${s}, ${d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}` : s;
    },
    seconds: (ms) => `${(ms / 1000).toFixed(1).replace('.', ',')} с`,
    id: (prefix = '') => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    initials: (name) =>
      String(name || '?')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('') || '?',
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    /** Скачивание CSV, который открывается в Excel (разделитель «;», BOM для кириллицы). */
    downloadCsv(name, rows) {
      const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
      const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    },
  });

  // =====================================================================
  // Хранилище: localStorage + сервер (IS.cloud)
  // =====================================================================
  const PREFIX = 'isc:';
  IS.db = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(PREFIX + key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch {
        return fallback;
      }
    },
    /** Записать значение. opts.local — только в браузер, без отправки на сервер. */
    set(key, value, opts = {}) {
      const prev = opts.local ? undefined : IS.db.get(key, undefined);
      try {
        localStorage.setItem(PREFIX + key, JSON.stringify(value));
      } catch {
        // Хранилище недоступно (приватный режим) — данные просто не сохранятся.
      }
      if (!opts.local) IS.cloud?.onSet(key, prev, value);
    },
    remove(key) {
      try {
        localStorage.removeItem(PREFIX + key);
      } catch {
        /* ничего */
      }
    },
    /** Все ключи хранилища (без префикса). */
    keys() {
      try {
        return Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).map((k) => k.slice(PREFIX.length));
      } catch {
        return [];
      }
    },
    /** Изменить значение функцией: IS.db.update('users', (list) => [...list, user], []) */
    update(key, fn, fallback) {
      const next = fn(IS.db.get(key, fallback));
      IS.db.set(key, next);
      return next;
    },
  };

  // =====================================================================
  // Роли и права (как в googlakk/PlatformForStudents, docs/rbac.md)
  // =====================================================================
  const ROLES = {
    guest: { title: 'Гость' },
    student: { title: 'Ученик' },
    teacher: { title: 'Учитель' },
    headTeacher: { title: 'Завуч' },
    admin: { title: 'Администратор' },
  };
  const PERMISSIONS = [
    'trainer:practice',
    'test:take',
    'test:conduct',
    'report:view',
    'report:export',
    'class:manage',
    'assignment:manage',
    'user:manage',
  ];
  const ROLE_PERMISSIONS = {
    guest: { 'trainer:practice': 'all' },
    student: { 'trainer:practice': 'all', 'test:take': 'all' },
    teacher: {
      'trainer:practice': 'all',
      'test:conduct': 'own',
      'report:view': 'own',
      'report:export': 'own',
      'class:manage': 'own',
      'assignment:manage': 'own',
    },
    headTeacher: {
      'trainer:practice': 'all',
      'test:conduct': 'all',
      'report:view': 'all',
      'report:export': 'all',
      'class:manage': 'all',
      'assignment:manage': 'all',
    },
    admin: Object.fromEntries(PERMISSIONS.map((p) => [p, 'all'])),
  };

  // =====================================================================
  // Аккаунты (вход и пароли — на сервере Supabase, см. js/cloud.js)
  // =====================================================================
  const GUEST = { id: 'guest', role: 'guest', name: 'Гость', login: '', classIds: [] };
  const SESSION = 'me';
  const MIN_PASSWORD = 6;

  const users = () => IS.db.get('users', []);
  const saveUsers = (list) => IS.db.set('users', list);
  /** Публичная часть пользователя. */
  const pub = (u) => (u ? { id: u.id, role: u.role, name: u.name, login: u.login, classIds: u.classIds || [], createdAt: u.createdAt, avatar: u.avatar } : null);

  let current = null;
  function loadSession() {
    const id = IS.db.get(SESSION, null);
    const u = id && users().find((x) => x.id === id);
    current = u ? withOwnClasses(pub(u)) : GUEST;
  }
  /** У учителя «свои» классы — те, что он создал. */
  function withOwnClasses(u) {
    if (u && (u.role === 'teacher' || u.role === 'headTeacher')) {
      u.classIds = IS.db.get('classes', []).filter((c) => c.ownerId === u.id).map((c) => c.id);
    }
    return u;
  }
  const cloud = () => {
    if (!IS.cloud?.ready()) throw new Error('Нет связи с сервером. Проверь интернет и обнови страницу.');
    return IS.cloud;
  };
  const checkLogin = (login) => {
    if (!/^[a-z0-9._-]{3,24}$/.test(login)) throw new Error('Логин: 3–24 латинские буквы или цифры');
  };

  IS.auth = {
    ROLES,
    MIN_PASSWORD,
    roleTitle: (role) => ROLES[role]?.title || 'Гость',
    current: () => current || (loadSession(), current),
    isGuest: () => IS.auth.current().role === 'guest',
    isTeacher: () => ['teacher', 'headTeacher', 'admin'].includes(IS.auth.current().role),
    users: () => users().map(pub),
    user: (id) => pub(users().find((u) => u.id === id)),

    /** Можно ли пользователю действие: can(user, 'report:view', { classId }) */
    can(user, permission, resource = {}) {
      if (!user) return false;
      const scope = ROLE_PERMISSIONS[user.role]?.[permission];
      if (!scope) return false;
      if (scope === 'all' || resource.classId === undefined) return true;
      return (user.classIds || []).includes(resource.classId);
    },

    /**
     * Регистрация. role: 'student' | 'teacher' | 'headTeacher'.
     * Ученик может сразу указать код класса.
     */
    async register({ role, name, login, password, classCode }) {
      name = String(name || '').trim().replace(/\s+/g, ' ');
      login = String(login || '').trim().toLowerCase();
      if (!['student', 'teacher', 'headTeacher'].includes(role)) throw new Error('Выбери, кто ты: ученик или учитель');
      if (name.length < 2) throw new Error('Напиши имя');
      checkLogin(login);
      if (String(password || '').length < MIN_PASSWORD) throw new Error(`Пароль — не короче ${MIN_PASSWORD} символов`);
      const c = cloud();
      let classIds = [];
      if (role === 'student' && String(classCode || '').trim()) {
        const cls = await c.classByCode(classCode);
        if (!cls) throw new Error('Класс с таким кодом не найден');
        classIds = [cls.id];
      }
      const id = await c.signUp(login, password, { name, role });
      const user = { id, role, name, login, classIds, avatar: util.rand(0, 5), createdAt: Date.now() };
      await c.pull();
      saveUsers([...users().filter((u) => u.id !== id), user]);
      await c.flush();
      IS.auth._start(id);
      return IS.auth.current();
    },

    async login(login, password) {
      login = String(login || '').trim().toLowerCase();
      if (!login || !password) throw new Error('Неверный логин или пароль');
      const c = cloud();
      const { id, meta } = await c.signIn(login, password);
      await c.pull();
      // Профиля нет (регистрация оборвалась) — создать по данным аккаунта.
      if (!users().some((u) => u.id === id)) {
        saveUsers([...users(), { id, role: meta.role || 'student', name: meta.name || login, login, classIds: [], avatar: util.rand(0, 5), createdAt: Date.now() }]);
      }
      IS.auth._start(id);
      return IS.auth.current();
    },

    _start(id) {
      IS.db.set(SESSION, id, { local: true });
      current = withOwnClasses(pub(users().find((u) => u.id === id)));
      IS.emit('auth', current);
    },

    /** Выйти. Данные аккаунта остаются на сервере, из браузера копия удаляется. */
    logout() {
      IS.cloud?.signOut();
      current = GUEST;
      IS.emit('auth', current);
    },

    /** Сервер прислал свежие данные — обновить текущего пользователя. */
    _sync() {
      const before = JSON.stringify(current);
      loadSession();
      return before !== JSON.stringify(current);
    },

    /** Изменить свои данные: имя, аватар. */
    updateProfile(patch) {
      const me = IS.auth.current();
      if (me.role === 'guest') return;
      saveUsers(users().map((u) => (u.id === me.id ? { ...u, ...patch } : u)));
      current = withOwnClasses(pub(users().find((u) => u.id === me.id)));
      IS.emit('auth', current);
    },

    /** Сменить пароль: нужен текущий. */
    async changePassword(oldPassword, newPassword) {
      const me = IS.auth.current();
      if (String(newPassword || '').length < MIN_PASSWORD) throw new Error(`Новый пароль — не короче ${MIN_PASSWORD} символов`);
      const c = cloud();
      await c.verifyPassword(me.login, oldPassword, 'Текущий пароль неверный');
      await c.setPassword(newPassword);
    },

    /** Удалить аккаунт и все данные на сервере. Нужен пароль. */
    async deleteAccount(password) {
      const me = IS.auth.current();
      const c = cloud();
      await c.verifyPassword(me.login, password, 'Пароль неверный');
      await c.deleteMe();
      IS.auth.logout();
    },

    /** Все данные пользователя одним объектом — для кнопки «Скачать мои данные». */
    exportData() {
      const me = IS.auth.current();
      const own = {};
      const prefix = `u:${me.id}:`;
      IS.db.keys().filter((k) => k.startsWith(prefix)).forEach((k) => (own[k.slice(prefix.length)] = IS.db.get(k)));
      return { user: me, exportedAt: new Date().toISOString(), data: own, testResults: IS.db.get('testResults', []).filter((r) => r.userId === me.id) };
    },

    /** Ученик вступает в класс по коду. */
    joinClass(code) {
      const me = IS.auth.current();
      const cls = IS.classes.byCode(code);
      if (!cls) throw new Error('Класс с таким кодом не найден');
      saveUsers(users().map((u) => (u.id === me.id ? { ...u, classIds: [...new Set([...(u.classIds || []), cls.id])] } : u)));
      current = pub(users().find((u) => u.id === me.id));
      IS.emit('auth', current);
      return cls;
    },

    leaveClass(classId) {
      const me = IS.auth.current();
      saveUsers(users().map((u) => (u.id === me.id ? { ...u, classIds: (u.classIds || []).filter((c) => c !== classId) } : u)));
      current = pub(users().find((u) => u.id === me.id));
      IS.emit('auth', current);
    },

    refresh() {
      loadSession();
      return current;
    },
  };

  // =====================================================================
  // Настройки этого устройства: эффекты
  // =====================================================================
  const PREF_DEFAULTS = { cursorFx: true, skyFx: true, celebrate: true };
  IS.prefs = {
    get: () => ({ ...PREF_DEFAULTS, ...IS.db.get('prefs', {}) }),
    set(patch) {
      IS.db.set('prefs', { ...IS.prefs.get(), ...patch });
      IS.emit('prefs', IS.prefs.get());
    },
  };

  // =====================================================================
  // Личное хранилище текущего пользователя
  // =====================================================================
  const userKey = (userId, key) => `u:${userId}:${key}`;
  IS.store = {
    get: (key, fallback) => IS.db.get(userKey(IS.auth.current().id, key), fallback),
    set: (key, value) => IS.db.set(userKey(IS.auth.current().id, key), value),
    /** Данные другого пользователя (для кабинета учителя). */
    getFor: (userId, key, fallback) => IS.db.get(userKey(userId, key), fallback),
  };

  // =====================================================================
  // Прогресс: звёзды, цель дня, серия, статистика
  // =====================================================================
  const GOAL = 20;
  const emptyProgress = () => ({ days: {}, recent: null, mistakes: {} });
  const progressOf = (userId) => ({ ...emptyProgress(), ...IS.db.get(userKey(userId, 'progress'), {}) });

  function weekOf(p, base = new Date()) {
    const monday = new Date(base);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    return ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((label, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const key = util.dayKey(d);
      const day = p.days[key];
      return { label, key, stars: day?.stars || 0, done: !!day?.t, today: key === util.today(), future: d > new Date() };
    });
  }
  function streakOf(p) {
    const d = new Date();
    if (!p.days[util.dayKey(d)]?.t) d.setDate(d.getDate() - 1);
    let n = 0;
    while (p.days[util.dayKey(d)]?.t) {
      n++;
      d.setDate(d.getDate() - 1);
    }
    return n;
  }
  function sumSince(p, key, sinceTs = 0, untilTs = Infinity) {
    const from = util.dayKey(new Date(sinceTs));
    const to = untilTs === Infinity ? '9999' : util.dayKey(new Date(untilTs));
    let c = 0, t = 0;
    for (const [day, v] of Object.entries(p.days)) {
      if (day < from || day > to) continue;
      const pair = key ? v.by?.[key] : [v.c, v.t];
      if (pair) {
        c += pair[0] || 0;
        t += pair[1] || 0;
      }
    }
    return { c, t };
  }
  /** Цель дня ученика: своя из настроек или 20 по умолчанию. */
  const goalOf = (userId) => IS.db.get(userKey(userId, 'settings'), {}).goal || GOAL;
  const statsOf = (p, userId) => {
    const today = p.days[util.today()] || {};
    const week = weekOf(p);
    const weekSum = week.reduce((a, d) => ({ c: a.c + (p.days[d.key]?.c || 0), t: a.t + (p.days[d.key]?.t || 0) }), { c: 0, t: 0 });
    return {
      starsToday: today.stars || 0,
      answersToday: today.t || 0,
      goal: userId ? goalOf(userId) : GOAL,
      streak: streakOf(p),
      week,
      totalStars: Object.values(p.days).reduce((a, d) => a + (d.stars || 0), 0),
      weekAccuracy: weekSum.t ? Math.round((weekSum.c / weekSum.t) * 100) : null,
      lastActive: Object.keys(p.days).sort().pop() || null,
    };
  };

  IS.progress = {
    GOAL,
    get: () => progressOf(IS.auth.current().id),
    getFor: progressOf,

    /**
     * Записать ответ ученика. Вызывать на КАЖДЫЙ ответ в тренажёре.
     *   trainer — 'spelling' | 'table' | 'anzan'
     *   correct — верно ли
     *   opts.tags — уточнения для заданий учителя: ['junior'], ['7'], ['pupil']
     *   opts.item — что именно (слово, «6x7»): ошибки по нему копятся для учителя
     *   opts.el   — элемент, откуда «вылетит» звезда (обычно поле ответа)
     */
    record(trainer, correct, opts = {}) {
      const me = IS.auth.current();
      const p = progressOf(me.id);
      const key = util.today();
      const day = (p.days[key] = p.days[key] || { stars: 0, c: 0, t: 0, by: {} });
      const bump = (k) => {
        const pair = (day.by[k] = day.by[k] || [0, 0]);
        pair[1]++;
        if (correct) pair[0]++;
      };
      day.t++;
      if (correct) {
        day.c++;
        day.stars++;
      }
      bump(trainer);
      for (const tag of opts.tags || []) bump(`${trainer}:${tag}`);
      if (!correct && opts.item) {
        const m = (p.mistakes[trainer] = p.mistakes[trainer] || {});
        m[opts.item] = (m[opts.item] || 0) + 1;
      }
      IS.db.set(userKey(me.id, 'progress'), p);
      const s = statsOf(p, me.id);
      IS.emit('answer', { trainer, correct, el: opts.el, stats: s });
      if (correct && s.starsToday === s.goal) IS.emit('goal', s);
    },

    /** Запомнить последний тренажёр и короткую заметку для карточки «Продолжить». */
    remember(trainer, note = '') {
      const me = IS.auth.current();
      const p = progressOf(me.id);
      p.recent = { trainer, note, at: Date.now() };
      IS.db.set(userKey(me.id, 'progress'), p);
    },

    stats: () => statsOf(progressOf(IS.auth.current().id), IS.auth.current().id),
    statsFor: (userId) => statsOf(progressOf(userId), userId),
    goalOf,
    setGoal(goal) {
      const me = IS.auth.current();
      IS.db.update(userKey(me.id, 'settings'), (v) => ({ ...v, goal }), {});
    },
    /** Сумма ответов по ключу ('table', 'spelling:junior') начиная с даты. */
    sum: (key, since = 0, until) => sumSince(progressOf(IS.auth.current().id), key, since, until),
    sumFor: (userId, key, since = 0, until) => sumSince(progressOf(userId), key, since, until),
    /** Самые частые ошибки: [[item, count], …] */
    topMistakes(userId, trainer, n = 5) {
      const m = progressOf(userId).mistakes[trainer] || {};
      return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n);
    },
  };

  // =====================================================================
  // Классы, задания, контрольные (кабинет учителя)
  // =====================================================================
  const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const newCode = () => Array.from({ length: 6 }, () => util.pick(CODE_ABC)).join('');

  IS.classes = {
    all: () => IS.db.get('classes', []),
    get: (id) => IS.classes.all().find((c) => c.id === id) || null,
    byCode: (code) => IS.classes.all().find((c) => c.code === String(code || '').trim().toUpperCase().replace(/\s|-/g, '')) || null,
    /** Классы, которые видит пользователь (учитель — свои, завуч — все, ученик — свои). */
    visible(user = IS.auth.current()) {
      return IS.classes.all().filter((c) => IS.auth.can(user, 'report:view', { classId: c.id }) || (user.classIds || []).includes(c.id));
    },
    create(name) {
      const me = IS.auth.current();
      if (!IS.auth.can(me, 'class:manage')) throw new Error('Нет доступа');
      name = String(name || '').trim();
      if (!name) throw new Error('Напиши название класса');
      let code = newCode();
      while (IS.classes.byCode(code)) code = newCode();
      const cls = { id: util.id('c'), name, code, ownerId: me.id, createdAt: Date.now() };
      IS.db.update('classes', (list) => [...list, cls], []);
      IS.auth.refresh();
      return cls;
    },
    rename(id, name) {
      IS.db.update('classes', (list) => list.map((c) => (c.id === id ? { ...c, name } : c)), []);
    },
    remove(id) {
      IS.db.update('classes', (list) => list.filter((c) => c.id !== id), []);
      IS.db.update('assignments', (list) => list.filter((a) => a.classId !== id), []);
      IS.auth.refresh();
    },
    students: (classId) => IS.auth.users().filter((u) => u.role === 'student' && u.classIds.includes(classId)),
  };

  /**
   * Задание учителя: «набери N верных ответов в тренажёре (на уровне/таблице)».
   * { id, classId, trainer, tag, target, title, due, createdAt, createdBy }
   */
  IS.assignments = {
    all: () => IS.db.get('assignments', []),
    forClass: (classId) => IS.assignments.all().filter((a) => a.classId === classId),
    create(a) {
      const me = IS.auth.current();
      if (!IS.auth.can(me, 'assignment:manage', { classId: a.classId })) throw new Error('Нет доступа');
      const item = { id: util.id('a'), createdAt: Date.now(), createdBy: me.id, ...a };
      IS.db.update('assignments', (list) => [...list, item], []);
      return item;
    },
    remove: (id) => IS.db.update('assignments', (list) => list.filter((a) => a.id !== id), []),
    /** Сколько сделано: { done, target, ratio, complete } */
    progress(a, userId) {
      const key = a.tag ? `${a.trainer}:${a.tag}` : a.trainer;
      const { c } = IS.progress.sumFor(userId, key, a.createdAt);
      return { done: Math.min(c, a.target), target: a.target, ratio: Math.min(1, c / a.target), complete: c >= a.target };
    },
    /** Задания ученика из всех его классов, сначала незаконченные. */
    mine() {
      const me = IS.auth.current();
      return IS.assignments
        .all()
        .filter((a) => (me.classIds || []).includes(a.classId))
        .map((a) => ({ ...a, ...IS.assignments.progress(a, me.id) }))
        .sort((x, y) => Number(x.complete) - Number(y.complete) || (x.due || '9') .localeCompare(y.due || '9'));
    },
  };

  /**
   * Контрольная (сейчас — по таблице умножения).
   * test:   { id, classId, trainer:'table', title, tables:[2..10], count, seconds, retake, open, createdAt, createdBy }
   * result: { id, testId, userId, answers:[{a,b,given,ok,ms}], score, total, at }
   */
  IS.tests = {
    all: () => IS.db.get('tests', []),
    get: (id) => IS.tests.all().find((t) => t.id === id) || null,
    forClass: (classId) => IS.tests.all().filter((t) => t.classId === classId),
    create(t) {
      const me = IS.auth.current();
      if (!IS.auth.can(me, 'test:conduct', { classId: t.classId })) throw new Error('Нет доступа');
      const item = { id: util.id('t'), createdAt: Date.now(), createdBy: me.id, open: true, retake: false, trainer: 'table', ...t };
      IS.db.update('tests', (list) => [...list, item], []);
      return item;
    },
    update: (id, patch) => IS.db.update('tests', (list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t)), []),
    remove(id) {
      IS.db.update('tests', (list) => list.filter((t) => t.id !== id), []);
      IS.db.update('testResults', (list) => list.filter((r) => r.testId !== id), []);
    },
    results: (testId) => IS.db.get('testResults', []).filter((r) => r.testId === testId),
    resultOf: (testId, userId) =>
      IS.tests.results(testId).filter((r) => r.userId === userId).sort((a, b) => b.at - a.at)[0] || null,
    saveResult(r) {
      const item = { id: util.id('r'), at: Date.now(), ...r };
      IS.db.update('testResults', (list) => [...list, item], []);
      return item;
    },
    /** Открытые контрольные ученика, которые он ещё может пройти. */
    mine() {
      const me = IS.auth.current();
      return IS.tests
        .all()
        .filter((t) => t.open && (me.classIds || []).includes(t.classId))
        .map((t) => ({ ...t, result: IS.tests.resultOf(t.id, me.id) }))
        .filter((t) => !t.result || t.retake);
    },
  };

  // =====================================================================
  // Тренажёры
  // =====================================================================
  /**
   * IS.registerTrainer({
   *   id, title, subject ('english' | 'math'), glyph, cls ('amber' | 'violet' | 'cyan'), color,
   *   tagline,                    — одна строка под названием
   *   summary(userId) → { pct: 0..1, line: 'что видно под планетой' },
   *   tags: [{ tag, label }],     — варианты для заданий учителя
   * })
   */
  IS.trainers = [];
  IS.registerTrainer = (t) => {
    IS.trainers = IS.trainers.filter((x) => x.id !== t.id).concat(t);
    IS.trainers.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
  };
  const ORDER = ['spelling', 'table', 'anzan'];
  IS.trainer = (id) => IS.trainers.find((t) => t.id === id) || null;

  // =====================================================================
  // Интерфейс
  // =====================================================================
  let timers = [];
  let listeners = [];
  let cleanups = [];

  IS.ui = {
    /** Таймер текущего экрана: сам остановится при переходе на другой экран. */
    later(fn, ms) {
      const id = setTimeout(fn, ms);
      timers.push(id);
      return id;
    },
    every(fn, ms) {
      const id = setInterval(fn, ms);
      timers.push(id);
      return id;
    },
    /** Слушатель текущего экрана (например, клавиатура на document). */
    listen(target, type, fn, opts) {
      target.addEventListener(type, fn, opts);
      listeners.push([target, type, fn, opts]);
    },
    onLeave(fn) {
      cleanups.push(fn);
    },
    _reset() {
      timers.forEach((id) => {
        clearTimeout(id);
        clearInterval(id);
      });
      listeners.forEach(([t, type, fn, opts]) => t.removeEventListener(type, fn, opts));
      cleanups.forEach((fn) => {
        try {
          fn();
        } catch (e) {
          console.error(e);
        }
      });
      timers = [];
      listeners = [];
      cleanups = [];
    },

    setTab(tab) {
      document.querySelectorAll('[data-tab]').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
    },

    /** Короткое сообщение внизу экрана. kind: 'good' | 'bad' | '' */
    toast(text, kind = '') {
      const box = document.getElementById('toasts');
      const el = document.createElement('div');
      el.className = `toast ${kind}`;
      el.textContent = text;
      box.appendChild(el);
      setTimeout(() => el.classList.add('out'), 2600);
      setTimeout(() => el.remove(), 3100);
    },

    /**
     * Окно поверх страницы.
     * IS.ui.modal({ title, html, actions: [{ label, kind: 'ghost', onClick(close) }] }) → close()
     */
    modal({ title = '', html = '', actions = [], wide = false, onOpen } = {}) {
      const back = document.createElement('div');
      back.className = 'modal-back';
      back.innerHTML = `
        <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${util.esc(title)}">
          <button class="modal-x" aria-label="Закрыть">${IS.icon ? IS.icon('x', 18) : '✕'}</button>
          ${title ? `<h2>${util.esc(title)}</h2>` : ''}
          <div class="modal-body">${html}</div>
          ${actions.length ? `<div class="actions">${actions.map((a, i) => `<button class="btn ${a.kind || ''}" data-i="${i}">${util.esc(a.label)}</button>`).join('')}</div>` : ''}
        </div>`;
      const close = () => {
        back.classList.add('out');
        document.removeEventListener('keydown', onKey);
        setTimeout(() => back.remove(), 220);
      };
      const onKey = (e) => e.key === 'Escape' && close();
      back.addEventListener('click', (e) => {
        if (e.target === back || e.target.closest('.modal-x')) close();
        const b = e.target.closest('[data-i]');
        if (b) actions[b.dataset.i].onClick ? actions[b.dataset.i].onClick(close, back) : close();
      });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(back);
      onOpen?.(back, close);
      back.querySelector('input,select,textarea,button.btn')?.focus();
      return close;
    },

    confirm(text, { ok = 'Да', danger = false } = {}) {
      return new Promise((resolve) => {
        IS.ui.modal({
          title: text,
          actions: [
            { label: 'Отмена', kind: 'ghost', onClick: (c) => (c(), resolve(false)) },
            { label: ok, kind: danger ? 'danger' : '', onClick: (c) => (c(), resolve(true)) },
          ],
        });
      });
    },

    /** Кольцо прогресса вокруг планеты. */
    ring(pct, color) {
      const C = 301.6;
      const off = C * (1 - util.clamp(pct || 0, 0, 1));
      return `<svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><circle class="track" cx="50" cy="50" r="48"/><circle class="bar" cx="50" cy="50" r="48" stroke="${color}" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-off="${off}"/></svg>`;
    },

    /** Планета тренажёра. size: 'xl' | 'lg' | 'md' | 'sm' */
    planet(t, { size = 'lg', ring = true, pct } = {}) {
      const p = pct ?? (ring ? t.summary(IS.auth.current().id).pct : 0);
      return `<div class="pl pl-${size}" data-spark>
        <div class="pl-ball ${t.cls}"><div class="pl-surface"></div><span class="pl-glyph">${t.glyph}</span></div>
        ${ring ? IS.ui.ring(p, t.color) : ''}
      </div>`;
    },

    /** Мини-кольцо со значением в центре (цель дня). */
    goalRing(value, goal, size = 96) {
      const r = 42, C = 2 * Math.PI * r;
      const share = util.clamp(value / goal, 0, 1);
      return `<div class="goal-ring" style="width:${size}px;height:${size}px">
        <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="${r}" class="gr-track"/><circle cx="50" cy="50" r="${r}" class="gr-bar" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-off="${C * (1 - share)}"/></svg>
        <b>${Math.min(value, goal)}/${goal}</b></div>`;
    },

    avatar(user, size = 40) {
      const hues = [32, 265, 180, 340, 140, 210];
      const h = hues[(user?.avatar ?? 0) % hues.length];
      return `<span class="avatar" style="width:${size}px;height:${size}px;font-size:${size * 0.4}px;--h:${h}">${util.esc(util.initials(user?.name))}</span>`;
    },

    /** Анимированно заполнить кольца и прогресс-бары после вставки разметки. */
    animateIn(root = document) {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          root.querySelectorAll('[data-off]').forEach((c) => c.setAttribute('stroke-dashoffset', c.dataset.off));
          root.querySelectorAll('[data-width]').forEach((b) => (b.style.width = b.dataset.width));
        }),
      );
    },
  };

  // =====================================================================
  // Маршруты: #/путь, #/table/test/:id
  // =====================================================================
  const routes = [];
  /**
   * IS.route('table/test/:id', (app, params) => { … }, { auth: 'user' | 'teacher', tab: 'home' })
   *   auth: 'user'    — только после входа (гостя отправит на вход)
   *         'teacher' — только учитель/завуч
   */
  IS.route = (pattern, handler, opts = {}) => {
    const names = [];
    const re = new RegExp(
      '^' + pattern.replace(/:[a-zA-Z]+/g, (m) => (names.push(m.slice(1)), '([^/]+)')) + '$',
    );
    routes.push({ pattern, re, names, handler, opts });
  };
  IS.go = (path) => {
    const target = '#/' + path.replace(/^#?\/?/, '');
    if (location.hash === target) IS.render();
    else location.hash = target;
  };
  IS.path = () => location.hash.replace(/^#\/?/, '').split('?')[0];

  IS.render = () => {
    const app = document.getElementById('app');
    IS.ui._reset();
    const path = IS.path();
    let match = null;
    for (const r of routes) {
      const m = path.match(r.re);
      if (m) {
        match = { r, params: Object.fromEntries(r.names.map((n, i) => [n, decodeURIComponent(m[i + 1])])) };
        break;
      }
    }
    if (!match) {
      if (path) return IS.go('');
      app.innerHTML = '';
      return;
    }
    const me = IS.auth.current();
    if (match.r.opts.auth === 'user' && me.role === 'guest') return IS.go('login?next=' + encodeURIComponent(path));
    if (match.r.opts.auth === 'teacher' && !IS.auth.isTeacher()) return IS.go('');
    IS.currentTab = match.r.opts.tab || '';
    IS.ui.setTab(IS.currentTab);
    app.classList.remove('page-in');
    void app.offsetWidth;
    app.classList.add('page-in');
    match.r.handler(app, match.params);
    IS.ui.animateIn(app);
    window.scrollTo(0, 0);
    IS.emit('render', { path });
  };
  IS.query = () => new URLSearchParams(location.hash.split('?')[1] || '');
})();

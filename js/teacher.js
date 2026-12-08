/* Intellect School · Тренажёры — кабинет учителя.
 *   #/                     обзор: цифры школы, активность, кому нужна помощь, последние результаты
 *   #/teacher/classes      классы и коды
 *   #/teacher/class/:id    класс: ученики, задания, контрольные, активность
 *   #/teacher/students     все ученики с поиском
 *   #/teacher/tasks        все задания
 *   #/teacher/tests        все контрольные
 *   #/teacher/test/:id     отчёт по контрольной
 */
(() => {
  'use strict';
  const IS = window.IS;
  const K = IS.kit;
  const { esc, plural, count, date, pct, fmt } = IS.util;

  const myClasses = () => IS.classes.visible(IS.auth.current());
  const myStudents = () => {
    const seen = new Map();
    for (const c of myClasses()) for (const u of IS.classes.students(c.id)) if (!seen.has(u.id)) seen.set(u.id, { ...u, cls: c });
    return [...seen.values()];
  };
  const daysSince = (day) => (day ? Math.floor((new Date(IS.util.today()) - new Date(day)) / 864e5) : Infinity);

  // =====================================================================
  // Каркас
  // =====================================================================
  IS.teacherShell = (app, active, html) => {
    const me = IS.auth.current();
    const classes = myClasses();
    const students = myStudents();
    const tests = classes.flatMap((c) => IS.tests.forClass(c.id)).filter((t) => t.open);
    const side = `
      <a class="cab-me" href="#/settings">${IS.ui.avatar(me, 54)}<div><b>${esc(me.name)}</b><span class="muted small">${esc(IS.auth.roleTitle(me.role))}</span></div></a>
      <div class="cab-mini-stats"><div><b>${classes.length}</b><span>${plural(classes.length, ['класс', 'класса', 'классов'])}</span></div><div><b>${students.length}</b><span>${plural(students.length, ['ученик', 'ученика', 'учеников'])}</span></div></div>
      <button class="btn block sm" id="quick-class">${IS.icon('plus',16)} Новый класс</button>`;
    const body = K.shell(app, {
      active,
      side,
      html,
      nav: [
        { id: 'home', href: '#/cabinet', icon: 'house', label: 'Обзор' },
        { id: 'classes', href: '#/teacher/classes', icon: 'school', label: 'Классы', count: classes.length || '' },
        { id: 'students', href: '#/teacher/students', icon: 'users', label: 'Ученики', count: students.length || '' },
        { id: 'tasks', href: '#/teacher/tasks', icon: 'pin', label: 'Задания' },
        { id: 'tests', href: '#/teacher/tests', icon: 'file-pen-line', label: 'Контрольные', count: tests.length || '' },
      ],
    });
    app.querySelector('#quick-class')?.addEventListener('click', createClassModal);
    return body;
  };

  function createClassModal() {
    IS.ui.modal({
      title: 'Новый класс',
      html: '<label class="field"><span>Название</span><input class="input" id="cls-name" placeholder="4 «Б»"></label><p class="muted small" style="margin-top:10px">Сайт выдаст код из 6 символов — его вы дадите ученикам.</p>',
      actions: [
        { label: 'Отмена', kind: 'ghost' },
        {
          label: 'Создать',
          onClick(close, root) {
            try {
              const c = IS.classes.create(root.querySelector('#cls-name').value);
              close();
              IS.fx.confetti();
              IS.go(`teacher/class/${c.id}`);
            } catch (e) {
              IS.ui.toast(e.message, 'bad');
            }
          },
        },
      ],
      onOpen(root) {
        root.querySelector('#cls-name').addEventListener('keydown', (e) => e.key === 'Enter' && root.querySelector('.actions .btn:last-child').click());
      },
    });
  }

  const noClasses = () => `<div class="panel empty"><b>${IS.icon('school')}</b><h2>Сначала создайте класс</h2><p>Сайт выдаст код — ученики введут его при регистрации или в профиле</p><button class="btn" data-new-class style="margin-top:18px">Создать класс</button></div>`;
  const bindNewClass = (root) => root.querySelectorAll('[data-new-class]').forEach((b) => b.addEventListener('click', createClassModal));

  // =====================================================================
  // Обзор
  // =====================================================================
  IS.teacherHome = (app, me) => {
    const classes = myClasses();
    const students = myStudents();
    const stats = students.map((u) => ({ u, s: IS.progress.statsFor(u.id) }));
    const activeToday = stats.filter((x) => x.s.answersToday > 0).length;
    const withAcc = stats.filter((x) => x.s.weekAccuracy !== null);
    const avgAcc = withAcc.length ? Math.round(withAcc.reduce((n, x) => n + x.s.weekAccuracy, 0) / withAcc.length) : null;
    const tasks = classes.flatMap((c) => IS.assignments.forClass(c.id));
    const tests = classes.flatMap((c) => IS.tests.forClass(c.id));
    const results = tests.flatMap((t) => IS.tests.results(t.id).map((r) => ({ r, t }))).sort((a, b) => b.r.at - a.r.at);

    // Кому нужна помощь
    const attention = [];
    for (const { u, s } of stats) {
      const idle = daysSince(s.lastActive);
      if (idle === Infinity) attention.push({ u, why: 'ещё ни разу не занимался(ась)', tone: '' });
      else if (idle >= 3) attention.push({ u, why: `не занимался(ась) ${count(idle, ['день', 'дня', 'дней'])}`, tone: '' });
      else if (s.weekAccuracy !== null && s.weekAccuracy < 60) attention.push({ u, why: `точность за неделю ${s.weekAccuracy}%`, tone: 'bad' });
    }
    for (const { r, t } of results) if (r.score / r.total < 0.6) attention.push({ u: IS.auth.user(r.userId), why: `«${t.title}»: ${r.score}/${r.total}`, tone: 'bad' });
    const overdue = tasks.filter((a) => a.due && a.due < IS.util.today());
    const top = stats
      .map((x) => ({ ...x, w: x.s.week.reduce((n, d) => n + d.stars, 0) }))
      .sort((a, b) => b.w - a.w)
      .slice(0, 5);
    const todayRaw = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
    const today = todayRaw[0].toUpperCase() + todayRaw.slice(1);

    const html = `
      <div class="cab-title">
        <div><span class="eyebrow">Кабинет учителя · ${esc(me.name.split(' ')[0])}</span>
        <h1>${esc(today)}</h1>
        <p class="lead">${classes.length ? `Сегодня занимались ${activeToday} из ${count(students.length, ['ученика', 'учеников', 'учеников'])}` : 'Начните с класса — ученики присоединятся по коду'}</p></div>
        <div class="quick-actions">
          <button class="btn" data-new-class>${IS.icon('plus',16)} Класс</button>
          <a class="btn ghost" href="#/teacher/tasks?new=1">${IS.icon('plus',16)} Задание</a>
          <a class="btn ghost" href="#/teacher/tests?new=1">${IS.icon('plus',16)} Контрольная</a>
        </div>
      </div>
      ${classes.length ? `
      <div class="kpis">
        ${K.statTile(students.length, students.length === 1 ? 'Ученик' : 'Учеников')}
        ${K.statTile(activeToday, 'Занимались сегодня')}
        ${K.statTile(avgAcc, 'Точность за неделю, %')}
        ${K.statTile(tasks.length + tests.filter((t) => t.open).length, 'Заданий и контрольных')}
      </div>
      <div class="cab-grid">
        <div class="stack">
          <div class="panel"><div class="panel-title"><h2>Активность учеников</h2><span class="muted small">звёзды всех учеников за 14 дней</span></div>${K.dayChart(students.map((u) => u.id), 14)}</div>
          <div class="panel">
            <div class="panel-title"><h2>Классы</h2><a class="link" href="#/teacher/classes">Все</a></div>
            <div class="class-rows">${classes
              .map((c) => {
                const st = IS.classes.students(c.id);
                const act = st.filter((u) => IS.progress.statsFor(u.id).answersToday > 0).length;
                return `<a class="class-row" href="#/teacher/class/${c.id}" data-spark><b>${esc(c.name)}</b><span class="code-pill">${esc(c.code)}</span>
                  <span class="muted small">${count(st.length, ['ученик', 'ученика', 'учеников'])}</span>
                  <div class="bar good"><i data-width="${st.length ? Math.round((act / st.length) * 100) : 0}%"></i></div><span class="muted small">${act} сегодня</span></a>`;
              })
              .join('')}</div>
          </div>
          <div class="panel">
            <div class="panel-title"><h2>Последние контрольные</h2><a class="link" href="#/teacher/tests">Все</a></div>
            ${results.length
              ? `<div class="feed">${results.slice(0, 6).map(({ r, t }) => { const u = IS.auth.user(r.userId); const pc = pct(r.score, r.total); return `<a class="feed-row" href="#/teacher/test/${t.id}">${IS.ui.avatar(u, 32)}<div><b>${esc(u?.name || '')}</b><span class="muted small">${esc(t.title)} · ${date(r.at, true)}</span></div><span class="badge ${pc >= 80 ? 'good' : pc < 60 ? 'bad' : ''}">${pc}%</span></a>`; }).join('')}</div>`
              : '<p class="muted small">Результатов пока нет.</p>'}
          </div>
        </div>
        <div class="stack">
          <div class="panel attention">
            <div class="panel-title"><h3>Нужно внимание</h3><span class="badge ${attention.length ? 'bad' : 'good'}">${attention.length || IS.icon('check', 14)}</span></div>
            ${attention.length
              ? `<div class="feed">${attention.slice(0, 8).map((x) => `<div class="feed-row" data-u="${x.u?.id}">${IS.ui.avatar(x.u, 30)}<div><b>${esc(x.u?.name || '')}</b><span class="small ${x.tone === 'bad' ? 'bad-text' : 'muted'}">${esc(x.why)}</span></div></div>`).join('')}</div>`
              : '<p class="muted small">Все занимаются и справляются</p>'}
            ${overdue.length ? `<p class="small bad-text" style="margin-top:10px">Просроченных заданий: ${overdue.length}</p>` : ''}
          </div>
          <div class="panel">
            <div class="panel-title"><h3>Лучшие за неделю</h3></div>
            <ol class="leader">${top.map((x, i) => `<li data-u="${x.u.id}"><span class="place p${i + 1}">${i + 1}</span>${IS.ui.avatar(x.u, 30)}<b>${esc(x.u.name)}</b><span class="lv">${IS.star(12)}${x.w}</span></li>`).join('') || '<li class="muted small">Пока пусто</li>'}</ol>
          </div>
          <div class="panel"><h3>Небо школы</h3><p class="muted small">звёзды всех учеников за 16 недель</p>${K.heatmap(students.map((u) => u.id), 16)}</div>
        </div>
      </div>` : noClasses()}`;
    IS.teacherShell(app, 'home', html);
    bindNewClass(app);
    app.querySelectorAll('[data-u]').forEach((el) => el.addEventListener('click', () => el.dataset.u && studentModal(IS.auth.user(el.dataset.u))));
  };
  IS.route('teacher', () => IS.go('cabinet'), { auth: 'teacher' });

  // =====================================================================
  // Классы
  // =====================================================================
  IS.route('teacher/classes', (app) => {
    const me = IS.auth.current();
    const classes = myClasses();
    const html = `
      <div class="cab-title"><div><h1>Классы</h1><p class="lead">У каждого класса свой код — ученики вводят его при регистрации или в профиле</p></div><button class="btn" data-new-class>${IS.icon('plus',16)} Новый класс</button></div>
      ${classes.length
        ? `<div class="class-grid">${classes
            .map((c) => {
              const st = IS.classes.students(c.id);
              const active = st.filter((u) => IS.progress.statsFor(u.id).answersToday > 0).length;
              const stars = st.reduce((n, u) => n + IS.progress.statsFor(u.id).starsToday, 0);
              return `<a class="panel hover class-card" href="#/teacher/class/${c.id}" data-spark>
                <div class="row between"><h2>${esc(c.name)}</h2><span class="code-pill">${esc(c.code)}</span></div>
                <div class="avatars">${st.slice(0, 7).map((u) => IS.ui.avatar(u, 34)).join('')}${st.length > 7 ? `<span class="more">+${st.length - 7}</span>` : ''}${st.length ? '' : '<span class="muted small">пока никого</span>'}</div>
                <div class="cc-stats"><span><b>${st.length}</b> ${plural(st.length, ['ученик', 'ученика', 'учеников'])}</span><span><b>${active}</b> сегодня</span><span><b>${stars}</b> ${IS.star(12)} сегодня</span></div>
                ${me.role === 'headTeacher' && c.ownerId !== me.id ? `<span class="muted small">Учитель: ${esc(IS.auth.user(c.ownerId)?.name || '')}</span>` : ''}
              </a>`;
            })
            .join('')}</div>`
        : noClasses()}`;
    IS.teacherShell(app, 'classes', html);
    bindNewClass(app);
  }, { auth: 'teacher', tab: 'cabinet' });

  // ----- Страница класса -----
  IS.route('teacher/class/:id', (app, { id }) => {
    const me = IS.auth.current();
    const cls = IS.classes.get(id);
    if (!cls || !IS.auth.can(me, 'report:view', { classId: id })) return IS.go('teacher/classes');
    const tab = IS.query().get('tab') || 'students';
    const students = IS.classes.students(id);
    const html = `
      <a class="back" href="#/teacher/classes">${IS.icon('chevron-left', 16)} Все классы</a>
      <div class="class-head">
        <div><h1>${esc(cls.name)}</h1><p class="lead">${count(students.length, ['ученик', 'ученика', 'учеников'])}</p></div>
        <div class="code-box" data-spark title="Нажмите, чтобы скопировать"><span class="muted small">Код для учеников</span><b>${esc(cls.code)}</b><span class="muted small">нажмите, чтобы скопировать</span></div>
      </div>
      <div class="row between" style="margin:8px 0 22px">
        <div class="tabs">
          <a href="#/teacher/class/${id}?tab=students" class="${tab === 'students' ? 'on' : ''}">Ученики</a>
          <a href="#/teacher/class/${id}?tab=activity" class="${tab === 'activity' ? 'on' : ''}">Активность</a>
          <a href="#/teacher/class/${id}?tab=tasks" class="${tab === 'tasks' ? 'on' : ''}">Задания</a>
          <a href="#/teacher/class/${id}?tab=tests" class="${tab === 'tests' ? 'on' : ''}">Контрольные</a>
        </div>
        <div class="row"><button class="btn sm ghost" id="rename">Переименовать</button><button class="btn sm danger" id="del">Удалить</button></div>
      </div>
      <div id="tab-body"></div>`;
    IS.teacherShell(app, 'classes', html);
    app.querySelector('.code-box').addEventListener('click', (e) => {
      navigator.clipboard?.writeText(cls.code);
      IS.fx.burstAt(e.currentTarget, { count: 24 });
      IS.ui.toast('Код скопирован', 'good');
    });
    app.querySelector('#rename').addEventListener('click', () =>
      IS.ui.modal({
        title: 'Название класса',
        html: `<input class="input" id="nm" value="${esc(cls.name)}">`,
        actions: [{ label: 'Отмена', kind: 'ghost' }, { label: 'Сохранить', onClick: (c, r) => (IS.classes.rename(id, r.querySelector('#nm').value.trim() || cls.name), c(), IS.render()) }],
      }),
    );
    app.querySelector('#del').addEventListener('click', async () => {
      if (await IS.ui.confirm(`Удалить класс «${cls.name}»? Задания класса тоже удалятся.`, { ok: 'Удалить', danger: true })) {
        IS.classes.remove(id);
        IS.go('teacher/classes');
      }
    });
    const body = app.querySelector('#tab-body');
    if (tab === 'students') studentsTable(body, students, cls.name);
    if (tab === 'activity') {
      body.innerHTML = students.length
        ? `<div class="panel"><div class="panel-title"><h2>Звёзды класса по дням</h2><span class="muted small">30 дней</span></div>${K.dayChart(students.map((u) => u.id), 30)}</div>
           <div class="panel"><h2>Небо класса</h2><p class="muted small">16 недель</p>${K.heatmap(students.map((u) => u.id))}</div>
           <div class="panel"><h2>Частые ошибки класса</h2>${classMistakes(students)}</div>`
        : emptyClass(cls);
    }
    if (tab === 'tasks') tasksList(body, [cls], { classView: true });
    if (tab === 'tests') testsList(body, [cls], { classView: true });
    IS.ui.animateIn(body);
  }, { auth: 'teacher', tab: 'cabinet' });

  const emptyClass = (cls) => `<div class="panel empty"><b>${IS.icon('users')}</b><h2>В классе пока никого</h2><p>Дайте ученикам код <b class="gold-text">${esc(cls.code)}</b> — они введут его при регистрации или в профиле</p></div>`;

  function classMistakes(students) {
    return IS.trainers
      .map((t) => {
        const agg = {};
        for (const u of students) for (const [w, n] of IS.progress.topMistakes(u.id, t.id, 50)) agg[w] = (agg[w] || 0) + n;
        const top = Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, 10);
        return `<div class="mist-row">${IS.ui.planet(t, { size: 'xs', ring: false })}<b>${esc(t.title)}</b><div class="chips">${top.map(([w, n]) => `<span class="badge bad">${esc(w)} · ${n}</span>`).join('') || '<span class="muted small">ошибок нет</span>'}</div></div>`;
      })
      .join('');
  }

  // ----- Таблица учеников (класс и «все ученики») -----
  function studentsTable(body, students, fileName, { showClass = false } = {}) {
    if (!students.length) {
      body.innerHTML = showClass ? noClasses() : `<div class="panel empty"><b>${IS.icon('users')}</b><h2>В классе пока никого</h2><p>Дайте ученикам код класса</p></div>`;
      bindNewClass(body);
      return;
    }
    const rows = students.map((u) => ({ u, s: IS.progress.statsFor(u.id) })).sort((a, b) => b.s.totalStars - a.s.totalStars);
    body.innerHTML = `
      <div class="panel">
        <div class="panel-title"><div class="row"><h2>Ученики</h2>${showClass ? '<input class="input search" id="q" placeholder="Поиск по имени…">' : ''}</div><button class="btn sm ghost" id="csv">${IS.icon('download', 16)} Excel (CSV)</button></div>
        <div class="table-wrap"><table class="table" id="tbl">
          <thead><tr><th>Ученик</th>${showClass ? '<th>Класс</th>' : ''}<th class="num">Сегодня</th><th class="num">Серия</th><th class="num">Всего</th><th class="num">Точность</th>${IS.trainers.map((t) => `<th class="num">${esc(t.title)}</th>`).join('')}<th>Был(а)</th></tr></thead>
          <tbody>${rows
            .map(({ u, s }) => {
              const idle = daysSince(s.lastActive);
              return `<tr class="clickable" data-u="${u.id}" data-name="${esc(u.name.toLowerCase())}">
                <td><div class="row" style="flex-wrap:nowrap">${IS.ui.avatar(u, 34)}<div><b>${esc(u.name)}</b><div class="muted small">@${esc(u.login)}</div></div></div></td>
                ${showClass ? `<td>${esc(u.cls?.name || '')}</td>` : ''}
                <td class="num">${s.starsToday}/${s.goal}</td>
                <td class="num">${s.streak || '—'}</td>
                <td class="num">${fmt(s.totalStars)}</td>
                <td class="num">${s.weekAccuracy === null ? '—' : `<span class="badge ${s.weekAccuracy >= 80 ? 'good' : s.weekAccuracy < 60 ? 'bad' : ''}">${s.weekAccuracy}%</span>`}</td>
                ${IS.trainers.map((t) => `<td class="num">${Math.round(t.summary(u.id).pct * 100)}%</td>`).join('')}
                <td>${s.lastActive ? `<span class="${idle >= 3 ? 'bad-text' : ''}">${idle === 0 ? 'сегодня' : date(s.lastActive)}</span>` : '<span class="muted">не начинал(а)</span>'}</td>
              </tr>`;
            })
            .join('')}</tbody>
        </table></div>
      </div>`;
    body.querySelector('#csv').addEventListener('click', () =>
      IS.util.downloadCsv(`${fileName} — ученики.csv`, [
        ['Ученик', 'Логин', ...(showClass ? ['Класс'] : []), 'Звёзд сегодня', 'Серия', 'Звёзд всего', 'Точность недели, %', ...IS.trainers.map((t) => `${t.title}, %`), 'Последний день'],
        ...rows.map(({ u, s }) => [u.name, u.login, ...(showClass ? [u.cls?.name || ''] : []), s.starsToday, s.streak, s.totalStars, s.weekAccuracy ?? '', ...IS.trainers.map((t) => Math.round(t.summary(u.id).pct * 100)), s.lastActive || '']),
      ]),
    );
    body.querySelectorAll('[data-u]').forEach((tr) => tr.addEventListener('click', () => studentModal(IS.auth.user(tr.dataset.u))));
    body.querySelector('#q')?.addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase();
      body.querySelectorAll('#tbl tbody tr').forEach((tr) => (tr.style.display = tr.dataset.name.includes(q) ? '' : 'none'));
    });
  }

  function studentModal(u) {
    if (!u) return;
    const s = IS.progress.statsFor(u.id);
    const rank = K.rankOf(s.totalStars);
    const classes = (u.classIds || []).map((id) => IS.classes.get(id)).filter(Boolean);
    const tasks = classes.flatMap((c) => IS.assignments.forClass(c.id)).map((a) => ({ a, p: IS.assignments.progress(a, u.id) }));
    const awards = K.achievements(u.id).filter((a) => a.done);
    IS.ui.modal({
      wide: true,
      title: u.name,
      html: `
        <div class="row" style="margin-bottom:18px">${IS.ui.avatar(u, 56)}<div><span class="muted">@${esc(u.login)} · ${esc(classes.map((c) => c.name).join(', '))}</span>
          <div class="row" style="margin-top:6px"><span class="badge gold">${rank.icon} ${esc(rank.title)}</span><span class="badge">${IS.star(12)} ${s.totalStars}</span><span class="badge">${IS.icon('flame', 14)} ${s.streak}</span><span class="badge">${IS.icon('target', 14)} ${s.weekAccuracy ?? '—'}%</span></div></div></div>
        ${K.weekHtml(s.week)}
        <div class="grid3" style="margin-top:20px">${IS.trainers
          .map((t) => {
            const sum = t.summary(u.id);
            const tot = IS.progress.sumFor(u.id, t.id);
            const mist = IS.progress.topMistakes(u.id, t.id, 4);
            return `<div class="panel" style="padding:18px"><div class="row">${IS.ui.planet(t, { size: 'xs', pct: sum.pct })}<b>${esc(t.title)}</b></div>
              <p class="muted small" style="margin-top:8px">${esc(sum.line)} · ${tot.t} ответов · ${tot.t ? pct(tot.c, tot.t) : 0}% верно</p>
              ${mist.length ? `<div class="chips" style="margin-top:8px">${mist.map(([w, n]) => `<span class="badge bad">${esc(w)} · ${n}</span>`).join('')}</div>` : ''}</div>`;
          })
          .join('')}</div>
        <h3 style="margin-top:22px">Звёзды за 14 дней</h3>${K.dayChart(u.id, 14)}
        ${tasks.length ? `<h3 style="margin-top:22px">Задания</h3><div class="stack" style="margin-top:10px">${tasks.map(({ a, p }) => `<div><div class="row between"><span>${esc(a.title)}</span><span class="muted small">${p.done}/${p.target}</span></div><div class="bar ${p.complete ? 'good' : ''}"><i data-width="${Math.round(p.ratio * 100)}%"></i></div></div>`).join('')}</div>` : ''}
        ${awards.length ? `<h3 style="margin-top:22px">Награды</h3><div class="award-row" style="margin-top:8px">${awards.map((a) => `<span class="aw-mini" title="${esc(a.title)}">${a.icon}</span>`).join('')}</div>` : ''}`,
      onOpen: (root) => IS.ui.animateIn(root),
    });
  }

  // =====================================================================
  // Все ученики
  // =====================================================================
  IS.route('teacher/students', (app) => {
    const html = `<div class="cab-title"><div><h1>Ученики</h1><p class="lead">Все ученики ваших классов. Нажмите на строку, чтобы открыть подробности.</p></div></div><div id="st"></div>`;
    IS.teacherShell(app, 'students', html);
    studentsTable(app.querySelector('#st'), myStudents(), 'Все классы', { showClass: true });
  }, { auth: 'teacher', tab: 'cabinet' });

  // =====================================================================
  // Задания
  // =====================================================================
  function tasksList(body, classes, { classView = false } = {}) {
    const list = classes.flatMap((c) => IS.assignments.forClass(c.id)).sort((a, b) => b.createdAt - a.createdAt);
    body.innerHTML = `
      ${classView ? `<div class="row between" style="margin-bottom:16px"><p class="muted">Задание — набрать нужное число верных ответов. Прогресс считается с момента выдачи</p><button class="btn" id="new-task">${IS.icon('plus',16)} Новое задание</button></div>` : ''}
      ${list.length
        ? `<div class="stack">${list
            .map((a) => {
              const t = IS.trainer(a.trainer);
              const students = IS.classes.students(a.classId);
              const done = students.filter((u) => IS.assignments.progress(a, u.id).complete).length;
              const overdue = a.due && a.due < IS.util.today();
              return `<div class="panel task-row">
                <div class="row">${t ? IS.ui.planet(t, { size: 'sm', ring: false }) : ''}<div style="flex:1"><b>${esc(a.title)}</b><div class="muted small">${classView ? '' : esc(IS.classes.get(a.classId)?.name || '') + ' · '}${a.target} верных · выдано ${date(a.createdAt)}${a.due ? ` · <span class="${overdue ? 'bad-text' : ''}">до ${date(a.due)}</span>` : ''}</div></div>
                <div class="task-done"><b>${done}/${students.length}</b><span class="muted small">выполнили</span></div>
                <button class="icon-btn" data-del="${a.id}" title="Удалить">${IS.icon('x', 16)}</button></div>
                ${students.length ? `<div class="task-students">${students
                  .map((u) => {
                    const p = IS.assignments.progress(a, u.id);
                    return `<div class="ts"><span>${esc(u.name)}</span><div class="bar ${p.complete ? 'good' : ''}"><i data-width="${Math.round(p.ratio * 100)}%"></i></div><span class="muted small">${p.done}/${p.target}</span></div>`;
                  })
                  .join('')}</div>` : ''}
              </div>`;
            })
            .join('')}</div>`
        : `<div class="panel empty"><b>${IS.icon('pin')}</b><h2>Заданий пока нет</h2><p>Например: «50 слов Junior до пятницы» или «Таблица на 7 — 40 верных»</p></div>`}`;
    IS.ui.animateIn(body);
    body.querySelectorAll('[data-del]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (await IS.ui.confirm('Удалить задание?', { ok: 'Удалить', danger: true })) {
          IS.assignments.remove(b.dataset.del);
          IS.render();
        }
      }),
    );
    body.querySelector('#new-task')?.addEventListener('click', () => taskModal(classes[0].id));
  }

  function taskModal(classId) {
    const classes = myClasses();
    if (!classes.length) return IS.ui.toast('Сначала создайте класс', 'bad');
    IS.ui.modal({
      title: 'Новое задание',
      html: `<div class="form">
        <label class="field"><span>Класс</span><select class="input select" id="cl">${classes.map((c) => `<option value="${c.id}" ${c.id === classId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
        <label class="field"><span>Тренажёр</span><select class="input select" id="tr">${IS.trainers.map((t) => `<option value="${t.id}">${esc(t.title)}</option>`).join('')}</select></label>
        <label class="field"><span>Что именно</span><select class="input select" id="tag"></select></label>
        <div class="grid2">
          <label class="field"><span>Верных ответов</span><input class="input" id="target" type="number" min="5" max="1000" value="30"></label>
          <label class="field"><span>Срок</span><input class="input" id="due" type="date" min="${IS.util.today()}"></label>
        </div>
        <label class="field"><span>Название <span class="muted">(необязательно)</span></span><input class="input" id="title" placeholder="Например: 30 слов Junior"></label>
      </div>`,
      actions: [
        { label: 'Отмена', kind: 'ghost' },
        {
          label: 'Выдать классу',
          onClick(c, root) {
            const trainer = root.querySelector('#tr').value;
            const tag = root.querySelector('#tag').value;
            const target = Math.max(1, Number(root.querySelector('#target').value) || 30);
            const t = IS.trainer(trainer);
            const tagLabel = t.tags?.find((x) => x.tag === tag)?.label;
            const title = root.querySelector('#title').value.trim() || `${t.title}${tag ? ' · ' + tagLabel : ''}: ${target} верных`;
            IS.assignments.create({ classId: root.querySelector('#cl').value, trainer, tag, target, due: root.querySelector('#due').value || null, title });
            c();
            IS.fx.confetti();
            IS.ui.toast('Задание выдано — ученики увидят его в кабинете', 'good');
            IS.render();
          },
        },
      ],
      onOpen(root) {
        const fill = () => {
          const t = IS.trainer(root.querySelector('#tr').value);
          root.querySelector('#tag').innerHTML = (t.tags || [{ tag: '', label: 'Любое' }]).map((x) => `<option value="${x.tag}">${esc(x.label)}</option>`).join('');
        };
        root.querySelector('#tr').addEventListener('change', fill);
        fill();
      },
    });
  }

  IS.route('teacher/tasks', (app) => {
    const classes = myClasses();
    const html = `<div class="cab-title"><div><h1>Задания</h1><p class="lead">Задание — набрать нужное число верных ответов в тренажёре. Ученики видят его у себя в кабинете</p></div>${classes.length ? `<button class="btn" id="new-task-top">${IS.icon('plus',16)} Новое задание</button>` : ''}</div><div id="tl"></div>`;
    IS.teacherShell(app, 'tasks', html);
    const box = app.querySelector('#tl');
    if (!classes.length) {
      box.innerHTML = noClasses();
      bindNewClass(box);
    } else tasksList(box, classes);
    app.querySelector('#new-task-top')?.addEventListener('click', () => taskModal(classes[0].id));
    if (IS.query().get('new') && classes.length) taskModal(classes[0].id);
  }, { auth: 'teacher', tab: 'cabinet' });

  // =====================================================================
  // Контрольные
  // =====================================================================
  function testsList(body, classes, { classView = false } = {}) {
    const list = classes.flatMap((c) => IS.tests.forClass(c.id)).sort((a, b) => b.createdAt - a.createdAt);
    body.innerHTML = `
      ${classView ? `<div class="row between" style="margin-bottom:16px"><p class="muted">Контрольная по таблице умножения: ученики видят её в кабинете, вы — отчёт</p><button class="btn" id="new-test">${IS.icon('plus',16)} Новая контрольная</button></div>` : ''}
      ${list.length
        ? `<div class="stack">${list
            .map((t) => {
              const students = IS.classes.students(t.classId);
              const res = students.map((u) => IS.tests.resultOf(t.id, u.id)).filter(Boolean);
              const avg = res.length ? Math.round((res.reduce((n, r) => n + r.score / r.total, 0) / res.length) * 100) : null;
              return `<div class="panel test-row">
                <div class="row"><span class="test-icon">${IS.icon('file-pen-line', 20)}</span><div style="flex:1"><b>${esc(t.title)}</b><div class="muted small">${classView ? '' : esc(IS.classes.get(t.classId)?.name || '') + ' · '}Таблицы: ${t.tables.join(', ')} · ${t.count} вопросов · ${t.seconds} с · ${date(t.createdAt)}</div></div>
                <div class="task-done"><b>${res.length}/${students.length}</b><span class="muted small">прошли</span></div>
                <div class="task-done"><b>${avg === null ? '—' : avg + '%'}</b><span class="muted small">средний</span></div></div>
                <div class="row" style="margin-top:14px">
                  <a class="btn sm" href="#/teacher/test/${t.id}">Отчёт</a>
                  <label class="switch"><input type="checkbox" data-open="${t.id}" ${t.open ? 'checked' : ''}><i></i><span>Открыта</span></label>
                  <label class="switch"><input type="checkbox" data-retake="${t.id}" ${t.retake ? 'checked' : ''}><i></i><span>Можно пересдать</span></label>
                  <a class="btn sm ghost" href="#/table/test/${t.id}">Посмотреть как ученик</a>
                  <button class="icon-btn" data-del="${t.id}" title="Удалить">${IS.icon('x', 16)}</button>
                </div>
              </div>`;
            })
            .join('')}</div>`
        : `<div class="panel empty"><b>${IS.icon('file-pen-line')}</b><h2>Контрольных пока нет</h2><p>Выберите таблицы, число вопросов и время на ответ</p></div>`}`;
    body.querySelectorAll('[data-open]').forEach((i) => i.addEventListener('change', () => IS.tests.update(i.dataset.open, { open: i.checked })));
    body.querySelectorAll('[data-retake]').forEach((i) => i.addEventListener('change', () => IS.tests.update(i.dataset.retake, { retake: i.checked })));
    body.querySelectorAll('[data-del]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (await IS.ui.confirm('Удалить контрольную вместе с результатами?', { ok: 'Удалить', danger: true })) {
          IS.tests.remove(b.dataset.del);
          IS.render();
        }
      }),
    );
    body.querySelector('#new-test')?.addEventListener('click', () => testModal(classes[0].id));
  }

  function testModal(classId) {
    const classes = myClasses();
    if (!classes.length) return IS.ui.toast('Сначала создайте класс', 'bad');
    const sel = new Set([2, 3, 4, 5, 6, 7, 8, 9]);
    IS.ui.modal({
      title: 'Новая контрольная',
      html: `<div class="form">
        <label class="field"><span>Класс</span><select class="input select" id="cl">${classes.map((c) => `<option value="${c.id}" ${c.id === classId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
        <label class="field"><span>Название</span><input class="input" id="tt" placeholder="Таблица умножения — четверть"></label>
        <div class="field"><span>Таблицы</span><div class="chips" id="tbl">${[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<button type="button" class="chip ${sel.has(n) ? 'on' : ''}" data-n="${n}">на ${n}</button>`).join('')}</div></div>
        <div class="grid2">
          <label class="field"><span>Вопросов</span><select class="input select" id="cnt"><option>10</option><option selected>20</option><option>30</option><option>40</option></select></label>
          <label class="field"><span>Секунд на ответ</span><select class="input select" id="sec"><option>5</option><option selected>8</option><option>10</option><option>15</option></select></label>
        </div>
        <label class="switch"><input type="checkbox" id="rt"><i></i><span>Можно пересдать</span></label>
      </div>`,
      actions: [
        { label: 'Отмена', kind: 'ghost' },
        {
          label: 'Создать',
          onClick(c, root) {
            if (!sel.size) return IS.ui.toast('Выберите хотя бы одну таблицу', 'bad');
            const tables = [...sel].sort((a, b) => a - b);
            IS.tests.create({
              classId: root.querySelector('#cl').value,
              title: root.querySelector('#tt').value.trim() || `Таблица на ${tables.join(', ')}`,
              tables,
              count: Number(root.querySelector('#cnt').value),
              seconds: Number(root.querySelector('#sec').value),
              retake: root.querySelector('#rt').checked,
            });
            c();
            IS.fx.confetti();
            IS.ui.toast('Контрольная создана — ученики увидят её в кабинете', 'good');
            IS.render();
          },
        },
      ],
      onOpen(root) {
        root.querySelectorAll('#tbl [data-n]').forEach((b) =>
          b.addEventListener('click', () => {
            const n = Number(b.dataset.n);
            sel.has(n) ? sel.delete(n) : sel.add(n);
            b.classList.toggle('on', sel.has(n));
          }),
        );
      },
    });
  }

  IS.route('teacher/tests', (app) => {
    const classes = myClasses();
    const html = `<div class="cab-title"><div><h1>Контрольные</h1><p class="lead">Контрольные по таблице умножения: таймер на ответ, без подсказок, отчёт с картой ошибок</p></div>${classes.length ? `<button class="btn" id="new-test-top">${IS.icon('plus',16)} Новая контрольная</button>` : ''}</div><div id="tl"></div>`;
    IS.teacherShell(app, 'tests', html);
    const box = app.querySelector('#tl');
    if (!classes.length) {
      box.innerHTML = noClasses();
      bindNewClass(box);
    } else testsList(box, classes);
    app.querySelector('#new-test-top')?.addEventListener('click', () => testModal(classes[0].id));
    if (IS.query().get('new') && classes.length) testModal(classes[0].id);
  }, { auth: 'teacher', tab: 'cabinet' });

  // ----- Отчёт по контрольной -----
  IS.route('teacher/test/:id', (app, { id }) => {
    const me = IS.auth.current();
    const test = IS.tests.get(id);
    if (!test || !IS.auth.can(me, 'report:view', { classId: test.classId })) return IS.go('teacher/tests');
    const cls = IS.classes.get(test.classId);
    const students = IS.classes.students(test.classId);
    const rows = students.map((u) => ({ u, r: IS.tests.resultOf(id, u.id) }));
    const done = rows.filter((x) => x.r);
    const avg = done.length ? Math.round((done.reduce((n, x) => n + x.r.score / x.r.total, 0) / done.length) * 100) : null;
    const help = done.filter((x) => x.r.score / x.r.total < 0.6);
    const err = {}, seen = {};
    for (const { r } of done)
      for (const a of r.answers) {
        const k = `${Math.min(a.a, a.b)}x${Math.max(a.a, a.b)}`;
        seen[k] = (seen[k] || 0) + 1;
        if (!a.ok) err[k] = (err[k] || 0) + 1;
      }
    let heat = '<div class="heat"><span></span>';
    for (let b = 1; b <= 10; b++) heat += `<span class="hl">${b}</span>`;
    for (let a = 1; a <= 10; a++) {
      heat += `<span class="hl">${a}</span>`;
      for (let b = 1; b <= 10; b++) {
        const k = `${Math.min(a, b)}x${Math.max(a, b)}`;
        const rate = seen[k] ? (err[k] || 0) / seen[k] : null;
        heat += `<span class="hc" style="--r:${rate ?? 0}" data-empty="${rate === null}" title="${a} × ${b}: ${seen[k] ? `${err[k] || 0} ошибок из ${seen[k]}` : 'не было'}"></span>`;
      }
    }
    heat += '</div>';
    const weak = Object.entries(err).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const html = `
      <a class="back" href="#/teacher/class/${test.classId}?tab=tests">${IS.icon('chevron-left', 16)} ${esc(cls?.name || 'Класс')}</a>
      <div class="cab-title"><div><h1>${esc(test.title)}</h1><p class="lead">Таблицы ${test.tables.join(', ')} · ${test.count} вопросов · ${test.seconds} с на ответ</p></div>
        <div class="row"><button class="btn ghost" id="csv">${IS.icon('download', 16)} Excel (CSV)</button><button class="btn ghost" onclick="window.print()">${IS.icon('printer', 16)} PDF</button></div></div>
      <div class="kpis three">
        ${K.statTile(done.length, `Прошли из ${students.length}`)}
        ${K.statTile(avg, 'Средний результат, %')}
        ${K.statTile(help.length, 'Нужна помощь, меньше 60%')}
      </div>
      <div class="report-grid">
        <div class="panel"><h2>Результаты</h2>
          <div class="table-wrap"><table class="table" style="margin-top:12px">
            <thead><tr><th>Ученик</th><th class="num">Верно</th><th class="num">%</th><th class="num">Ср. время</th><th>Когда</th></tr></thead>
            <tbody>${rows
              .sort((a, b) => (b.r ? b.r.score / b.r.total : -1) - (a.r ? a.r.score / a.r.total : -1))
              .map(({ u, r }) => {
                if (!r) return `<tr><td><div class="row" style="flex-wrap:nowrap">${IS.ui.avatar(u, 30)}${esc(u.name)}</div></td><td colspan="4" class="muted">не проходил(а)</td></tr>`;
                const p = Math.round((r.score / r.total) * 100);
                const ms = r.answers.reduce((n, a) => n + (a.ms || 0), 0) / (r.answers.length || 1);
                return `<tr class="clickable" data-r="${r.id}"><td><div class="row" style="flex-wrap:nowrap">${IS.ui.avatar(u, 30)}<b>${esc(u.name)}</b></div></td><td class="num">${r.score}/${r.total}</td><td class="num"><span class="badge ${p >= 80 ? 'good' : p < 60 ? 'bad' : ''}">${p}%</span></td><td class="num">${IS.util.seconds(ms)}</td><td class="muted small">${date(r.at, true)}</td></tr>`;
              })
              .join('')}</tbody>
          </table></div>
        </div>
        <div class="panel"><h2>Карта класса</h2><p class="muted small">Чем краснее клетка, тем чаще в ней ошибались.</p>${heat}
          ${weak.length ? `<h3 style="margin-top:18px">Чаще всего ошибались</h3><div class="chips" style="margin-top:8px">${weak.map(([k, n]) => `<span class="badge bad">${k.replace('x', ' × ')} · ${n}</span>`).join('')}</div>` : ''}</div>
      </div>`;
    IS.teacherShell(app, 'tests', html);
    app.querySelector('#csv').addEventListener('click', () =>
      IS.util.downloadCsv(`${test.title}.csv`, [
        ['Ученик', 'Верно', 'Всего', '%', 'Дата', 'Ошибки'],
        ...rows.map(({ u, r }) =>
          r
            ? [u.name, r.score, r.total, Math.round((r.score / r.total) * 100), new Date(r.at).toLocaleString('ru-RU'), r.answers.filter((a) => !a.ok).map((a) => `${a.a}×${a.b}=${a.given ?? '—'}`).join(', ')]
            : [u.name, '', '', '', 'не проходил(а)', ''],
        ),
      ]),
    );
    app.querySelectorAll('[data-r]').forEach((tr) =>
      tr.addEventListener('click', () => {
        const r = done.find((x) => x.r.id === tr.dataset.r).r;
        IS.ui.modal({
          title: IS.auth.user(r.userId)?.name || 'Ответы',
          html: `<div class="answers">${r.answers.map((a) => `<span class="ans ${a.ok ? 'ok' : 'no'}">${a.a} × ${a.b} = ${a.given ?? '—'}${a.ok ? '' : ` <small>(${a.a * a.b})</small>`}</span>`).join('')}</div>`,
        });
      }),
    );
  }, { auth: 'teacher', tab: 'cabinet' });
})();

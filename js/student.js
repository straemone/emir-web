/* Intellect School · Тренажёры — кабинет ученика.
 *   #/            обзор: сегодня, что делать, продолжить, задания, неделя, рейтинг
 *   #/trainers    выбор тренажёра (js/pages.js)
 *   #/my/tasks    задания и контрольные учителя
 *   #/my/awards   ранг и награды
 *   #/my/class    мой класс: рейтинг недели
 *   #/progress    статистика
 *   #/profile     профиль (js/pages.js)
 */
(() => {
  'use strict';
  const IS = window.IS;
  const K = IS.kit;
  const { esc, plural, count, date, pct } = IS.util;
  const STARS = K.STARS;

  // =====================================================================
  // Каркас кабинета
  // =====================================================================
  IS.studentShell = (app, active, html) => {
    const me = IS.auth.current();
    const s = IS.progress.stats();
    const rank = K.rankOf(s.totalStars);
    const openTasks = IS.assignments.mine().filter((a) => !a.complete).length + IS.tests.mine().length;
    const awards = K.achievements(me.id).filter((a) => a.done).length;
    const side = `
      <a class="cab-me" href="#/settings">
        ${IS.ui.avatar(me, 54)}
        <div><b>${esc(me.name)}</b><span class="muted small">${rank.icon} ${esc(rank.title)} · ур. ${rank.level}</span></div>
      </a>
      <div class="cab-xp">
        <div class="row between small"><span>★ ${s.totalStars}</span><span class="muted">${rank.next ? `до «${rank.next.title}» — ${rank.toNext}` : 'высший ранг'}</span></div>
        <div class="bar"><i data-width="${Math.round(rank.ratio * 100)}%"></i></div>
      </div>`;
    return K.shell(app, {
      active,
      side,
      html,
      nav: [
        { id: 'home', href: '#/cabinet', icon: '🏠', label: 'Обзор' },
        { id: 'tasks', href: '#/my/tasks', icon: '📌', label: 'Задания', count: openTasks || '' },
        { id: 'awards', href: '#/my/awards', icon: '🏆', label: 'Награды', count: awards ? `${awards}` : '' },
        { id: 'class', href: '#/my/class', icon: '👥', label: 'Мой класс' },
        { id: 'stats', href: '#/progress', icon: '📈', label: 'Статистика' },
      ],
    });
  };

  // =====================================================================
  // Что сделать сегодня
  // =====================================================================
  function recommendations(me) {
    const s = IS.progress.stats();
    const p = IS.progress.get();
    const recs = [];
    for (const t of IS.tests.mine()) {
      recs.push({ icon: '📝', title: `Контрольная «${t.title}»`, sub: `${t.count} вопросов · ${t.seconds} с на ответ`, href: `#/table/test/${t.id}`, cta: 'Пройти', hot: true });
    }
    for (const a of IS.assignments.mine().filter((x) => !x.complete).slice(0, 2)) {
      recs.push({ icon: '📌', title: a.title, sub: `Задание учителя · осталось ${a.target - a.done} верных${a.due ? ' · до ' + date(a.due) : ''}`, href: `#/${a.trainer}`, cta: 'Делать', hot: a.due && a.due <= IS.util.today() });
    }
    if (s.totalStars === 0) {
      recs.push({ icon: '🚀', title: 'Выбери первый тренажёр', sub: 'Spelling Bee, таблица умножения или Анзан — начни с любого', href: '#/', cta: 'Выбрать' });
    }
    const sbMist = IS.progress.topMistakes(me.id, 'spelling', 3);
    if (sbMist.length) recs.push({ icon: '🐝', title: 'Повтори слова с ошибками', sub: sbMist.map(([w]) => w).join(', '), href: '#/spelling', cta: 'Повторить' });
    const mtMist = IS.progress.topMistakes(me.id, 'table', 3);
    if (mtMist.length) recs.push({ icon: '✦', title: 'Потренируй трудные примеры', sub: mtMist.map(([w]) => w).join(', '), href: '#/table', cta: 'Тренировать' });
    const left = s.goal - s.starsToday;
    if (s.totalStars > 0 && left > 0) {
      const last = p.recent && IS.trainer(p.recent.trainer);
      recs.push({ icon: '🎯', title: `Ещё ${count(left, STARS)} до цели дня`, sub: last ? `Например, в «${last.title}»` : 'В любом тренажёре', href: last ? `#/${last.id}` : '#/', cta: 'Вперёд' });
    }
    const untried = IS.trainers.find((t) => IS.progress.sum(t.id).t === 0);
    if (s.totalStars > 0 && untried) recs.push({ icon: untried.glyph, title: `Попробуй «${untried.title}»`, sub: untried.tagline || '', href: `#/${untried.id}`, cta: 'Открыть' });
    return recs.slice(0, 4);
  }

  // =====================================================================
  // Обзор
  // =====================================================================
  IS.studentHome = (app, me) => {
    const s = IS.progress.stats();
    const p = IS.progress.get();
    const first = me.name.split(' ')[0];
    const left = Math.max(0, s.goal - s.starsToday);
    const recent = p.recent && IS.trainer(p.recent.trainer);
    const recs = recommendations(me);
    const tasks = IS.assignments.mine();
    const awards = K.achievements(me.id);
    const nextAward = awards.filter((a) => !a.done).sort((a, b) => b.cur / b.target - a.cur / a.target)[0];
    const doneAwards = awards.filter((a) => a.done);
    const today = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
    const hour = new Date().getHours();
    const hi = hour < 12 ? 'Доброе утро' : hour < 18 ? 'Привет' : 'Добрый вечер';
    const cls = (me.classIds || []).map((id) => IS.classes.get(id)).filter(Boolean)[0];

    const html = `
      <div class="cab-title">
        <div><span class="eyebrow">${esc(today)}</span><h1>${hi}, ${esc(first)}!</h1>
        <p class="lead">${s.totalStars === 0 ? 'Это твой кабинет. Выбери тренажёр и зажги первую звезду.' : left > 0 ? `Сегодня ${count(s.starsToday, STARS)}. До цели дня — ${left}.` : 'Цель на сегодня выполнена. Так держать! 🌟'}</p></div>
        <div class="goal-big panel">${IS.ui.goalRing(s.starsToday, s.goal, 104)}<div><b>Цель дня</b><span class="muted small">${left > 0 ? `ещё ${count(left, STARS)}` : 'выполнена ✓'}</span></div></div>
      </div>

      <div class="kpis">
        ${K.statTile(s.starsToday, 'звёзд сегодня', '★')}
        ${K.statTile(s.streak, plural(s.streak, ['день подряд', 'дня подряд', 'дней подряд']), '🔥')}
        ${K.statTile(s.totalStars, 'звёзд всего', '🌌')}
        ${K.statTile(s.weekAccuracy, s.weekAccuracy === null ? 'точность за неделю' : '% верно за неделю', '🎯')}
      </div>

      <div class="cab-grid">
        <div class="stack">
          <div class="panel">
            <div class="panel-title"><h2>Что сделать сегодня</h2><span class="muted small">подобрано по твоим ответам</span></div>
            <div class="recs">${recs
              .map((r) => `<a class="rec ${r.hot ? 'hot' : ''}" href="${r.href}" data-spark><span class="rec-icon">${r.icon}</span><div><b>${esc(r.title)}</b><span class="muted small">${esc(r.sub)}</span></div><span class="btn sm ${r.hot ? '' : 'ghost'}">${r.cta} →</span></a>`)
              .join('') || '<p class="muted">Всё сделано! Можно потренироваться в любом тренажёре.</p>'}</div>
          </div>

          ${recent ? `
          <div class="panel glow continue">
            <div class="cont-planet">${IS.ui.planet(recent, { size: 'md' })}</div>
            <div class="cont-body"><span class="eyebrow">Продолжить</span><h2>${esc(recent.title)}</h2>
              <p class="muted">${esc(p.recent.note || recent.tagline || '')} · ${date(p.recent.at, true)}</p>
              <div class="row"><a class="btn" href="#/${recent.id}">Продолжить →</a><a class="btn ghost" href="#/">Другой тренажёр</a></div></div>
          </div>` : ''}

          <div class="panel">
            <div class="panel-title"><h2>Мои тренажёры</h2><a class="link" href="#/">Все →</a></div>
            <div class="mini-trainers">${IS.trainers
              .map((t) => {
                const sm = t.summary(me.id);
                const td = p.days[IS.util.today()]?.by?.[t.id] || [0, 0];
                return `<a class="mini-tr" href="#/${t.id}" data-spark>${IS.ui.planet(t, { size: 'sm', pct: sm.pct })}
                  <div class="mt-body"><div class="row between"><b>${esc(t.title)}</b><span class="muted small">${Math.round(sm.pct * 100)}%</span></div>
                  <div class="bar"><i data-width="${Math.round(sm.pct * 100)}%"></i></div>
                  <span class="muted small">${esc(sm.line)}${td[1] ? ` · сегодня ${td[0]} из ${td[1]}` : ''}</span></div></a>`;
              })
              .join('')}</div>
          </div>
        </div>

        <div class="stack">
          <div class="panel streak-card">
            <h3>🔥 ${count(s.streak, ['день', 'дня', 'дней'])} подряд</h3>
            <p class="muted small">${s.streak === 0 ? 'Позанимайся сегодня — начнётся серия' : s.week.find((d) => d.today)?.done ? 'Не прерывай серию — зайди завтра' : 'Позанимайся сегодня, чтобы серия продолжилась'}</p>
            ${K.weekHtml(s.week)}
          </div>

          <div class="panel">
            <div class="panel-title"><h3>Задания учителя</h3><a class="link" href="#/my/tasks">Все →</a></div>
            ${tasks.length
              ? `<div class="stack">${tasks.slice(0, 3).map((a) => `<a class="task-mini ${a.complete ? 'done' : ''}" href="#/${a.trainer}"><div class="row between"><b>${esc(a.title)}</b><span class="muted small">${a.done}/${a.target}</span></div><div class="bar ${a.complete ? 'good' : ''}"><i data-width="${Math.round(a.ratio * 100)}%"></i></div></a>`).join('')}</div>`
              : `<p class="muted small">${cls ? 'Учитель пока не дал заданий.' : 'Вступи в класс по коду от учителя — здесь появятся его задания.'}</p>${cls ? '' : '<a class="btn sm ghost" href="#/settings?s=class" style="margin-top:10px">Ввести код</a>'}`}
          </div>

          <div class="panel">
            <div class="panel-title"><h3>Награды</h3><a class="link" href="#/my/awards">${doneAwards.length} из ${awards.length} →</a></div>
            <div class="award-row">${doneAwards.slice(-5).map((a) => `<span class="aw-mini" title="${esc(a.title)}">${a.icon}</span>`).join('') || '<span class="muted small">Пока нет — первая уже близко!</span>'}</div>
            ${nextAward ? `<div class="next-award"><span class="aw-mini off">${nextAward.icon}</span><div><b>${esc(nextAward.title)}</b><span class="muted small">${esc(nextAward.desc)}</span><div class="bar"><i data-width="${Math.round((nextAward.cur / nextAward.target) * 100)}%"></i></div></div></div>` : ''}
          </div>

          ${cls ? classTop(cls, me, 5) : ''}
        </div>
      </div>`;
    IS.studentShell(app, 'home', html);
  };

  // Рейтинг класса за неделю
  function weekStars(userId) {
    return IS.progress.statsFor(userId).week.reduce((n, d) => n + d.stars, 0);
  }
  function classTop(cls, me, limit) {
    const rows = IS.classes
      .students(cls.id)
      .map((u) => ({ u, v: weekStars(u.id) }))
      .sort((a, b) => b.v - a.v);
    const list = limit ? rows.slice(0, limit) : rows;
    const myPlace = rows.findIndex((r) => r.u.id === me.id) + 1;
    return `<div class="panel">
      <div class="panel-title"><h3>${esc(cls.name)} · неделя</h3>${limit ? '<a class="link" href="#/my/class">Весь класс →</a>' : ''}</div>
      <ol class="leader">${list
        .map((r, i) => `<li class="${r.u.id === me.id ? 'is-me' : ''}"><span class="place p${i + 1}">${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</span>${IS.ui.avatar(r.u, 32)}<b>${esc(r.u.name)}${r.u.id === me.id ? ' (ты)' : ''}</b><span class="lv">★ ${r.v}</span></li>`)
        .join('')}</ol>
      ${limit && myPlace > limit ? `<p class="muted small">Ты на ${myPlace} месте.</p>` : ''}
    </div>`;
  }

  // =====================================================================
  // Задания
  // =====================================================================
  IS.route('my/tasks', (app) => {
    const me = IS.auth.current();
    const tests = IS.tests.mine();
    const all = IS.assignments.mine();
    const active = all.filter((a) => !a.complete);
    const done = all.filter((a) => a.complete);
    const passed = IS.tests
      .all()
      .filter((t) => (me.classIds || []).includes(t.classId))
      .map((t) => ({ t, r: IS.tests.resultOf(t.id, me.id) }))
      .filter((x) => x.r);
    const html = `
      <div class="cab-title"><div><h1>Задания</h1><p class="lead">Задания и контрольные от учителя. Прогресс считается сам, когда ты тренируешься.</p></div></div>
      ${!(me.classIds || []).length ? `<div class="panel empty"><b>👥</b><h2>Ты пока не в классе</h2><p>Попроси у учителя код из 6 символов и введи его в настройках.</p><a class="btn" href="#/settings?s=class" style="margin-top:16px">Ввести код</a></div>` : ''}
      ${tests.length ? `<h2 class="sec">Контрольные</h2><div class="assign-grid">${tests
        .map((t) => `<a class="panel hover assign test" href="#/table/test/${t.id}" data-spark><span class="test-icon">📝</span>
          <div class="assign-body"><div class="row between"><b>${esc(t.title)}</b><span class="badge gold">${t.result ? 'Пересдача' : 'Новая'}</span></div>
          <span class="muted small">${esc(IS.classes.get(t.classId)?.name || '')} · ${t.count} вопросов · ${t.seconds} с на ответ</span><span class="link">Пройти →</span></div></a>`)
        .join('')}</div>` : ''}
      ${active.length ? `<h2 class="sec">Нужно сделать</h2><div class="assign-grid">${active.map(K.assignmentCard).join('')}</div>` : (me.classIds || []).length ? '<div class="panel empty"><b>✅</b><h2>Все задания сделаны</h2><p>Когда учитель даст новое, оно появится здесь.</p></div>' : ''}
      ${done.length ? `<h2 class="sec">Выполнено</h2><div class="assign-grid">${done.map(K.assignmentCard).join('')}</div>` : ''}
      ${passed.length ? `<h2 class="sec">Мои контрольные</h2><div class="panel"><table class="table"><thead><tr><th>Контрольная</th><th class="num">Результат</th><th>Когда</th></tr></thead><tbody>${passed
        .map(({ t, r }) => { const pc = pct(r.score, r.total); return `<tr><td><b>${esc(t.title)}</b></td><td class="num"><span class="badge ${pc >= 80 ? 'good' : pc < 60 ? 'bad' : ''}">${r.score}/${r.total} · ${pc}%</span></td><td class="muted small">${date(r.at, true)}</td></tr>`; })
        .join('')}</tbody></table></div>` : ''}`;
    IS.studentShell(app, 'tasks', html);
  }, { auth: 'user', tab: 'cabinet' });

  // =====================================================================
  // Награды и ранг
  // =====================================================================
  IS.route('my/awards', (app) => {
    const me = IS.auth.current();
    const s = IS.progress.stats();
    const rank = K.rankOf(s.totalStars);
    const awards = K.achievements(me.id);
    const html = `
      <div class="cab-title"><div><h1>Награды</h1><p class="lead">Звёзды повышают ранг, а награды дают за особые успехи.</p></div></div>
      <div class="panel glow rank-card">
        <div class="rank-big">${rank.icon}</div>
        <div class="rank-body"><span class="eyebrow">Ранг ${rank.level} из ${K.RANKS.length}</span><h2>${esc(rank.title)}</h2>
          <p class="muted">${rank.next ? `Ещё ${count(rank.toNext, STARS)} до ранга «${rank.next.title}»` : 'Ты достиг высшего ранга!'}</p>
          <div class="bar"><i data-width="${Math.round(rank.ratio * 100)}%"></i></div></div>
      </div>
      <div class="rank-ladder">${K.RANKS.map((r, i) => `<div class="rung ${i < rank.level ? 'got' : ''} ${i === rank.level - 1 ? 'cur' : ''}"><span>${r.icon}</span><b>${esc(r.title)}</b><small>★ ${r.at}</small></div>`).join('')}</div>
      <h2 class="sec">Награды · ${awards.filter((a) => a.done).length} из ${awards.length}</h2>
      <div class="award-grid">${awards.sort((a, b) => Number(b.done) - Number(a.done)).map(K.badgeHtml).join('')}</div>`;
    IS.studentShell(app, 'awards', html);
  }, { auth: 'user', tab: 'cabinet' });

  // =====================================================================
  // Мой класс
  // =====================================================================
  IS.route('my/class', (app) => {
    const me = IS.auth.current();
    const classes = (me.classIds || []).map((id) => IS.classes.get(id)).filter(Boolean);
    const html = `
      <div class="cab-title"><div><h1>Мой класс</h1><p class="lead">Рейтинг по звёздам за эту неделю. В понедельник всё начинается заново.</p></div></div>
      ${classes.length
        ? classes.map((c) => `${classTop(c, me, 0)}<div class="panel"><h3>Небо класса за 16 недель</h3><p class="muted small">Сколько звёзд класс зажёг каждый день</p>${K.heatmap(IS.classes.students(c.id).map((u) => u.id))}</div>`).join('')
        : `<div class="panel empty"><b>👥</b><h2>Ты пока не в классе</h2><p>Попроси у учителя код из 6 символов и введи его в настройках.</p><a class="btn" href="#/settings?s=class" style="margin-top:16px">Ввести код</a></div>`}`;
    IS.studentShell(app, 'class', html);
  }, { auth: 'user', tab: 'cabinet' });

  // =====================================================================
  // Статистика
  // =====================================================================
  IS.route('progress', (app) => {
    const me = IS.auth.current();
    if (me.role !== 'student') return IS.go('cabinet');
    const s = IS.progress.stats();
    const all = IS.progress.sum('');
    const cards = IS.trainers
      .map((t) => {
        const sum = t.summary(me.id);
        const tot = IS.progress.sum(t.id);
        const mist = IS.progress.topMistakes(me.id, t.id, 6);
        return `<div class="panel hover trainer-card">
          <div class="row">${IS.ui.planet(t, { size: 'sm', pct: sum.pct })}<div><h3>${esc(t.title)}</h3><span class="muted small">${esc(sum.line)}</span></div><b class="tc-pct">${Math.round(sum.pct * 100)}%</b></div>
          <div class="tc-stats"><span><b>${IS.util.fmt(tot.t)}</b> ответов</span><span><b>${tot.t ? pct(tot.c, tot.t) + '%' : '—'}</b> верно</span></div>
          ${mist.length ? `<div class="tc-mist"><span class="muted small">Чаще всего ошибки:</span><div class="chips">${mist.map(([w, n]) => `<span class="badge bad">${esc(w)} · ${n}</span>`).join('')}</div></div>` : '<span class="muted small">Ошибок пока нет 👌</span>'}
          <a class="btn sm ghost" href="#/${t.id}">Тренироваться →</a>
        </div>`;
      })
      .join('');
    const html = `
      <div class="cab-title"><div><h1>Статистика</h1><p class="lead">Всё, что ты зажёг на своём небе.</p></div></div>
      <div class="kpis">
        ${K.statTile(s.totalStars, 'звёзд всего', '🌌')}
        ${K.statTile(all.t, 'ответов всего', '✍️')}
        ${K.statTile(all.t ? pct(all.c, all.t) : null, all.t ? '% верно за всё время' : 'точность', '🎯')}
        ${K.statTile(K.maxStreak(IS.progress.get()), 'лучшая серия дней', '🔥')}
      </div>
      <div class="panel"><div class="panel-title"><h2>Небо за 16 недель</h2><span class="muted small">каждая клетка — день</span></div>${K.heatmap(me.id)}</div>
      <div class="panel"><div class="panel-title"><h2>Звёзды по дням</h2><span class="muted small">золотые — цель дня выполнена</span></div>${K.dayChart(me.id, 30)}</div>
      <div class="trainer-grid">${cards}</div>`;
    IS.studentShell(app, 'stats', html);
  }, { auth: 'user', tab: 'cabinet' });
})();

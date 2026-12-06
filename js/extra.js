/* Intellect School · Тренажёры — «Рейтинг» (#/rating) и «Помощь» (#/help). */
(() => {
  'use strict';
  const IS = window.IS;
  const { esc, count } = IS.util;

  // =====================================================================
  // Рейтинг: лучшие ученики по звёздам
  // =====================================================================
  const weekStars = (id) => IS.progress.statsFor(id).week.reduce((n, d) => n + d.stars, 0);

  IS.route('rating', (app) => {
    const me = IS.auth.current();
    const period = IS.query().get('p') || 'week';
    const scope = IS.query().get('c') || 'all';
    const myClasses = me.role === 'student' ? (me.classIds || []).map((id) => IS.classes.get(id)).filter(Boolean) : IS.classes.visible(me);
    let students = IS.auth.users().filter((u) => u.role === 'student');
    if (scope !== 'all') students = students.filter((u) => u.classIds.includes(scope));
    const value = (u) => (period === 'week' ? weekStars(u.id) : period === 'today' ? IS.progress.statsFor(u.id).starsToday : IS.progress.statsFor(u.id).totalStars);
    const rows = students.map((u) => ({ u, v: value(u), s: IS.progress.statsFor(u.id), rank: IS.kit.rankOf(IS.progress.statsFor(u.id).totalStars) })).sort((a, b) => b.v - a.v);
    const top = rows.slice(0, 3);
    const myPlace = rows.findIndex((r) => r.u.id === me.id) + 1;
    const q = (p, c) => `#/rating?p=${p}&c=${c}`;
    const podium = [top[1], top[0], top[2]]
      .map((r, i) => (r ? `<div class="pod pod-${[2, 1, 3][i]} ${r.u.id === me.id ? 'is-me' : ''}" style="animation-delay:${[0.15, 0, 0.3][i]}s">
          <span class="pod-medal">${['🥈', '🥇', '🥉'][i]}</span>${IS.ui.avatar(r.u, [64, 84, 58][i])}
          <b>${esc(r.u.name)}</b><span class="muted small">${r.rank.icon} ${esc(r.rank.title)}</span>
          <div class="pod-bar"><span>★ ${r.v}</span></div></div>` : '<div class="pod empty-pod"></div>'))
      .join('');
    app.innerHTML = `
      <section class="wrap rating stagger">
        <div class="hub-head">
          <div><span class="eyebrow">Звёздный рейтинг</span><h1>Рейтинг</h1><p class="lead">Кто зажёг больше всех звёзд. ${me.role === 'student' && myPlace ? `Ты на <b class="gold-text">${myPlace} месте</b>.` : ''}</p></div>
          <div class="row">
            <div class="tabs">
              <a href="${q('today', scope)}" class="${period === 'today' ? 'on' : ''}">Сегодня</a>
              <a href="${q('week', scope)}" class="${period === 'week' ? 'on' : ''}">Неделя</a>
              <a href="${q('all', scope)}" class="${period === 'all' ? 'on' : ''}">Всё время</a>
            </div>
          </div>
        </div>
        ${myClasses.length ? `<div class="chips"><a class="chip ${scope === 'all' ? 'on' : ''}" href="${q(period, 'all')}">Вся школа</a>${myClasses.map((c) => `<a class="chip ${scope === c.id ? 'on' : ''}" href="${q(period, c.id)}">${esc(c.name)}</a>`).join('')}</div>` : ''}
        ${rows.length
          ? `<div class="podium">${podium}</div>
             <div class="panel"><ol class="leader big">${rows
               .map((r, i) => `<li class="${r.u.id === me.id ? 'is-me' : ''}" style="animation-delay:${Math.min(i, 12) * 40}ms"><span class="place">${i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}</span>${IS.ui.avatar(r.u, 38)}
                 <b>${esc(r.u.name)}${r.u.id === me.id ? ' (ты)' : ''}<small class="muted">${r.rank.icon} ${esc(r.rank.title)} · ${esc(r.u.classIds.map((id) => IS.classes.get(id)?.name).filter(Boolean).join(', ') || 'без класса')}</small></b>
                 <span class="muted small hide-m">🔥 ${r.s.streak}</span><span class="lv">★ ${r.v}</span></li>`)
               .join('')}</ol></div>`
          : me.role === 'guest'
            ? '<div class="panel empty"><b>🏆</b><h2>Рейтинг видят ученики и учителя</h2><p>Войди или зарегистрируйся, чтобы увидеть, кто зажёг больше всех звёзд.</p><a class="btn" href="#/login?next=rating">Войти</a></div>'
            : '<div class="panel empty"><b>🏆</b><h2>Пока никого</h2><p>Как только ученики зарегистрируются и позанимаются, здесь появится рейтинг.</p></div>'}
        <p class="muted small center">Рейтинг считается по всем ученикам школы. Неделя начинается в понедельник.</p>
      </section>`;
  }, { tab: 'rating' });

  // =====================================================================
  // Помощь: частые вопросы
  // =====================================================================
  const FAQ = [
    ['Начало', [
      ['Как зарегистрироваться?', 'Нажми «Войти» → «Регистрация». Выбери, кто ты — ученик или учитель, — и заполни имя, логин (латиницей, от 3 символов) и пароль (от 6 символов). Код класса вводить не обязательно.'],
      ['Можно без аккаунта?', 'Да. На главной выбери любой тренажёр и занимайся как гость. Но прогресс гостя не попадёт в кабинет, рейтинг и к учителю.'],
      ['Я забыл пароль', 'Восстановить пароль по почте нельзя: аккаунт создаётся без почты. Если помнишь старый пароль, его можно сменить в «Настройки → Безопасность». Если забыл — попроси учителя, он передаст просьбу администратору сайта.'],
    ]],
    ['Ученику', [
      ['Что такое код класса и где его взять?', 'Это 6 символов, например K7QX2M. Его даёт учитель. Введи код при регистрации или в «Настройки → Мой класс». После этого учитель видит твой прогресс, а ты — его задания и контрольные.'],
      ['Как зажигаются звёзды?', 'Каждый верный ответ в любом тренажёре — одна звезда. Звёзды за день идут в цель дня, за все дни — в ранг. Цель дня можно поменять в «Настройки → Занятия».'],
      ['Что такое серия дней?', 'Сколько дней подряд ты занимаешься. Если пропустить день, серия начнётся заново. Неделя с галочками видна в кабинете.'],
      ['Ранги и награды', 'Ранг растёт от звёзд: Новичок, Пилот, Штурман, Капитан, Командор, Легенда галактики. Награды дают за особые успехи — например, 7 дней подряд или контрольную на 100%. Всё это в «Кабинет → Награды».'],
      ['Где задания учителя?', 'На главной сверху и в «Кабинет → Задания». Прогресс задания считается сам, когда ты тренируешься в нужном тренажёре.'],
    ]],
    ['Учителю', [
      ['Как создать класс?', 'Зарегистрируйтесь как учитель → «Кабинет» → «+ Новый класс». Сайт выдаст код — дайте его ученикам. Код всегда виден на странице класса, нажатие копирует его.'],
      ['Как дать задание?', '«Кабинет» → «Задания» → «+ Новое задание»: класс, тренажёр, что именно (уровень или таблица), сколько верных ответов и срок. Ученики увидят задание у себя.'],
      ['Как провести контрольную?', '«Кабинет» → «Контрольные» → «+ Новая контрольная»: таблицы, число вопросов и секунд на ответ. Ученики проходят её в своём кабинете, вы получаете отчёт с картой ошибок и выгрузкой в Excel.'],
      ['Кто такой завуч?', 'Роль для завуча: видит все классы школы, а не только свои.'],
    ]],
    ['Сайт', [
      ['Где хранятся данные?', 'На сервере. Войди под своим логином на любом устройстве — прогресс, задания и контрольные будут на месте. Без интернета тренироваться тоже можно: ответы сохранятся на сервер, когда связь вернётся. Скачать свои данные можно в «Настройки → Данные».'],
      ['Сайт тормозит', 'Выключи «Живое небо» и «Искры от курсора» в «Настройки → Эффекты». Если в системе включено «уменьшить движение», анимации выключаются сами.'],
      ['Есть ли озвучка?', 'Нет. Spelling Bee показывает перевод, а режим олимпиады рассчитан на жюри, которое читает слово вслух.'],
    ]],
  ];

  IS.route('help', (app) => {
    const q = (IS.query().get('q') || '').toLowerCase();
    app.innerHTML = `
      <section class="wrap narrow help stagger">
        <span class="eyebrow">Помощь</span>
        <h1>Частые вопросы</h1>
        <p class="lead">Как зарегистрироваться, где взять код класса, как дать задание и что делать, если сайт тормозит.</p>
        <input class="input help-search" id="hq" placeholder="Поиск по вопросам…" value="${esc(q)}">
        ${FAQ.map(([group, items]) => `<div class="help-group"><h2>${esc(group)}</h2>${items
          .map(([qq, a]) => `<details class="faq" data-text="${esc((qq + ' ' + a).toLowerCase())}"><summary>${esc(qq)}</summary><p>${esc(a)}</p></details>`)
          .join('')}</div>`).join('')}
        <div class="panel help-cta"><b>Не нашёл ответ?</b><span class="muted">Спроси учителя — он видит твой прогресс и поможет.</span></div>
      </section>`;
    const input = app.querySelector('#hq');
    const filter = () => {
      const v = input.value.trim().toLowerCase();
      app.querySelectorAll('.faq').forEach((d) => {
        const hit = !v || d.dataset.text.includes(v);
        d.style.display = hit ? '' : 'none';
        if (v && hit) d.open = true;
      });
      app.querySelectorAll('.help-group').forEach((g) => (g.style.display = [...g.querySelectorAll('.faq')].some((d) => d.style.display !== 'none') ? '' : 'none'));
    };
    input.addEventListener('input', filter);
    filter();
  }, { tab: 'help' });
})();

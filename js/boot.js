/* Intellect School · Тренажёры — шапка с меню, нижняя панель (телефон) и запуск маршрутов.
 * Меню сверху: Главная · Кабинет · Рейтинг · Помощь · Настройки.
 */
(() => {
  'use strict';
  const IS = window.IS;
  const { esc } = IS.util;

  function menu(kind) {
    const items = [{ tab: 'home', href: '#/', icon: '✦', label: 'Главная' }];
    if (kind !== 'guest') items.push({ tab: 'cabinet', href: '#/cabinet', icon: kind === 'teacher' ? '🎓' : '🧑‍🚀', label: 'Кабинет' });
    items.push({ tab: 'rating', href: '#/rating', icon: '🏆', label: 'Рейтинг' });
    items.push({ tab: 'help', href: '#/help', icon: '❓', label: 'Помощь' });
    if (kind !== 'guest') items.push({ tab: 'settings', href: '#/settings', icon: '⚙️', label: 'Настройки' });
    else items.push({ tab: 'login', href: '#/login', icon: '👤', label: 'Войти' });
    return items;
  }

  function renderTop() {
    const me = IS.auth.current();
    const s = IS.progress.stats();
    const teacher = IS.auth.isTeacher();
    const kind = me.role === 'guest' ? 'guest' : teacher ? 'teacher' : 'student';
    const items = menu(kind);
    document.getElementById('top').innerHTML = `
      <a class="brand" href="#/" data-spark><span class="crest">IS</span><span>Intellect School<small>Тренажёры</small></span></a>
      <nav class="nav" aria-label="Разделы">${items
        .filter((t) => t.tab !== 'login')
        .map((t) => `<a href="${t.href}" data-tab="${t.tab}">${t.label}</a>`)
        .join('')}</nav>
      <div class="top-right">
        ${teacher ? '' : `<span class="pill gold" id="star-pill" title="Звёзды сегодня">★ <span class="star-count">${s.starsToday}</span></span><span class="pill streak-pill" title="Дней подряд">🔥 ${s.streak}</span>`}
        ${kind === 'guest'
          ? '<a class="btn sm" href="#/login">Войти</a>'
          : `<a class="me" href="#/cabinet" title="Мой кабинет">${IS.ui.avatar(me, 38)}<b>${esc(me.name.split(' ')[0])}</b></a>`}
      </div>`;
    document.getElementById('tabbar').innerHTML = items.map((t) => `<a href="${t.href}" data-tab="${t.tab}"><i>${t.icon}</i>${t.label}</a>`).join('');
    IS.ui.setTab(IS.currentTab || '');
  }

  const refreshStars = () => {
    const el = document.querySelector('#star-pill .star-count');
    if (el) el.textContent = IS.progress.stats().starsToday;
  };
  IS.on('star-landed', refreshStars);
  IS.on('answer', ({ correct }) => correct && setTimeout(refreshStars, 1000));
  // Сменился пользователь — перерисовать и шапку, и страницу.
  IS.on('auth', () => {
    renderTop();
    setTimeout(IS.render, 0);
  });
  IS.on('render', renderTop);

  // Страницы с данными класса: перед показом подтянуть свежие данные с сервера.
  const DATA_PAGE = /^(|cabinet|rating|progress|my\/.*|teacher(\/.*)?)$/;
  window.addEventListener('hashchange', async () => {
    if (DATA_PAGE.test(IS.path())) await IS.cloud?.refresh();
    IS.render();
  });
  // Сервер прислал новое — перерисовать, если это не тренажёр и не форма.
  IS.on('cloud-updated', () => {
    renderTop();
    if (DATA_PAGE.test(IS.path())) IS.render();
  });

  renderTop();
  IS.render();
  IS.cloud?.init();
})();

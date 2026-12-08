/* Intellect School · Тренажёры — главная страница: тренажёры (#/).
 * Сначала выбираешь тренажёр (он только подсвечивается и показывает подробности),
 * потом выбираешь режим — и начинаешь. Никаких автопереходов.
 */
(() => {
  'use strict';
  const IS = window.IS;
  const { esc, pct, fmt, date, count } = IS.util;

  /** Описание тренажёров для витрины. Режимы ведут прямо в нужный экран. */
  const INFO = {
    spelling: {
      subject: 'Английский язык',
      who: '1–11 класс · от Kids до Champion',
      time: '5–10 минут',
      about: 'Слова олимпиады Spelling Bee 2026–27. Видишь перевод — пишешь слово по-английски, ошибки подсвечиваются по буквам. Для подготовки к олимпиаде есть режим жюри.',
      skills: ['Правописание', 'Словарный запас', 'Перевод', 'Выступление перед жюри'],
      facts: [['2 469', 'слов'], ['4', 'уровня'], ['14', 'раундов'], ['3', 'режима']],
      modes: [
        { icon: 'pencil-line', title: 'Тренировка', desc: 'Перевод → слово. Подсказка открывает буквы, в конце — «Повторить ошибки».', href: '#/spelling/play' },
        { icon: 'trophy', title: 'Олимпиада', desc: 'Слово на экране для жюри, ученик называет буквы вслух. Клавиши 1 и 2.', href: '#/spelling/olympiad' },
        { icon: 'book-open', title: 'Список слов', desc: 'Все слова уровня с переводом и поиском, отметки «выучено».', href: '#/spelling/words' },
      ],
    },
    table: {
      subject: 'Математика',
      who: '2–5 класс · 8–17 лет',
      time: '3 минуты в день',
      about: 'Таблица умножения как звёздное небо: каждый пример — звезда. Чем увереннее и быстрее ответ, тем ярче она горит. Повторы приходят сами, когда пора.',
      skills: ['Таблица умножения', 'Скорость счёта', 'Приёмы и закономерности'],
      facts: [['100', 'звёзд на карте'], ['4', 'уровня звезды'], ['1–16', 'дней между повторами'], ['25', 'вопросов в проверке']],
      modes: [
        { icon: 'refresh-cw', title: 'Тренировка дня', desc: '20 вопросов: сначала слабые и те, что пора повторить. При ошибке — приём с картинкой.', href: '#/table/daily' },
        { icon: 'library', title: 'Изучение', desc: 'Одна таблица: правило, закономерности и вопросы без таймера.', href: '#/table/study' },
        { icon: 'timer', title: 'Проверка', desc: '25 вопросов по 6 секунд, без подсказок. Узнай, что уже знаешь твёрдо.', href: '#/table/check' },
      ],
    },
    anzan: {
      subject: 'Математика',
      who: '1–6 класс · ментальная арифметика',
      time: '5–15 минут',
      about: 'Числа вспыхивают одно за другим — складываешь и вычитаешь их в уме. После ответа виден разбор по шагам. Есть режим класса для проектора.',
      skills: ['Устный счёт', 'Внимание', 'Память', 'Скорость'],
      facts: [['4', 'готовых уровня'], ['2–30', 'чисел в примере'], ['0,1–9,9 с', 'на число'], ['до 10', 'игроков']],
      modes: [
        { icon: 'zap', title: 'Один пример', desc: 'Отсчёт, вспышки чисел, ответ и разбор. «Повторить этот же» или следующий.', href: '#/anzan/play', anzanMode: 'one' },
        { icon: 'list-checks', title: 'Серия', desc: '5, 10 или 20 примеров подряд, в конце — время и точность.', href: '#/anzan/play', anzanMode: 'series' },
        { icon: 'users', title: 'Режим класса', desc: 'До 10 игроков на одном экране, у каждого свой пример, таблица мест.', href: '#/anzan/class', anzanMode: 'class' },
      ],
    },
  };

  /** Верх главной: гостю — приглашение, ученику — его день, учителю — кабинет. */
  function hero(me) {
    if (me.role === 'guest') {
      return `<div class="hub-hero guest">
        <span class="eyebrow">Intellect School · Бишкек</span>
        <h2>Каждый верный ответ <span class="gold-text">зажигает звезду</span></h2>
        <p class="lead">Слова олимпиады Spelling Bee, таблица умножения и счёт в уме. Попробуй любой тренажёр без аккаунта, а с аккаунтом прогресс сохранится и учитель увидит твои звёзды.</p>
        <div class="row"><a class="btn big" href="#/register">Создать аккаунт</a><a class="btn big ghost" href="#hub-pick" data-scroll>Попробовать без входа</a></div>
      </div>`;
    }
    if (IS.auth.isTeacher()) {
      const classes = IS.classes.visible(me);
      const n = classes.reduce((k, c) => k + IS.classes.students(c.id).length, 0);
      return `<div class="panel hub-hero slim"><div class="row">${IS.ui.avatar(me, 40)}<div><b>${esc(me.name)}</b><span class="muted small">${count(classes.length, ['класс', 'класса', 'классов'])} · ${count(n, ['ученик', 'ученика', 'учеников'])}</span></div></div>
        <a class="btn" href="#/cabinet">Кабинет учителя</a></div>`;
    }
    const s = IS.progress.stats();
    const left = Math.max(0, s.goal - s.starsToday);
    const tasks = IS.assignments.mine().filter((a) => !a.complete).length + IS.tests.mine().length;
    return `<div class="panel hub-hero slim">
      <div class="row">${IS.ui.goalRing(s.starsToday, s.goal, 64)}<div><b>Цель дня</b><span class="muted small">${left ? `Ещё ${count(left, ['звезда', 'звезды', 'звёзд'])}` : 'Выполнена'} · серия ${count(s.streak, ['день', 'дня', 'дней'])}</span></div></div>
      <div class="row">${tasks ? `<a class="btn ghost" href="#/my/tasks">${IS.icon('pin', 16)}Задания <span class="mono muted">${tasks}</span></a>` : ''}<a class="btn" href="#/cabinet">Мой кабинет</a></div>
    </div>`;
  }

  IS.route('', (app) => {
    const me = IS.auth.current();
    const subject = IS.query().get('s') || 'all';
    const list = IS.trainers.filter((t) => subject === 'all' || t.subject === subject);
    const recent = IS.progress.get().recent;
    let selected = IS.query().get('t') || (recent && list.some((t) => t.id === recent.trainer) ? recent.trainer : list[0]?.id);

    app.innerHTML = `
      <section class="wrap hub">
        ${hero(me)}
        <div class="hub-head stagger">
          <div><span class="eyebrow">Звёздная карта</span><h1>Тренажёры</h1>
            <p class="lead">Выбери тренажёр, посмотри свой прогресс и начни с нужного режима</p></div>
          <div class="tabs">
            <a href="#/" class="${subject === 'all' ? 'on' : ''}">Все</a>
            <a href="#/?s=english" class="${subject === 'english' ? 'on' : ''}">Английский</a>
            <a href="#/?s=math" class="${subject === 'math' ? 'on' : ''}">Математика</a>
          </div>
        </div>
        <div class="hub-pick stagger" id="hub-pick">${list
          .map((t) => {
            const s = t.summary(me.id);
            const i = INFO[t.id] || {};
            return `<button class="hub-card ${t.id === selected ? 'on' : ''}" data-t="${t.id}" style="--c:${t.color}" data-spark>
              ${IS.ui.planet(t, { size: 'lg', pct: s.pct })}
              <span class="hub-subject">${esc(i.subject || '')}</span>
              <b>${esc(t.title)}</b>
              <span class="muted small">${esc(s.line)}</span>
              <span class="hub-pct">${Math.round(s.pct * 100)}%</span>
            </button>`;
          })
          .join('')}</div>
        <div id="hub-detail"></div>
        <div class="hub-how stagger">
          <div class="how"><span class="how-n">1</span><h3>Выбери тренажёр</h3><p class="muted">Английский или математика — начать можно с любого</p></div>
          <div class="how"><span class="how-n">2</span><h3>Выбери режим</h3><p class="muted">Тренировка, проверка, олимпиада или игра всем классом</p></div>
          <div class="how"><span class="how-n">3</span><h3>Зажигай звёзды</h3><p class="muted">Каждый верный ответ — звезда. ${me.role === 'student' ? 'Они видны в твоём кабинете и у учителя.' : 'Войди в аккаунт, чтобы прогресс сохранялся.'}</p></div>
        </div>
      </section>`;

    app.querySelector('[data-scroll]')?.addEventListener('click', (e) => {
      e.preventDefault();
      app.querySelector('#hub-pick').scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    const box = app.querySelector('#hub-detail');
    const draw = () => {
      const t = IS.trainer(selected);
      if (!t) return void (box.innerHTML = '');
      const i = INFO[t.id];
      const s = t.summary(me.id);
      const tot = IS.progress.sumFor(me.id, t.id);
      const today = IS.progress.getFor(me.id).days[IS.util.today()]?.by?.[t.id] || [0, 0];
      const mist = IS.progress.topMistakes(me.id, t.id, 5);
      const last = recent && recent.trainer === t.id ? recent : null;
      box.innerHTML = `
        <div class="panel hub-detail" style="--c:${t.color}">
          <div class="hd-main">
            <div class="hd-title">${IS.ui.planet(t, { size: 'md', ring: false })}
              <div><span class="eyebrow">${esc(i.subject)}</span><h2>${esc(t.title)}</h2><span class="muted small">${esc(i.who)} · ${esc(i.time)}</span></div></div>
            <p class="hd-about">${esc(i.about)}</p>
            <div class="chips">${i.skills.map((x) => `<span class="badge">${esc(x)}</span>`).join('')}</div>
            <div class="hd-facts">${i.facts.map(([n, l]) => `<div><b>${esc(n)}</b><span>${esc(l)}</span></div>`).join('')}</div>
          </div>
          <div class="hd-me">
            <h3>${me.role === 'guest' ? 'Прогресс гостя' : 'Твой прогресс'}</h3>
            <div class="hd-ring">${IS.ui.goalRing(Math.round(s.pct * 100), 100, 108).replace(`${Math.round(s.pct * 100)}/100`, `${Math.round(s.pct * 100)}%`)}<div><b>${esc(s.line)}</b><span class="muted small">${last ? `Последний раз: ${esc(last.note || '')} · ${date(last.at, true)}` : 'Здесь ещё нет ответов'}</span></div></div>
            <div class="hd-stats">
              <div><b>${today[0]}</b><span>сегодня верно</span></div>
              <div><b>${fmt(tot.t)}</b><span>ответов всего</span></div>
              <div><b>${tot.t ? pct(tot.c, tot.t) + '%' : '—'}</b><span>точность</span></div>
            </div>
            ${mist.length ? `<span class="muted small">Частые ошибки</span><div class="chips">${mist.map(([w, n]) => `<span class="badge mist"><span class="mono">${esc(w)}</span><small>${n}</small></span>`).join('')}</div>` : ''}
          </div>
        </div>
        <h2 class="hub-modes-title">Выбери режим</h2>
        <div class="hub-modes">${i.modes
          .map((m, k) => `<a class="panel hover hub-mode" href="${m.href}" data-anzan="${m.anzanMode || ''}" style="--c:${t.color};animation-delay:${k * 70}ms" data-spark>
            <span class="hm-icon">${IS.icon(m.icon)}</span><h3>${esc(m.title)}</h3><p class="muted">${esc(m.desc)}</p><span class="btn sm">Начать</span></a>`)
          .join('')}
          <a class="panel hover hub-mode alt" href="#/${t.id}" style="animation-delay:${i.modes.length * 70}ms" data-spark><span class="hm-icon">${IS.icon('sliders-horizontal')}</span><h3>Уровни и настройки</h3><p class="muted">Страница тренажёра: уровень, раунды, свои настройки и статистика</p><span class="btn sm ghost">Открыть</span></a>
        </div>`;
      IS.ui.animateIn(box);
      // Режим Анзана (один пример / серия / класс) запоминаем перед переходом.
      box.querySelectorAll('[data-anzan]').forEach((a) =>
        a.addEventListener('click', () => {
          if (!a.dataset.anzan) return;
          IS.store.set('anzan', { ...IS.store.get('anzan', {}), mode: a.dataset.anzan });
        }),
      );
    };
    draw();

    app.querySelectorAll('[data-t]').forEach((b) =>
      b.addEventListener('click', () => {
        if (selected === b.dataset.t) return box.scrollIntoView({ behavior: 'smooth', block: 'start' });
        selected = b.dataset.t;
        app.querySelectorAll('[data-t]').forEach((x) => x.classList.toggle('on', x.dataset.t === selected));
        box.classList.remove('swap');
        void box.offsetWidth;
        box.classList.add('swap');
        draw();
        history.replaceState(null, '', `#/?${subject !== 'all' ? `s=${subject}&` : ''}t=${selected}`);
        if (window.innerWidth < 760) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }),
    );
  }, { tab: 'home' });
  IS.route('trainers', () => IS.go(''));
})();

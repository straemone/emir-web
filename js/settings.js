/* Intellect School · Тренажёры — отдельная страница «Настройки аккаунта» (#/settings).
 * Разделы: профиль, безопасность, класс, занятия (цель дня), эффекты, данные.
 */
(() => {
  'use strict';
  const IS = window.IS;
  const { esc, date, count } = IS.util;

  IS.route('settings', (app) => {
    const me = IS.auth.current();
    const isStudent = me.role === 'student';
    const classes = isStudent ? (me.classIds || []).map((id) => IS.classes.get(id)).filter(Boolean) : IS.classes.visible(me);
    const prefs = IS.prefs.get();
    const goal = IS.progress.goalOf(me.id);
    const section = IS.query().get('s') || 'profile';
    const SECTIONS = [
      ['profile', 'user-round', 'Профиль'],
      ['security', 'lock', 'Безопасность'],
      ['class', isStudent ? 'users' : 'school', isStudent ? 'Мой класс' : 'Мои классы'],
      ...(isStudent ? [['study', 'target', 'Занятия']] : []),
      ['effects', 'eye', 'Эффекты'],
      ['data', 'database', 'Данные'],
    ];

    app.innerHTML = `
      <section class="wrap settings">
        <div class="set-head">
          ${IS.ui.avatar(me, 72)}
          <div><h1>Настройки аккаунта</h1><p class="lead">${esc(me.name)} · <span class="badge gold">${esc(IS.auth.roleTitle(me.role))}</span> <span class="muted">@${esc(me.login)}</span></p></div>
        </div>
        <div class="set-layout">
          <nav class="set-nav">${SECTIONS.map(([id, icon, label]) => `<a href="#/settings?s=${id}" class="${id === section ? 'on' : ''}"><i>${IS.icon(icon, 18)}</i>${label}</a>`).join('')}
            <button class="set-logout" id="logout"><i>${IS.icon('log-out', 18)}</i>Выйти</button></nav>
          <div class="set-body stagger" id="set-body"></div>
        </div>
      </section>`;
    const body = app.querySelector('#set-body');

    // ----- Профиль -----
    if (section === 'profile') {
      body.innerHTML = `
        <div class="panel">
          <h2>Профиль</h2>
          <p class="muted">Так тебя видят учитель и одноклассники.</p>
          <div class="set-avatar">${IS.ui.avatar(me, 96)}<div><b>Цвет аватара</b>
            <div class="avatar-pick">${[0, 1, 2, 3, 4, 5].map((i) => `<button class="${me.avatar === i ? 'on' : ''}" data-av="${i}" aria-label="Цвет ${i + 1}">${IS.ui.avatar({ ...me, avatar: i }, 44)}</button>`).join('')}</div></div></div>
          <form class="form" id="name-f">
            <label class="field"><span>Имя и фамилия</span><input class="input" name="name" value="${esc(me.name)}" required></label>
            <div class="grid2">
              <label class="field"><span>Логин</span><input class="input" value="${esc(me.login)}" disabled></label>
              <label class="field"><span>Роль</span><input class="input" value="${esc(IS.auth.roleTitle(me.role))}" disabled></label>
            </div>
            <p class="muted small">Аккаунт создан ${date(me.createdAt)}. Логин и роль поменять нельзя.</p>
            <div><button class="btn" type="submit">Сохранить</button></div>
          </form>
        </div>`;
      body.querySelectorAll('[data-av]').forEach((b) =>
        b.addEventListener('click', () => {
          IS.auth.updateProfile({ avatar: Number(b.dataset.av) });
          IS.ui.toast('Цвет сохранён', 'good');
        }),
      );
      body.querySelector('#name-f').addEventListener('submit', (e) => {
        e.preventDefault();
        const name = new FormData(e.target).get('name').trim();
        if (name.length < 2) return IS.ui.toast('Имя слишком короткое', 'bad');
        IS.auth.updateProfile({ name });
        IS.ui.toast('Сохранено', 'good');
      });
    }

    // ----- Безопасность -----
    if (section === 'security') {
      body.innerHTML = `
        <div class="panel">
          <h2>Смена пароля</h2>
          <p class="muted">Нужен текущий пароль. Новый — не короче 6 символов.</p>
          <form class="form" id="pw-f" style="margin-top:16px;max-width:460px">
            <label class="field"><span>Текущий пароль</span><input class="input" type="password" name="old" autocomplete="current-password" required></label>
            <label class="field"><span>Новый пароль</span><input class="input" type="password" name="new1" autocomplete="new-password" required></label>
            <label class="field"><span>Ещё раз новый пароль</span><input class="input" type="password" name="new2" autocomplete="new-password" required></label>
            <div class="form-error" id="pw-err"></div>
            <div><button class="btn" type="submit">Сменить пароль</button></div>
          </form>
        </div>
        <div class="panel">
          <h2>Где хранится аккаунт</h2>
          <p class="muted">Аккаунт и прогресс хранятся на сервере: войди под своим логином на любом компьютере или телефоне — всё будет на месте. Пароль сервер хранит не открытым текстом, а в зашифрованном виде.</p>
        </div>`;
      body.querySelector('#pw-f').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const err = body.querySelector('#pw-err');
        if (f.get('new1') !== f.get('new2')) return void ((err.textContent = 'Новые пароли не совпадают'), IS.fx.shake(e.target));
        try {
          await IS.auth.changePassword(f.get('old'), f.get('new1'));
          e.target.reset();
          err.textContent = '';
          IS.ui.toast('Пароль изменён', 'good');
          IS.fx.burstAt(e.target.querySelector('.btn'), { count: 30 });
        } catch (x) {
          err.textContent = x.message;
          IS.fx.shake(e.target);
        }
      });
    }

    // ----- Класс -----
    if (section === 'class') {
      body.innerHTML = isStudent
        ? `<div class="panel">
            <h2>Мой класс</h2>
            ${classes.length
              ? `<div class="class-list">${classes.map((c) => `<div class="class-chip"><b>${esc(c.name)}</b><span class="muted small">Учитель: ${esc(IS.auth.user(c.ownerId)?.name || '')}</span><button class="btn sm danger" data-leave="${c.id}">Выйти</button></div>`).join('')}</div>`
              : '<p class="muted">Ты пока не в классе. Попроси у учителя код из 6 символов.</p>'}
            <form class="form" id="join-f" style="margin-top:18px;max-width:460px">
              <label class="field"><span>Код класса от учителя</span><input class="input code-input" name="code" placeholder="K7QX2M" maxlength="8"></label>
              <div class="form-error" id="join-err"></div>
              <div><button class="btn" type="submit">Вступить в класс</button></div>
            </form>
          </div>
          <div class="panel"><h2>Что видит учитель</h2><p class="muted">Звёзды, серию дней, точность, прогресс в тренажёрах и частые ошибки. Твой пароль учитель не видит.</p></div>`
        : `<div class="panel">
            <h2>Мои классы</h2>
            ${classes.length
              ? `<div class="class-list">${classes.map((c) => `<a class="class-chip" href="#/teacher/class/${c.id}"><b>${esc(c.name)}</b><span class="code-pill">${esc(c.code)}</span><span class="muted small">${count(IS.classes.students(c.id).length, ['ученик', 'ученика', 'учеников'])}</span></a>`).join('')}</div>`
              : '<p class="muted">Классов пока нет.</p>'}
            <a class="btn" href="#/teacher/classes" style="margin-top:16px">Управлять классами</a>
          </div>`;
      body.querySelector('#join-f')?.addEventListener('submit', (e) => {
        e.preventDefault();
        try {
          const c = IS.auth.joinClass(new FormData(e.target).get('code'));
          IS.fx.confetti();
          IS.ui.toast(`Ты в классе «${c.name}»`, 'good');
          IS.render();
        } catch (x) {
          body.querySelector('#join-err').textContent = x.message;
          IS.fx.shake(e.target);
        }
      });
      body.querySelectorAll('[data-leave]').forEach((b) =>
        b.addEventListener('click', async () => {
          if (await IS.ui.confirm('Выйти из класса? Учитель перестанет видеть твой прогресс.', { ok: 'Выйти', danger: true })) {
            IS.auth.leaveClass(b.dataset.leave);
            IS.render();
          }
        }),
      );
    }

    // ----- Занятия (ученик) -----
    if (section === 'study') {
      body.innerHTML = `
        <div class="panel">
          <h2>Цель дня</h2>
          <p class="muted">Сколько звёзд (верных ответов) ты хочешь собирать каждый день. От цели зависят кольцо на обзоре и серия.</p>
          <div class="goal-pick">${[10, 20, 30, 50, 100]
            .map((g) => `<button class="goal-opt ${g === goal ? 'on' : ''}" data-goal="${g}" data-spark><b>${g}</b><span>${g <= 10 ? 'Спокойно' : g <= 20 ? 'Обычно' : g <= 30 ? 'Усердно' : g <= 50 ? 'Серьёзно' : 'Олимпиада'}</span><small>≈ ${Math.max(3, Math.round(g / 4))} мин</small></button>`)
            .join('')}</div>
        </div>`;
      body.querySelectorAll('[data-goal]').forEach((b) =>
        b.addEventListener('click', () => {
          IS.progress.setGoal(Number(b.dataset.goal));
          body.querySelectorAll('[data-goal]').forEach((x) => x.classList.toggle('on', x === b));
          IS.fx.burstAt(b, { count: 24 });
          IS.ui.toast(`Цель дня: ${b.dataset.goal} звёзд`, 'good');
        }),
      );
    }

    // ----- Эффекты (это устройство) -----
    if (section === 'effects') {
      const toggle = (key, title, desc) =>
        `<label class="set-toggle"><div><b>${title}</b><span class="muted small">${desc}</span></div><span class="switch"><input type="checkbox" data-pref="${key}" ${prefs[key] ? 'checked' : ''}><i></i></span></label>`;
      body.innerHTML = `
        <div class="panel">
          <h2>Эффекты</h2>
          <p class="muted">Настройки этого компьютера. Если сайт тормозит, выключи живое небо.</p>
          <div class="set-toggles">
            ${toggle('cursorFx', 'Искры от курсора', 'Светящийся след, искры при наведении и вспышка при нажатии')}
            ${toggle('skyFx', 'Живое небо', 'Мерцание звёзд, параллакс и падающие звёзды')}
            ${toggle('celebrate', 'Праздничные эффекты', 'Звезда летит в счётчик, конфетти за цель дня')}
          </div>
          <p class="muted small" style="margin-top:14px">Если в системе включено «уменьшить движение», анимации выключаются сами.</p>
        </div>`;
      body.querySelectorAll('[data-pref]').forEach((i) =>
        i.addEventListener('change', () => {
          IS.prefs.set({ [i.dataset.pref]: i.checked });
          IS.ui.toast(i.checked ? 'Включено' : 'Выключено');
        }),
      );
    }

    // ----- Данные -----
    if (section === 'data') {
      body.innerHTML = `
        <div class="panel">
          <h2>Мои данные</h2>
          <p class="muted">Скачай всё, что сайт знает о тебе: прогресс, ответы, настройки — одним файлом.</p>
          <button class="btn ghost" id="export" style="margin-top:14px">${IS.icon('download', 16)} Скачать мои данные (JSON)</button>
        </div>
        <div class="panel danger-zone">
          <h2>Удалить аккаунт</h2>
          <p class="muted">Удалятся аккаунт, прогресс и результаты контрольных — на сервере и на всех устройствах. Вернуть их будет нельзя.</p>
          <form class="form" id="del-f" style="margin-top:14px;max-width:460px">
            <label class="field"><span>Пароль для подтверждения</span><input class="input" type="password" name="pw" autocomplete="current-password" required></label>
            <div class="form-error" id="del-err"></div>
            <div><button class="btn danger" type="submit">Удалить аккаунт навсегда</button></div>
          </form>
        </div>`;
      body.querySelector('#export').addEventListener('click', () => {
        const blob = new Blob([JSON.stringify(IS.auth.exportData(), null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `intellect-school-${me.login}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      });
      body.querySelector('#del-f').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!(await IS.ui.confirm('Точно удалить аккаунт? Это нельзя отменить.', { ok: 'Удалить', danger: true }))) return;
        try {
          await IS.auth.deleteAccount(new FormData(e.target).get('pw'));
          IS.ui.toast('Аккаунт удалён');
          IS.go('');
        } catch (x) {
          body.querySelector('#del-err').textContent = x.message;
          IS.fx.shake(e.target);
        }
      });
    }

    app.querySelector('#logout').addEventListener('click', async () => {
      if (await IS.ui.confirm('Выйти из аккаунта?', { ok: 'Выйти', danger: true })) {
        IS.auth.logout();
        IS.go('');
      }
    });
  }, { auth: 'user', tab: 'settings' });
})();

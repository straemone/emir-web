/* Intellect School · Тренажёры — сервер (Supabase).
 *
 * Как устроено:
 *   • Вход и пароли — Supabase Auth. Логин превращается в адрес вида login@users.intellect-trainers.app,
 *     писем никто не получает: подтверждение почты на сервере выключено.
 *   • Данные — таблица docs (supabase/schema.sql): «коллекция + id + JSON».
 *   • Сайт работает с копией данных в localStorage (IS.db), поэтому всё отрисовывается сразу.
 *     Каждое изменение у вошедшего пользователя через полсекунды уходит на сервер.
 *     Если интернета нет, изменения ждут в очереди и отправятся позже.
 *   • При входе, открытии сайта и переходах по кабинету свежие данные подтягиваются с сервера.
 *
 * Ключ ниже — публичный (publishable): он только открывает доступ к API,
 * а что можно читать и писать, решают правила базы (Row Level Security).
 */
(() => {
  'use strict';
  const IS = window.IS;

  const URL = 'https://eekrufigotmbkgmtiiwd.supabase.co';
  const KEY = 'sb_publishable_aQI82YIX0lasnO-FBY0fCw_4JgO_map';
  const EMAIL_DOMAIN = 'users.intellect-trainers.app';

  const COLLECTIONS = ['users', 'classes', 'assignments', 'tests', 'testResults'];
  /** Чья запись: только свои записи отправляются на сервер. */
  const OWNER_FIELD = { users: 'id', classes: 'ownerId', assignments: 'createdBy', tests: 'createdBy', testResults: 'userId' };
  const PENDING = 'pending';
  const SESSION = 'me';
  const STALE_MS = 15000;

  const client = window.supabase?.createClient
    ? window.supabase.createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'is-auth' } })
    : null;

  const me = () => IS.db.get(SESSION, null);
  const email = (login) => `${login}@${EMAIL_DOMAIN}`;
  const local = (key, value) => IS.db.set(key, value, { local: true });

  /** Ошибку сервера — в понятный текст. */
  function human(err, fallback = 'Не получилось. Попробуй ещё раз.') {
    const code = err?.code || err?.error_code || '';
    const msg = String(err?.message || '');
    if (code === 'user_already_exists' || /already registered/i.test(msg)) return 'Такой логин уже занят';
    if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) return 'Неверный логин или пароль';
    if (code === 'same_password') return 'Новый пароль совпадает со старым';
    if (code === 'weak_password') return `Пароль слишком простой — не короче ${IS.auth.MIN_PASSWORD} символов`;
    if (err?.status === 429 || /rate limit/i.test(msg)) return 'Слишком много попыток. Подожди минуту и попробуй снова.';
    if (/fetch|network|Failed to/i.test(msg)) return 'Нет связи с сервером. Проверь интернет.';
    return fallback;
  }

  // ---------------------------------------------------------------------
  // Очередь изменений → сервер
  // ---------------------------------------------------------------------
  let pending = IS.db.get(PENDING, {}); // { 'col id': { op: 'up' | 'del', col, id, data, v } }
  let version = 0;
  let flushTimer = null;
  let flushing = null;
  let offlineToast = false;

  const savePending = () => local(PENDING, pending);
  function queue(op, col, id, data) {
    pending[`${col} ${id}`] = { op, col, id, data, v: ++version };
    savePending();
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, 600);
  }

  /** Отправить очередь на сервер. */
  async function flush() {
    clearTimeout(flushTimer);
    if (flushing) return flushing;
    if (!client || !me()) return;
    const batch = Object.values(pending);
    if (!batch.length) return;
    flushing = (async () => {
      try {
        const ups = batch.filter((x) => x.op === 'up');
        if (ups.length) {
          const { error } = await client.from('docs').upsert(
            ups.map((x) => ({ col: x.col, id: x.id, data: x.data, shared: true })),
            { onConflict: 'col,id' },
          );
          if (error) throw error;
        }
        const dels = batch.filter((x) => x.op === 'del');
        for (const col of new Set(dels.map((x) => x.col))) {
          const { error } = await client.from('docs').delete().eq('col', col).in('id', dels.filter((x) => x.col === col).map((x) => x.id));
          if (error) throw error;
        }
        // Убрать отправленное, если его не успели изменить ещё раз.
        for (const x of batch) if (pending[`${x.col} ${x.id}`]?.v === x.v) delete pending[`${x.col} ${x.id}`];
        savePending();
        if (offlineToast) IS.ui?.toast('Связь есть — всё сохранено', 'good');
        offlineToast = false;
      } catch (err) {
        if (!offlineToast) IS.ui?.toast('Нет связи с сервером — сохраню, когда появится интернет');
        offlineToast = true;
        console.warn('[cloud] не удалось сохранить', err);
        flushTimer = setTimeout(flush, 10000);
      } finally {
        flushing = null;
      }
    })();
    return flushing;
  }
  window.addEventListener('online', () => flush());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());

  /** IS.db.set сообщает сюда о каждом изменении. */
  function onSet(key, prev, next) {
    const uid = me();
    if (!client || !uid) return;
    if (COLLECTIONS.includes(key)) {
      const field = OWNER_FIELD[key];
      const before = new Map((prev || []).map((x) => [x.id, x]));
      const after = new Map((next || []).map((x) => [x.id, x]));
      for (const [id, item] of after) {
        if (item[field] !== uid) continue; // чужие записи меняет только их владелец
        if (JSON.stringify(before.get(id)) !== JSON.stringify(item)) queue('up', key, id, item);
      }
      for (const id of before.keys()) if (!after.has(id)) queue('del', key, id);
      return;
    }
    const m = /^u:([^:]+):(.+)$/.exec(key);
    if (m && m[1] === uid) queue('up', 'u', `${uid}:${m[2]}`, next);
  }

  // ---------------------------------------------------------------------
  // Сервер → браузер
  // ---------------------------------------------------------------------
  let lastPull = 0;
  let pulling = null;
  const isCloudKey = (k) => COLLECTIONS.includes(k) || (k.startsWith('u:') && !k.startsWith('u:guest:'));

  /** Загрузить все доступные данные. true — если что-то изменилось. */
  async function pull() {
    if (pulling) return pulling;
    if (!client) return false;
    pulling = (async () => {
      try {
        const rows = [];
        for (let from = 0; ; from += 1000) {
          const { data, error } = await client.from('docs').select('col,id,data').order('col').order('id').range(from, from + 999);
          if (error) throw error;
          rows.push(...data);
          if (data.length < 1000) break;
        }
        const next = Object.fromEntries(COLLECTIONS.map((c) => [c, []]));
        for (const r of rows) {
          if (r.col === 'u') next[`u:${r.id}`] = r.data;
          else next[r.col]?.push(r.data);
        }
        // Поверх — то, что ещё не успело уйти на сервер.
        for (const x of Object.values(pending)) {
          if (x.col === 'u') {
            if (x.op === 'up') next[`u:${x.id}`] = x.data;
            continue;
          }
          const list = next[x.col].filter((it) => it.id !== x.id);
          next[x.col] = x.op === 'up' ? [...list, x.data] : list;
        }
        let changed = false;
        for (const [k, v] of Object.entries(next)) {
          if (JSON.stringify(IS.db.get(k)) !== JSON.stringify(v)) {
            local(k, v);
            changed = true;
          }
        }
        for (const k of IS.db.keys()) {
          if (k.startsWith('u:') && !k.startsWith('u:guest:') && !(k in next)) {
            IS.db.remove(k);
            changed = true;
          }
        }
        lastPull = Date.now();
        return changed;
      } finally {
        pulling = null;
      }
    })();
    return pulling;
  }

  /** Убрать из браузера копию данных аккаунта (прогресс гостя и настройки эффектов остаются). */
  function clearLocal() {
    for (const k of IS.db.keys()) if (isCloudKey(k)) IS.db.remove(k);
    IS.db.remove(SESSION);
    pending = {};
    savePending();
  }

  // ---------------------------------------------------------------------
  // Вход
  // ---------------------------------------------------------------------
  async function signUp(login, password, meta) {
    const { data, error } = await client.auth.signUp({ email: email(login), password, options: { data: { ...meta, login } } });
    if (error) throw new Error(human(error));
    if (!data.session) throw new Error('Сервер не открыл вход. Попробуй войти через минуту.');
    local(SESSION, data.user.id);
    return data.user.id;
  }

  async function signIn(login, password) {
    const { data, error } = await client.auth.signInWithPassword({ email: email(login), password });
    if (error) throw new Error(human(error, 'Неверный логин или пароль'));
    if (me() && me() !== data.user.id) clearLocal(); // на этом устройстве был другой аккаунт
    local(SESSION, data.user.id);
    return { id: data.user.id, meta: data.user.user_metadata || {} };
  }

  async function verifyPassword(login, password, message) {
    const { error } = await client.auth.signInWithPassword({ email: email(login), password });
    if (error) throw new Error(error.code === 'invalid_credentials' ? message : human(error));
  }

  async function setPassword(password) {
    const { error } = await client.auth.updateUser({ password });
    if (error) throw new Error(human(error));
  }

  async function deleteMe() {
    const { error } = await client.rpc('delete_me');
    if (error) throw new Error(human(error));
    pending = {};
    savePending();
  }

  async function signOut() {
    try {
      await flush();
    } catch {
      /* что не ушло — пропадёт вместе с выходом */
    }
    clearLocal();
    IS.auth.refresh();
    await client?.auth.signOut({ scope: 'local' }).catch(() => {});
  }

  async function classByCode(code) {
    const { data, error } = await client.rpc('class_by_code', { p_code: String(code || '') });
    if (error) throw new Error(human(error));
    return data;
  }

  // ---------------------------------------------------------------------
  // Запуск: проверить вход и подтянуть данные
  // ---------------------------------------------------------------------
  async function init() {
    if (!client) return;
    const { data } = await client.auth.getSession();
    const session = data?.session;
    if (!session) {
      if (me()) {
        clearLocal();
        if (IS.auth._sync()) IS.emit('auth', IS.auth.current());
      }
      return;
    }
    if (me() !== session.user.id) {
      clearLocal();
      local(SESSION, session.user.id);
    }
    try {
      await flush();
      const changed = await pull();
      const authChanged = IS.auth._sync();
      if (authChanged) IS.emit('auth', IS.auth.current());
      else if (changed) IS.emit('cloud-updated');
    } catch (err) {
      console.warn('[cloud] нет связи, работаю с сохранённой копией', err);
    }
  }

  /** Перед открытием страницы: если данные старые — обновить (не дольше maxWait мс). */
  async function refresh(maxWait = 1500) {
    if (!client || !me() || Date.now() - lastPull < STALE_MS) return false;
    const job = pull()
      .then((changed) => IS.auth._sync() || changed)
      .catch(() => false);
    return Promise.race([job, new Promise((r) => setTimeout(() => r(false), maxWait))]);
  }

  IS.cloud = {
    ready: () => !!client,
    signedIn: () => !!(client && me()),
    onSet,
    flush,
    pull,
    refresh,
    init,
    signUp,
    signIn,
    signOut,
    verifyPassword,
    setPassword,
    deleteMe,
    classByCode,
  };
})();

/* Intellect School · Тренажёры — эффекты.
 *
 *   Небо: звёзды в три слоя с параллаксом, мерцание, падающие звёзды.
 *   Курсор: светящийся след, искры при наведении на кнопки и планеты, вспышка при нажатии.
 *   IS.fx.burst(x, y, opts)   — вспышка искр в точке экрана
 *   IS.fx.burstAt(el, opts)   — вспышка из центра элемента
 *   IS.fx.starFly(el)         — звезда летит от элемента к счётчику звёзд в шапке
 *   IS.fx.confetti()          — праздничный дождь искр
 *   IS.fx.shake(el)           — встряхнуть (неверный ответ)
 *   IS.fx.countUp(el, to)     — число плавно растёт до значения
 *
 * Если в системе включено «уменьшить движение», остаются только короткие вспышки.
 */
(() => {
  'use strict';
  const IS = (window.IS = window.IS || {});
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(pointer: fine)').matches;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);

  const GOLD = ['#ffd98f', '#f2b85b', '#fff3d1', '#ffffff'];
  const MIX = ['#f6cd86', '#f2b85b', '#fff3d1', '#a493ee', '#63c6bd', '#ffffff'];

  // =====================================================================
  // Небо
  // =====================================================================
  const sky = document.createElement('canvas');
  sky.className = 'sky-canvas';
  sky.setAttribute('aria-hidden', 'true');
  const sctx = sky.getContext('2d');
  let W = 0, H = 0;
  let stars = [];
  let shooting = [];
  let mx = 0, my = 0, tx = 0, ty = 0;

  function seedStars() {
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const count = Math.round((W * H) / 5200);
    stars = Array.from({ length: count }, () => {
      const layer = rnd() < 0.6 ? 0 : rnd() < 0.75 ? 1 : 2;
      return {
        x: rnd() * W,
        y: rnd() * H,
        r: [0.6, 1.0, 1.6][layer] * (0.7 + rnd() * 0.6),
        layer,
        a: 0.3 + rnd() * 0.7,
        tw: rnd() * Math.PI * 2,
        sp: 0.6 + rnd() * 1.6,
        hue: rnd() < 0.15 ? (rnd() < 0.5 ? 'gold' : 'blue') : 'white',
      };
    });
  }
  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    for (const c of [sky, fxc]) {
      c.width = W * DPR;
      c.height = H * DPR;
      c.style.width = W + 'px';
      c.style.height = H + 'px';
    }
    sctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    fctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    seedStars();
  }

  function drawSky(t) {
    sctx.clearRect(0, 0, W, H);
    tx += (mx - tx) * 0.04;
    ty += (my - ty) * 0.04;
    const scroll = window.scrollY || 0;
    for (const s of stars) {
      const depth = [6, 14, 26][s.layer];
      let x = s.x - tx * depth;
      let y = s.y - ty * depth - scroll * (0.03 + s.layer * 0.05);
      x = ((x % W) + W) % W;
      y = ((y % H) + H) % H;
      const a = reduce || !prefs.skyFx ? s.a : s.a * (0.55 + 0.45 * Math.sin(t / 1000 * s.sp + s.tw));
      const col = s.hue === 'gold' ? '255,222,160' : s.hue === 'blue' ? '190,210,255' : '255,255,255';
      sctx.fillStyle = `rgba(${col},${a})`;
      sctx.beginPath();
      sctx.arc(x, y, s.r, 0, Math.PI * 2);
      sctx.fill();
      if (s.layer === 2 && a > 0.75) {
        sctx.fillStyle = `rgba(${col},${(a - 0.75) * 0.6})`;
        sctx.fillRect(x - s.r * 2.5, y - 0.4, s.r * 5, 0.8);
        sctx.fillRect(x - 0.4, y - s.r * 2.5, 0.8, s.r * 5);
      }
    }
    // Падающие звёзды
    if (!reduce && prefs.skyFx && Math.random() < 0.0022 && shooting.length < 2) {
      shooting.push({ x: Math.random() * W * 0.8 + W * 0.1, y: Math.random() * H * 0.4, vx: 7 + Math.random() * 5, vy: 3 + Math.random() * 2, life: 1 });
    }
    shooting = shooting.filter((s) => s.life > 0);
    for (const s of shooting) {
      const g = sctx.createLinearGradient(s.x, s.y, s.x - s.vx * 12, s.y - s.vy * 12);
      g.addColorStop(0, `rgba(255,240,210,${s.life})`);
      g.addColorStop(1, 'rgba(255,240,210,0)');
      sctx.strokeStyle = g;
      sctx.lineWidth = 2;
      sctx.beginPath();
      sctx.moveTo(s.x, s.y);
      sctx.lineTo(s.x - s.vx * 12, s.y - s.vy * 12);
      sctx.stroke();
      s.x += s.vx;
      s.y += s.vy;
      s.life -= 0.012;
    }
  }

  // =====================================================================
  // Частицы: искры, вспышки, конфетти
  // =====================================================================
  const fxc = document.createElement('canvas');
  fxc.className = 'fx-canvas';
  fxc.setAttribute('aria-hidden', 'true');
  const fctx = fxc.getContext('2d');
  let parts = [];
  let rings = [];

  function spark(x, y, o = {}) {
    const ang = o.angle ?? Math.random() * Math.PI * 2;
    const sp = (o.speed ?? 1) * (o.v ?? 1 + Math.random() * 4);
    parts.push({
      x, y,
      vx: Math.cos(ang) * sp + (o.vx || 0),
      vy: Math.sin(ang) * sp + (o.vy || 0),
      g: o.gravity ?? 0.06,
      drag: o.drag ?? 0.965,
      life: 1,
      decay: o.decay ?? 0.018 + Math.random() * 0.02,
      size: (o.size ?? 1) * (1.2 + Math.random() * 2.2),
      color: (o.colors || GOLD)[Math.floor(Math.random() * (o.colors || GOLD).length)],
      shape: o.shape || (Math.random() < 0.3 ? 'star' : 'dot'),
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
    });
  }

  function drawStar(ctx, x, y, r, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      ctx.lineTo(0, -r * 2.4);
      ctx.rotate(Math.PI / 4);
      ctx.lineTo(0, -r * 0.6);
      ctx.rotate(Math.PI / 4);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  let fxDirty = false;
  function drawFx(dt = 1) {
    if (!parts.length && !rings.length) {
      if (fxDirty) fctx.clearRect(0, 0, W, H);
      fxDirty = false;
      return;
    }
    fxDirty = true;
    fctx.clearRect(0, 0, W, H);
    fctx.globalCompositeOperation = 'lighter';
    parts = parts.filter((p) => p.life > 0);
    // dt — сколько «нормальных» кадров прошло: на медленном компьютере искры не зависают.
    for (const p of parts) {
      const drag = Math.pow(p.drag, dt);
      p.vx *= drag;
      p.vy = p.vy * drag + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.life -= p.decay * dt;
      fctx.globalAlpha = Math.max(0, p.life);
      fctx.fillStyle = p.color;
      fctx.shadowColor = p.color;
      fctx.shadowBlur = 8;
      if (p.shape === 'star') drawStar(fctx, p.x, p.y, p.size * 0.9, p.rot);
      else {
        fctx.beginPath();
        fctx.arc(p.x, p.y, Math.max(0.1, p.size * p.life + 0.4), 0, Math.PI * 2);
        fctx.fill();
      }
    }
    rings = rings.filter((r) => r.life > 0);
    for (const r of rings) {
      r.r += (r.max - r.r) * Math.min(1, 0.16 * dt);
      r.life -= 0.05 * dt;
      fctx.globalAlpha = Math.max(0, r.life) * 0.5;
      fctx.shadowBlur = 0;
      fctx.strokeStyle = r.color;
      fctx.lineWidth = Math.max(0.1, 2 * r.life);
      fctx.beginPath();
      fctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      fctx.stroke();
    }
    fctx.globalAlpha = 1;
    fctx.shadowBlur = 0;
    fctx.globalCompositeOperation = 'source-over';
  }

  // =====================================================================
  // Курсор: мягкое свечение, след и искры у кнопок
  // =====================================================================
  const glow = document.createElement('div');
  glow.className = 'cursor-glow';
  let cx = -100, cy = -100, gx = -100, gy = -100, lastX = 0, lastY = 0;
  let hoverEl = null, hoverTick = 0;
  const INTERACTIVE = 'a, button, .chip, [data-spark], input, select, label.switch, summary';

  let prefs = { cursorFx: true, skyFx: true, celebrate: true };
  function onMove(e) {
    cx = e.clientX;
    cy = e.clientY;
    mx = (e.clientX / W - 0.5);
    my = (e.clientY / H - 0.5);
    if (reduce || !finePointer || !prefs.cursorFx) return;
    const dx = cx - lastX, dy = cy - lastY;
    const dist = Math.hypot(dx, dy);
    if (dist > 14) {
      const n = Math.min(3, Math.floor(dist / 14));
      for (let i = 0; i < n; i++) {
        spark(cx - (dx * i) / n, cy - (dy * i) / n, { speed: 0.35, gravity: 0.03, decay: 0.035, size: 0.65, vx: -dx * 0.02, vy: -dy * 0.02 });
      }
      lastX = cx;
      lastY = cy;
    }
    const el = e.target.closest?.(INTERACTIVE);
    if (el !== hoverEl) {
      hoverEl = el;
      glow.classList.toggle('big', !!el);
      if (el && el.matches('.btn, [data-spark], .chip, .tabs .on')) burstEdge(el, 7);
    }
  }

  /** Искры по краю элемента — когда наводишь курсор. */
  function burstEdge(el, n = 6) {
    const r = el.getBoundingClientRect();
    if (!r.width) return;
    for (let i = 0; i < n; i++) {
      const side = Math.random();
      const x = side < 0.5 ? r.left + Math.random() * r.width : Math.random() < 0.5 ? r.left : r.right;
      const y = side < 0.5 ? (Math.random() < 0.5 ? r.top : r.bottom) : r.top + Math.random() * r.height;
      const ang = Math.atan2(y - (r.top + r.height / 2), x - (r.left + r.width / 2));
      spark(x, y, { angle: ang, v: 1.2 + Math.random() * 1.6, gravity: 0.02, decay: 0.03, size: 0.7 });
    }
  }

  function onDown(e) {
    if (e.button && e.button !== 0) return;
    if (!prefs.cursorFx) return;
    const onButton = e.target.closest?.('.btn, [data-spark], .chip');
    burst(e.clientX, e.clientY, { count: onButton ? 26 : 14, speed: onButton ? 1.15 : 0.8 });
  }

  // =====================================================================
  // Публичные эффекты
  // =====================================================================
  function burst(x, y, o = {}) {
    const n = reduce ? Math.min(8, o.count || 24) : o.count || 24;
    for (let i = 0; i < n; i++) spark(x, y, { ...o, angle: (Math.PI * 2 * i) / n + Math.random() * 0.4 });
    rings.push({ x, y, r: 4, max: (o.ring || 44) * (o.speed || 1), life: 1, color: (o.colors || GOLD)[0] });
  }
  function burstAt(el, o = {}) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2, o);
  }

  /** Звезда летит от элемента к счётчику звёзд. */
  function starFly(fromEl) {
    const target = document.getElementById('star-pill');
    if (!prefs.celebrate) return target?.classList.add('bump');
    const from = fromEl?.getBoundingClientRect?.();
    if (!target || !from) return;
    const to = target.getBoundingClientRect();
    const x0 = from.left + from.width / 2, y0 = from.top + from.height / 2;
    burst(x0, y0, { count: 18, speed: 1 });
    if (reduce) return target.classList.add('bump');
    const star = document.createElement('div');
    star.className = 'fly-star';
    star.innerHTML = IS.star ? IS.star(24) : '★';
    document.body.appendChild(star);
    const x1 = to.left + 22, y1 = to.top + to.height / 2;
    const midX = (x0 + x1) / 2 + (Math.random() - 0.5) * 160, midY = Math.min(y0, y1) - 120;
    const t0 = performance.now(), dur = 820;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      const x = (1 - e) * (1 - e) * x0 + 2 * (1 - e) * e * midX + e * e * x1;
      const y = (1 - e) * (1 - e) * y0 + 2 * (1 - e) * e * midY + e * e * y1;
      star.style.transform = `translate(${x}px, ${y}px) scale(${1.4 - k * 0.6}) rotate(${k * 360}deg)`;
      if (k < 0.92 && Math.random() < 0.7) spark(x, y, { speed: 0.3, gravity: 0.02, decay: 0.05, size: 0.6 });
      if (k < 1) requestAnimationFrame(step);
      else {
        star.remove();
        burst(x1, y1, { count: 12, speed: 0.6, ring: 24 });
        target.classList.remove('bump');
        void target.offsetWidth;
        target.classList.add('bump');
        IS.emit('star-landed');
      }
    };
    requestAnimationFrame(step);
  }

  function confetti() {
    if (!prefs.celebrate) return;
    const n = reduce ? 20 : 160;
    for (let i = 0; i < n; i++) {
      setTimeout(() => {
        spark(Math.random() * W, -10, {
          angle: Math.PI / 2 + (Math.random() - 0.5) * 0.8,
          v: 2 + Math.random() * 4,
          gravity: 0.08,
          drag: 0.985,
          decay: 0.006 + Math.random() * 0.006,
          size: 1.3,
          colors: MIX,
          shape: Math.random() < 0.5 ? 'star' : 'dot',
        });
      }, Math.random() * 900);
    }
    burst(W / 2, H / 2, { count: 40, speed: 2, colors: MIX, ring: 60 });
  }

  function shake(el) {
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  function countUp(el, to, ms = 900) {
    if (!el) return;
    const from = Number(el.dataset.from || 0);
    if (reduce || to === from) return void (el.textContent = IS.util.fmt(to));
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / ms);
      el.textContent = IS.util.fmt(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  IS.fx = { burst, burstAt, burstEdge, starFly, confetti, shake, countUp };

  // =====================================================================
  // Запуск
  // =====================================================================
  // Небо перерисовываем не каждый кадр: мерцанию хватает ~12 кадров в секунду,
  // параллаксу при движении мыши — ~30. Так сайт не тормозит на слабых школьных компьютерах.
  let lastSky = -1e9, movedAt = 0;
  window.addEventListener('pointermove', () => (movedAt = performance.now()), { passive: true });
  window.addEventListener('scroll', () => (movedAt = performance.now()), { passive: true });
  let lastT = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    try {
      frameStep(t);
    } catch (e) {
      // Сбой отрисовки одного кадра не должен останавливать небо и искры.
      parts = [];
      rings = [];
      console.warn(e);
    }
  }
  function frameStep(t) {
    const dt = lastT ? Math.min(4, (t - lastT) / 16.7) : 1;
    lastT = t;
    const moving = t - movedAt < 1500 || shooting.length;
    // Если живое небо выключено — рисуем его редко (раз в 2 секунды), без мерцания.
    if (t - lastSky > (!prefs.skyFx ? 2000 : moving ? 33 : 85)) {
      lastSky = t;
      drawSky(t);
    }
    drawFx(dt);
    glow.style.display = prefs.cursorFx ? '' : 'none';
    if (finePointer && !reduce && prefs.cursorFx) {
      gx += (cx - gx) * 0.22;
      gy += (cy - gy) * 0.22;
      glow.style.transform = `translate(${gx}px, ${gy}px)`;
      // Пока курсор над кнопкой — она понемногу искрит.
      if (hoverEl && hoverEl.matches('.btn, [data-spark]') && ++hoverTick % 9 === 0) burstEdge(hoverEl, 1);
    }
  }

  function start() {
    if (IS.prefs) {
      prefs = IS.prefs.get();
      IS.on('prefs', (p) => (prefs = p));
    }
    document.body.prepend(sky);
    document.body.appendChild(fxc);
    if (finePointer && !reduce) document.body.appendChild(glow);
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    document.addEventListener('mouseleave', () => {
      cx = cy = -100;
    });
    // Каждый верный ответ — звезда летит в счётчик.
    IS.on?.('answer', ({ correct, el }) => {
      if (correct) starFly(el || document.activeElement || document.querySelector('.prompt'));
    });
    IS.on?.('goal', () => {
      setTimeout(() => {
        confetti();
        IS.ui?.toast('Цель дня выполнена', 'good');
      }, 700);
    });
    requestAnimationFrame(loop);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

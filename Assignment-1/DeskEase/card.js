/* DeskEase – the break card (used in pages via shadow DOM, the break window and the library). */
(function (root) {
  const DE = (root.DeskEase = root.DeskEase || {});

  const ICONS = {
    leaf: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14Z" fill="currentColor" opacity=".9"/><path d="M5 19 13 11" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>',
    heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" fill="currentColor"/></svg>',
    shuffle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h3c5 0 5 10 10 10h3M17 14l3 3-3 3M4 17h3c1.6 0 2.6-1 3.4-2.3M13.6 9.3C14.4 8 15.4 7 17 7h3M17 4l3 3-3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    min: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    drop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3s-6 7-6 11a6 6 0 0 0 12 0c0-4-6-11-6-11Z" fill="currentColor"/></svg>',
    eyeoff: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 6.1A9.7 9.7 0 0 1 12 6c5 0 9 6 9 6a16 16 0 0 1-2.6 3.2M6.2 7.6C4.2 9.1 3 12 3 12s4 6 9 6c1.4 0 2.7-.4 3.8-1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12s4-6 9-6 9 6 9 6-4 6-9 6-9-6-9-6Z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/></svg>',
    person: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2.4" fill="currentColor"/><path d="M12 9v6M7 21l5-6 5 6M6 11l6-2 6 2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  DE.ICONS = ICONS;

  DE.cardCSS = `
  :host{all:initial}
  .de-wrap{${DE.themeCSS}
    font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",Arial,sans-serif;color:var(--de-text);
    -webkit-font-smoothing:antialiased}
  @media (prefers-color-scheme:dark){.de-wrap{${DE.themeDarkCSS}}}
  .de-wrap *{box-sizing:border-box}
  ${DE.figureCSS}
  .de-card{width:320px;max-width:calc(100vw - 24px);background:var(--de-bg);border:1px solid var(--de-border);border-radius:20px;
    box-shadow:0 18px 50px -12px rgba(15,23,42,.35),0 4px 14px rgba(15,23,42,.08);overflow:hidden;
    animation:de-in .55s cubic-bezier(.2,1.2,.3,1) both;transform-origin:bottom right}
  .de-left .de-card{transform-origin:bottom left}
  .de-card.de-out{animation:de-out .35s ease-in both}
  @keyframes de-in{from{opacity:0;transform:translateY(24px) scale(.92)}to{opacity:1;transform:none}}
  @keyframes de-out{to{opacity:0;transform:translateY(16px) scale(.94)}}
  .de-head{display:flex;align-items:center;gap:8px;padding:12px 12px 0 14px}
  .de-logo{width:22px;height:22px;border-radius:7px;background:var(--de-accent);color:#fff;display:grid;place-items:center;flex:none}
  .de-logo svg{width:14px;height:14px}
  .de-kind{font-weight:650;font-size:13px;letter-spacing:.01em;white-space:nowrap}
  .de-badge{white-space:nowrap;display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:600;padding:3px 8px;border-radius:999px;
    background:var(--de-accent-soft);color:var(--de-accent-strong)}
  .de-badge svg{width:12px;height:12px}
  .de-spacer{flex:1}
  .de-icon-btn{all:unset;cursor:pointer;width:28px;height:28px;border-radius:9px;display:grid;place-items:center;color:var(--de-muted)}
  .de-icon-btn:hover{background:var(--de-bg2);color:var(--de-text)}
  .de-icon-btn:focus-visible,.de-btn:focus-visible,.de-link:focus-visible,.de-pill:focus-visible{outline:2px solid var(--de-accent);outline-offset:2px}
  .de-icon-btn svg{width:16px;height:16px}
  .de-stage{position:relative;margin:10px 12px 0;height:190px;border-radius:16px;
    background:radial-gradient(120% 90% at 50% 0%,var(--de-accent-soft) 0%,var(--de-bg2) 60%);overflow:hidden}
  .de-stage .de-fig{padding:6px 10px 4px}
  .de-count{position:absolute;top:10px;right:10px;min-width:54px;height:54px;border-radius:50%;display:none;place-items:center;
    background:var(--de-bg);box-shadow:0 4px 14px rgba(15,23,42,.12);font-weight:700;font-size:15px;font-variant-numeric:tabular-nums}
  .de-count svg{position:absolute;inset:0;width:54px;height:54px;transform:rotate(-90deg)}
  .de-count circle{fill:none;stroke-width:4}
  .de-count .de-track{stroke:var(--de-line)}
  .de-count .de-prog{stroke:var(--de-accent);stroke-linecap:round;transition:stroke-dashoffset 1s linear}
  .de-running .de-count{display:grid}
  .de-body{padding:12px 16px 4px}
  .de-title{margin:0 0 4px;font-size:17px;font-weight:700;letter-spacing:-.01em}
  .de-how{margin:0 0 10px;color:var(--de-text);opacity:.85}
  .de-why{display:flex;gap:8px;align-items:flex-start;padding:9px 11px;border-radius:12px;background:var(--de-bg2);color:var(--de-muted);font-size:12.5px}
  .de-why svg{width:15px;height:15px;color:var(--de-glow);flex:none;margin-top:2px}
  .de-why b{color:var(--de-text);font-weight:650}
  .de-meter{display:flex;align-items:center;gap:6px;margin-top:10px;color:var(--de-muted);font-size:12px}
  .de-drops{display:flex;gap:3px;flex-wrap:wrap}
  .de-drops svg{width:14px;height:14px;color:var(--de-line)}
  .de-drops svg.on{color:var(--de-water)}
  .de-actions{display:flex;gap:8px;padding:12px 16px 6px}
  .de-btn{all:unset;cursor:pointer;flex:1;text-align:center;padding:10px 8px;border-radius:12px;font-weight:650;font-size:13px;white-space:nowrap;
    background:var(--de-bg2);color:var(--de-text);border:1px solid var(--de-border);transition:transform .12s,background .15s}
  .de-btn:hover{background:var(--de-line)}
  .de-btn:active{transform:scale(.97)}
  .de-btn.de-primary{background:var(--de-accent);color:#fff;border-color:transparent;flex:1.4}
  .de-btn.de-primary:hover{background:var(--de-accent-strong)}
  .de-btn.de-square{flex:none;width:42px;padding:10px 0;display:grid;place-items:center}
  .de-btn.de-square svg{width:17px;height:17px}
  .de-foot{display:flex;justify-content:space-between;align-items:center;padding:0 16px 12px}
  .de-link{all:unset;cursor:pointer;color:var(--de-muted);font-size:12px;padding:4px 2px}
  .de-link:hover{color:var(--de-text);text-decoration:underline}
  .de-note{font-size:11px;color:var(--de-muted)}
  /* done */
  .de-done{display:none;flex-direction:column;align-items:center;text-align:center;padding:26px 18px 22px}
  .de-is-done .de-main{display:none}
  .de-is-done .de-done{display:flex}
  .de-check{width:86px;height:86px;position:relative}
  .de-check svg{width:86px;height:86px}
  .de-check .c{fill:var(--de-accent);transform-origin:center;animation:de-pop .5s cubic-bezier(.2,1.6,.4,1) both}
  .de-check .k{fill:none;stroke:#fff;stroke-width:6;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:60;stroke-dashoffset:60;animation:de-draw .45s .3s ease-out forwards}
  @keyframes de-pop{from{transform:scale(0)}to{transform:scale(1)}}
  @keyframes de-draw{to{stroke-dashoffset:0}}
  .de-spark{position:absolute;left:50%;top:50%;width:8px;height:8px;border-radius:50%;opacity:0;animation:de-spark .9s .25s ease-out forwards}
  @keyframes de-spark{0%{opacity:1;transform:translate(-50%,-50%) rotate(var(--a)) translateY(0) scale(1)}100%{opacity:0;transform:translate(-50%,-50%) rotate(var(--a)) translateY(-62px) scale(.4)}}
  .de-done h3{margin:14px 0 4px;font-size:18px}
  .de-done p{margin:0;color:var(--de-muted);font-size:13px}
  /* minimized pill */
  .de-pill{all:unset;cursor:pointer;display:none;align-items:center;gap:8px;padding:9px 14px 9px 10px;border-radius:999px;background:var(--de-bg);
    border:1px solid var(--de-border);box-shadow:0 10px 30px -10px rgba(15,23,42,.35);font-weight:650;font-size:13px;color:var(--de-text);
    animation:de-in .45s cubic-bezier(.2,1.2,.3,1) both}
  .de-pill .de-logo{animation:de-breathe 2.4s ease-in-out infinite}
  @keyframes de-breathe{50%{transform:scale(1.15)}}
  .de-is-min .de-card{display:none}
  .de-is-min .de-pill{display:inline-flex}
  @media (prefers-reduced-motion:reduce){.de-card,.de-pill,.de-check .c,.de-pill .de-logo{animation:none}.de-check .k{stroke-dashoffset:0;animation:none}.de-spark{display:none}}
  `;

  const fmt = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function chime(enabled, notes) {
    if (!enabled) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      (notes || [660, 880]).forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        const t = ctx.currentTime + i * 0.18;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
        o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 1);
      });
      setTimeout(() => ctx.close(), 2000);
    } catch (e) { /* audio not allowed – ignore */ }
  }
  DE.chime = chime;

  /**
   * createCard(rootNode, opts)
   * opts: { kind: 'move'|'eyes'|'water', exercise, stats:{moves, water, waterGoal}, settings:{sound, position},
   *         onAction(act, data) -> Promise|any, onClose(), demo }
   */
  DE.createCard = function (rootNode, opts) {
    const settings = opts.settings || {};
    let ex = opts.exercise;
    let timer = null, minTimer = null, remaining = 0, closed = false;

    const style = document.createElement('style');
    style.textContent = DE.cardCSS;
    const wrap = document.createElement('div');
    wrap.className = 'de-wrap' + (settings.position === 'left' ? ' de-left' : '');
    rootNode.appendChild(style);
    rootNode.appendChild(wrap);

    const kindLabel = { move: 'Movement break', eyes: 'Eye break', water: 'Water reminder' }[opts.kind] || 'Break';

    function badge() {
      if (opts.kind === 'water') return '<span class="de-badge">' + ICONS.drop + 'Hydrate</span>';
      const icon = ex.level === 'invisible' ? ICONS.eyeoff : ex.level === 'subtle' ? ICONS.eye : ICONS.person;
      return '<span class="de-badge" title="How noticeable this move is">' + icon + DE.LEVEL_LABELS[ex.level] + '</span>';
    }

    function waterMeter() {
      const s = opts.stats || {};
      const goal = s.waterGoal || 8, n = s.water || 0;
      let d = '';
      for (let i = 0; i < goal; i++) d += ICONS.drop.replace('<svg', '<svg class="' + (i < n ? 'on' : '') + '"');
      return '<div class="de-meter"><div class="de-drops">' + d + '</div><span>' + n + ' / ' + goal + ' today</span></div>';
    }

    function render() {
      const isWater = opts.kind === 'water';
      const secs = ex.seconds || 30;
      wrap.innerHTML =
        '<div class="de-card" role="dialog" aria-live="polite" aria-label="DeskEase ' + esc(kindLabel) + '">' +
        '<div class="de-main">' +
        '<div class="de-head"><span class="de-logo">' + ICONS.leaf + '</span><span class="de-kind">' + kindLabel + '</span>' + badge() +
        '<span class="de-spacer"></span>' +
        '<button class="de-icon-btn" data-act="minimize" aria-label="Minimize" title="Minimize">' + ICONS.min + '</button>' +
        '<button class="de-icon-btn" data-act="close" aria-label="Close" title="Close">' + ICONS.close + '</button></div>' +
        '<div class="de-stage">' + DE.renderFigure(ex) +
        '<div class="de-count" aria-hidden="true"><svg viewBox="0 0 54 54"><circle class="de-track" cx="27" cy="27" r="24"/><circle class="de-prog" cx="27" cy="27" r="24" stroke-dasharray="150.8" stroke-dashoffset="0"/></svg><span class="de-time">' + fmt(secs) + '</span></div></div>' +
        '<div class="de-body"><h3 class="de-title">' + esc(ex.name) + '</h3><p class="de-how">' + esc(ex.how) + '</p>' +
        '<div class="de-why">' + ICONS.heart + '<span><b>Why it helps:</b> ' + esc(ex.why) + '</span></div>' +
        (isWater ? waterMeter() : '') + '</div>' +
        '<div class="de-actions">' +
        (isWater
          ? '<button class="de-btn de-primary" data-act="drank">I drank a glass</button><button class="de-btn" data-act="snooze">Snooze 15 min</button>'
          : '<button class="de-btn de-primary" data-act="start">Start · ' + fmt(secs) + '</button><button class="de-btn" data-act="snooze">Snooze 10 min</button>' +
            (opts.kind === 'move' ? '<button class="de-btn de-square" data-act="another" title="Show a different move" aria-label="Show a different move">' + ICONS.shuffle + '</button>' : '')) +
        '</div>' +
        '<div class="de-foot"><button class="de-link" data-act="skip">Skip this one</button><span class="de-note">' + (opts.demo ? 'Preview' : 'Gentle, never painful') + '</span></div>' +
        '</div>' +
        '<div class="de-done"><div class="de-check"><svg viewBox="0 0 86 86"><circle class="c" cx="43" cy="43" r="38"/><path class="k" d="M27 44 L38 55 L60 32"/></svg>' + sparks() + '</div><h3 class="de-done-title">Nice work!</h3><p class="de-done-sub"></p></div>' +
        '</div>' +
        '<button class="de-pill" data-act="expand"><span class="de-logo">' + ICONS.leaf + '</span>' + (isWater ? 'Water break ready' : 'Stretch break ready') + '</button>';
      reduceMotion();
      armMinimize();
    }

    function sparks() {
      const colors = ['var(--de-accent)', 'var(--de-glow)', 'var(--de-water)', '#facc15'];
      let s = '';
      for (let i = 0; i < 10; i++) s += '<i class="de-spark" style="--a:' + i * 36 + 'deg;background:' + colors[i % 4] + '"></i>';
      return s;
    }

    function reduceMotion() {
      try {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          wrap.querySelectorAll('svg.de-fig').forEach((s) => s.pauseAnimations && s.pauseAnimations());
        }
      } catch (e) {}
    }

    function armMinimize() {
      clearTimeout(minTimer);
      if (opts.demo) return;
      // If ignored for 2 minutes, shrink into a small pill so it never nags.
      minTimer = setTimeout(() => { if (!timer) wrap.classList.add('de-is-min'); }, 120000);
    }

    const $ = (sel) => wrap.querySelector(sel);

    function startTimer() {
      const total = ex.seconds || 30;
      remaining = total;
      clearTimeout(minTimer);
      $('.de-card').classList.add('de-running');
      const prog = $('.de-prog'), time = $('.de-time');
      const btn = $('[data-act="start"]');
      btn.textContent = 'I’m done';
      btn.dataset.act = 'finish';
      const snooze = $('[data-act="snooze"]');
      if (snooze) { snooze.textContent = 'Stop'; snooze.dataset.act = 'stop'; }
      const tick = () => {
        time.textContent = fmt(remaining);
        prog.style.strokeDashoffset = String(150.8 * (1 - remaining / total));
        if (remaining <= 0) { finish(); return; }
        remaining--;
        timer = setTimeout(tick, 1000);
      };
      tick();
    }

    function stopTimer() {
      clearTimeout(timer); timer = null;
    }

    function celebrate(title, sub) {
      stopTimer();
      clearTimeout(minTimer);
      $('.de-done-title').textContent = title;
      $('.de-done-sub').textContent = sub;
      $('.de-card').classList.add('de-is-done');
      chime(settings.sound, [523, 659, 784]);
      setTimeout(close, 2600);
    }

    async function finish() {
      const res = await Promise.resolve(opts.onAction && opts.onAction('done', { exerciseId: ex.id }));
      const n = res && typeof res.moves === 'number' ? res.moves : null;
      const label = opts.kind === 'eyes' ? 'eye break' : 'move';
      celebrate('Nice work!', n ? n + ' ' + label + (n === 1 ? '' : 's') + ' today – your body thanks you.' : 'Your body thanks you.');
    }

    function close() {
      if (closed) return;
      closed = true;
      stopTimer(); clearTimeout(minTimer);
      const card = $('.de-card');
      if (card && !wrap.classList.contains('de-is-min')) {
        card.classList.add('de-out');
        setTimeout(() => opts.onClose && opts.onClose(), 340);
      } else {
        opts.onClose && opts.onClose();
      }
    }

    wrap.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const act = b.dataset.act;
      if (act === 'start') { chime(settings.sound, [587]); startTimer(); }
      else if (act === 'finish') finish();
      else if (act === 'stop') { stopTimer(); render(); }
      else if (act === 'minimize') wrap.classList.add('de-is-min');
      else if (act === 'expand') { wrap.classList.remove('de-is-min'); armMinimize(); }
      else if (act === 'close' || act === 'skip') { opts.onAction && opts.onAction('skip', { exerciseId: ex.id }); close(); }
      else if (act === 'snooze') {
        opts.onAction && opts.onAction('snooze', { minutes: opts.kind === 'water' ? 15 : 10 });
        close();
      } else if (act === 'another') {
        const next = await Promise.resolve(opts.onAction && opts.onAction('another', { exerciseId: ex.id }));
        if (next && next.exercise) { ex = DE.getExercise(next.exercise) || ex; render(); }
      } else if (act === 'drank') {
        const res = await Promise.resolve(opts.onAction && opts.onAction('drank', {}));
        const n = res && typeof res.water === 'number' ? res.water : (opts.stats && opts.stats.water || 0) + 1;
        const goal = (res && res.waterGoal) || (opts.stats && opts.stats.waterGoal) || 8;
        celebrate('Refreshing!', 'Glass ' + n + ' of ' + goal + ' today.' + (n >= goal ? ' Goal reached 🎉' : ''));
      }
    });

    render();
    chime(settings.sound, [660, 880]);
    return { close, element: wrap };
  };
})(typeof self !== 'undefined' ? self : this);

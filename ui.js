/* ui.js — واجهة لودو لولو */
(function () {
  'use strict';
  const G = window.LudoGame;
  const $ = id => document.getElementById(id);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const CELL = 100 / 15;
  const BUILD_VERSION = '10.13';

  /* ---------- فحص التحديثات (GitHub Pages بيعمل كاش 10 دقائق) ---------- */
  function seenVersion() {
    try { return localStorage.getItem('ludo_seen_version') || ''; } catch (e) { return ''; }
  }
  function markSeen(v) {
    try { localStorage.setItem('ludo_seen_version', v); } catch (e) {}
  }
  function showUpdateBar(v) {
    if ($('update-bar')) return;
    const d = document.createElement('div');
    d.id = 'update-bar';
    d.textContent = '🎉 في تحديث جديد — دوس هنا بعد ما تخلص الجيم';
    d.addEventListener('click', () => { markSeen(v); location.href = location.pathname + '?r=' + Date.now(); });
    document.body.appendChild(d);
  }
  async function checkUpdate() {
    try {
      const r = await fetch('version.txt', { cache: 'no-store' });
      const v = (await r.text()).trim();
      if (!v) return;
      if (v === BUILD_VERSION) {
        // اللاعب على آخر نسخة: اقفل التنبيه نهائيًا لصالح النسخة دي
        const bar = $('update-bar');
        if (bar) bar.remove();
        markSeen(v);
        return;
      }
      // نسخة قديمة: نبهه مرة واحدة بس لكل نسخة جديدة
      if (seenVersion() !== v) showUpdateBar(v);
    } catch (e) {}
  }
  function initVersioning() {
    const v = document.createElement('div');
    v.className = 'ver';
    v.textContent = 'v' + BUILD_VERSION;
    document.body.appendChild(v);
    checkUpdate();
    setInterval(checkUpdate, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
  }

  let mode = null;          // 'host' | 'guest' | 'local'
  let myIdx = 0;
  let names = ['هادي', 'لولو'];
  let state = G.createGame();
  let code = null;
  let cellEls = {};         // "r,c" -> div
  let trackCells = {};      // abs track idx -> div (لخانات الهدايا المتحركة)
  let lastRolls = [null, null];
  let lastDoubled = [false, false]; // آخر رمية لكل لاعب كانت مضاعفة؟
  let animating = false;

  /* ---------- أصوات بسيطة ---------- */
  let actx = null;
  function beep(freq, dur, type, when) {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      const t = actx.currentTime + (when || 0);
      const o = actx.createOscillator();
      const g = actx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(actx.destination);
      o.start(t); o.stop(t + dur);
    } catch (e) {}
  }
  function knock(freq, dur, when, vol) {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      const t = actx.currentTime + (when || 0);
      const o = actx.createOscillator();
      const g = actx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(freq, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.35), t + dur);
      g.gain.setValueAtTime(vol || 0.4, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(actx.destination);
      o.start(t); o.stop(t + dur + 0.02);
    } catch (e) {}
  }
  const sndDice = () => { knock(600, 0.06); knock(850, 0.06, 0.08); knock(700, 0.07, 0.16); };
  const sndStep = () => knock(820, 0.06, 0, 0.5);
  const sndLand = () => { knock(430, 0.1, 0, 0.5); knock(215, 0.14, 0.02, 0.3); };
  const sndSpawn = () => { knock(320, 0.08, 0, 0.45); knock(560, 0.07, 0.1); knock(840, 0.09, 0.2); };
  const sndMove = () => knock(500, 0.09);
  const sndCapture = () => { beep(320, 0.12, 'sawtooth'); beep(180, 0.2, 'sawtooth', 0.1); };
  const sndGift = () => { beep(660, 0.1, 'sine'); beep(880, 0.14, 'sine', 0.1); };
  const sndWin = () => [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.22, 'sine', i * 0.16));

  /* ---------- قطع البيدق SVG ---------- */
  const PAWN_COLORS = [
    { light: '#ff8787', mid: '#e03131', dark: '#8f1414' },  // red
    { light: '#ffe066', mid: '#f5b301', dark: '#9c6d00' }   // yellow
  ];
  function pawnSVG(pi) {
    const c = PAWN_COLORS[pi];
    const gid = 'pg' + pi;
    return '<svg viewBox="0 0 40 40" style="width:100%;height:100%">' +
      '<defs><radialGradient id="' + gid + '" cx="35%" cy="28%" r="80%">' +
      '<stop offset="0%" stop-color="' + c.light + '"/>' +
      '<stop offset="55%" stop-color="' + c.mid + '"/>' +
      '<stop offset="100%" stop-color="' + c.dark + '"/>' +
      '</radialGradient></defs>' +
      '<path d="M14.5 15.5 C12.5 20 10.5 24.5 9.5 28.5 C7.5 29.8 6 31.8 6 33.8 C6 36.8 12.2 38.5 20 38.5 C27.8 38.5 34 36.8 34 33.8 C34 31.8 32.5 29.8 30.5 28.5 C29.5 24.5 27.5 20 25.5 15.5 Z" fill="url(#' + gid + ')" stroke="' + c.dark + '" stroke-width="1.2"/>' +
      '<circle cx="20" cy="10" r="6.5" fill="url(#' + gid + ')" stroke="' + c.dark + '" stroke-width="1.2"/>' +
      '<ellipse cx="17" cy="8" rx="2.5" ry="1.7" fill="#fff" opacity="0.75"/>' +
      '<path d="M15 18.5 C14 22.5 13.5 26 13.2 29" stroke="#fff" stroke-width="1.5" fill="none" opacity="0.3" stroke-linecap="round"/>' +
      '</svg>';
  }
  // نسخة واحدة من البيدق لكل لاعب (مش بنعمل parse للـ SVG كل مرة)
  const PAWN_SVG = [pawnSVG(0), pawnSVG(1)];

  /* ---------- نرد بالنقاط ---------- */
  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function setPips(container, v, dbl) {
    if (!container) return;
    let box = container.querySelector('.pips');
    if (v && (v > 6 || dbl)) { // رمية مضاعفة: اعرض الرقم مع ⚡ عشان تبان إنها مضاعفة
      if (box) box.remove();
      let n = container.querySelector('.dice-num');
      if (!n) { n = document.createElement('div'); n.className = 'dice-num'; container.appendChild(n); }
      n.textContent = v + (dbl ? '⚡' : '');
      n.classList.toggle('dbl', !!dbl);
      if (container.id === 'dice-pips') syncDiceCube(v, dbl);
      return;
    }
    const dn = container.querySelector('.dice-num');
    if (dn) dn.remove();
    if (!box) {
      box = document.createElement('div');
      box.className = 'pips';
      container.appendChild(box);
    }
    if (!box.children.length) {
      for (let i = 0; i < 9; i++) {
        const p = document.createElement('div');
        p.className = 'pip';
        box.appendChild(p);
      }
    }
    const on = v ? PIPS[v] : [];
    Array.prototype.forEach.call(box.children, (p, i) => {
      p.classList.toggle('on', on.indexOf(i) !== -1);
    });
    if (container.id === 'dice-pips') syncDiceCube(v, false);
  }

  /* ---------- نرد 3D (مكعب) ---------- */
  const CUBE_ROT = {
    1: 'rotateX(-16deg) rotateY(20deg)',
    2: 'rotateX(-16deg) rotateY(-70deg)',
    3: 'rotateX(-106deg) rotateY(20deg)',
    4: 'rotateX(74deg) rotateY(20deg)',
    5: 'rotateX(-16deg) rotateY(110deg)',
    6: 'rotateX(-16deg) rotateY(200deg)'
  };
  function syncDiceCube(v, dbl) {
    const dice = $('dice');
    if (!dice) return;
    const cube = dice.querySelector('.cube');
    if (!cube) return;
    const num = dice.querySelector('.cube-num');
    if (v && (v > 6 || dbl)) {
      cube.style.transform = CUBE_ROT[Math.min(6, v)];
      if (num) { num.textContent = dbl ? v + '⚡' : v; num.classList.remove('hidden'); }
      return;
    }
    if (num) num.classList.add('hidden');
    cube.style.transform = v ? CUBE_ROT[v] : CUBE_ROT[1];
  }
  function buildCube() {
    const dice = $('dice');
    if (!dice || dice.querySelector('.cube')) return;
    const cube = document.createElement('div');
    cube.className = 'cube';
    for (let v = 1; v <= 6; v++) {
      const f = document.createElement('div');
      f.className = 'face f' + v;
      const box = document.createElement('div');
      box.className = 'pips';
      for (let i = 0; i < 9; i++) {
        const p = document.createElement('div');
        p.className = 'pip' + (PIPS[v].indexOf(i) !== -1 ? ' on' : '');
        box.appendChild(p);
      }
      f.appendChild(box);
      cube.appendChild(f);
    }
    const num = document.createElement('div');
    num.className = 'cube-num hidden';
    dice.appendChild(cube);
    dice.appendChild(num);
    syncDiceCube(null);
  }

  /* ---------- وضع 3D ---------- */
  function apply3dMode(on) {
    document.body.classList.toggle('mode-3d', on);
    const b = $('btn-3d');
    if (b) b.textContent = on ? '🧊 3D' : '▦ مسطّح';
    try { localStorage.setItem('ludo-3d', on ? '1' : '0'); } catch (e) {}
  }

  /* ---------- بناء الرقعة ---------- */
  const DECOR = {
    homeGreen: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
    homeBlue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
    startGreen: [1, 8],
    startBlue: [13, 6],
    // الرقعة LTR: الأحمر فوق الشمال، بيته بيمشي يمين
    arrows: { '7,0': ['arrow-r', 'ac-red'], '0,7': ['arrow-d', 'ac-green'], '8,14': ['arrow-l', 'ac-yellow'], '14,7': ['arrow-u', 'ac-blue'] }
  };

  function addOverlay(cls, name, nameId) {
    const ov = document.createElement('div');
    ov.className = cls;
    if (cls.indexOf('quad-overlay') !== -1) {
      const panel = document.createElement('div');
      panel.className = 'quad-panel';
      ov.appendChild(panel);
    }
    if (name != null) {
      const n = document.createElement('div');
      n.className = 'qname';
      if (nameId) n.id = nameId;
      n.textContent = name;
      ov.appendChild(n);
    }
    $('board').appendChild(ov);
  }

  function buildBoard() {
    const board = $('board');
    board.innerHTML = '';
    cellEls = {};
    const info = G.boardInfo();
    const decorHome = {};
    DECOR.homeGreen.forEach(([r, c]) => decorHome[r + ',' + c] = 'home-green');
    DECOR.homeBlue.forEach(([r, c]) => decorHome[r + ',' + c] = 'home-blue');
    const decorStart = {};
    decorStart[DECOR.startGreen.join(',')] = 'start-green';
    decorStart[DECOR.startBlue.join(',')] = 'start-blue';

    for (let r = 0; r < 15; r++) {
      for (let c = 0; c < 15; c++) {
        const d = document.createElement('div');
        const key = r + ',' + c;
        d.className = 'cell';
        const cell = info[key];
        if (cell) {
          if (cell.kind === 'track') {
            d.classList.add('track');
            if (cell.safe) d.classList.add('safe');
            if (cell.start === 0) d.classList.add('start-red');
            if (cell.start === 1) d.classList.add('start-yellow');
            if (cell.safe && cell.start === -1) d.classList.add('safe-mark');
            trackCells[cell.idx] = d;
          } else if (cell.kind === 'home') {
            // خامس خانة (k=5) جزء من مربع الوسط، مش متلونة
            if (cell.k < 5) d.classList.add(cell.player === 0 ? 'home-red' : 'home-yellow');
          }
          // spot و center: فاضي، الشكل جاي من الطبقات
        } else if (decorHome[key]) {
          d.classList.add(decorHome[key]);
        } else if (decorStart[key]) {
          d.classList.add(decorStart[key]);
        }
        if (DECOR.arrows[key]) d.classList.add('arrow', ...DECOR.arrows[key]);
        board.appendChild(d);
        cellEls[key] = d;
      }
    }

    // طبقات البيوت الأربعة + الوسط
    addOverlay('quad-overlay quad-tl q-red', names[0], 'qname0');
    addOverlay('quad-overlay quad-tr q-green');
    addOverlay('quad-overlay quad-bl q-blue');
    addOverlay('quad-overlay quad-br q-yellow', names[1], 'qname1');
    const center = document.createElement('div');
    center.className = 'center-overlay';
    board.appendChild(center);
  }

  /* ---------- الرسم ---------- */
  // القطع بتتعاد استخدامها (مش بنبنيها من الأول كل رسمة): أسرع بكتير على الموبايل
  const tokenEls = {};
  let lastGiftKey = '';
  function tokenEl(pi, ti) {
    const key = pi + '-' + ti;
    let t = tokenEls[key];
    if (!t) {
      t = document.createElement('div');
      t.className = 'token pt' + pi;
      t.dataset.tok = ti;
      t.innerHTML = PAWN_SVG[pi];
      t.addEventListener('click', () => { if (t.classList.contains('movable')) doMove(ti); });
      tokenEls[key] = t;
    }
    return t;
  }
  function setText(el, s) { if (el && el.textContent !== s) el.textContent = s; }

  function render(justMoved) {
    // خانات الهدايا بتتنقل: بنلمسها بس لما تتغير فعلاً
    const gs = state.giftSquares || G.GIFT_SQUARES;
    const gkey = gs.join(',');
    if (gkey !== lastGiftKey) {
      lastGiftKey = gkey;
      Object.keys(trackCells).forEach(idx => trackCells[idx].classList.toggle('gift-cell', gs.indexOf(+idx) !== -1));
    }
    const movable = new Set(canAct() && !animating ? G.legalMoves(state) : []);

    state.players.forEach((pl, pi) => {
      pl.tokens.forEach((rel, ti) => {
        const [r, c] = G.tokenCell(pi, ti, rel);
        const cell = cellEls[r + ',' + c];
        if (!cell) return;
        const t = tokenEl(pi, ti);
        t.style.visibility = '';
        t.classList.remove('captured-anim');
        // درع الحماية: دايرة حماية حوالين القطع اللي على الطريق
        const wantRing = !!(state.shield && state.shield[pi] && rel >= 0 && rel <= 50);
        const ring = t.querySelector('.shield-ring');
        if (wantRing && !ring) {
          const sp = document.createElement('span');
          sp.className = 'shield-ring';
          t.appendChild(sp);
        } else if (!wantRing && ring) ring.remove();
        t.classList.toggle('just-moved', !!(justMoved && justMoved.player === pi && justMoved.token === ti));
        t.classList.toggle('movable', pi === state.turn && movable.has(ti));
        if (t.parentNode !== cell) cell.appendChild(t); // نقل القطعة، مش بناءها من جديد
      });
    });

    // كروت اللاعبين + أسماء البيوت
    $('pcard0').classList.toggle('active', state.turn === 0 && state.winner == null);
    $('pcard1').classList.toggle('active', state.turn === 1 && state.winner == null);
    // علامة "الدور ملغي" على اللي عليه هدية التعطيل
    if (state.skip) {
      $('pcard0').classList.toggle('skipped', !!state.skip[0]);
      $('pcard1').classList.toggle('skipped', !!state.skip[1]);
    }
    setText($('pcard0').querySelector('.pname'), names[0]);
    setText($('pcard1').querySelector('.pname'), names[1]);
    setText($('qname0'), names[0]);
    setText($('qname1'), names[1]);
    setPips($('mdice0'), lastRolls[0], lastDoubled[0]);
    setPips($('mdice1'), lastRolls[1], lastDoubled[1]);
    renderGifts(0);
    renderGifts(1);
    // رصيد الكوينز
    if (state.coins) {
      setText($('pcoins0'), '🪙 ' + state.coins[0]);
      setText($('pcoins1'), '🪙 ' + state.coins[1]);
    }

    // النرد والزرار
    setPips($('dice-pips'), state.dice, state.dice != null && lastDoubled[state.turn]);
    $('btn-roll').disabled = !canAct() || animating || state.rolled || state.winner != null;

    // رسالة الدور
    if (state.winner != null) setText($('turn-msg'), '');
    else if (animating) setText($('turn-msg'), '');
    else if (canAct()) setText($('turn-msg'), state.rolled ? 'اختار قطعة وحركها' : 'دورك يا ' + names[state.turn] + ' 🎲');
    else setText($('turn-msg'), 'دور ' + names[state.turn] + '… استنى');
    resetIdle();
  }

  function canAct() {
    if (mode === 'local') return true;
    return state.turn === myIdx;
  }

  function toast(msg, ms) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('hidden'), ms || 1800);
  }

  /* ---------- الهدايا ---------- */
  const giftSig = ['', ''];
  function renderGifts(pi) {
    const box = $('pgifts' + pi);
    if (!box) return;
    const list = (state.gifts ? state.gifts[pi] : []) || [];
    const sig = list.join(',') + '|' + canAct() + animating + state.turn + state.rolled + state.winner +
      JSON.stringify([!!(state.doubleNext && state.doubleNext[pi]), !!(state.controlPending && state.controlPending[pi]),
        !!(state.shield && state.shield[pi]), !!(state.extraRoll && state.extraRoll[pi])]);
    if (sig === giftSig[pi]) return; // مفيش تغيير: مش بنعيد بناء الشيبس
    giftSig[pi] = sig;
    box.innerHTML = '';
    const counts = {};
    (state.gifts ? state.gifts[pi] : []).forEach(g => { counts[g] = (counts[g] || 0) + 1; });
    Object.keys(counts).forEach(g => {
      const b = document.createElement('button');
      b.className = 'gchip';
      b.textContent = G.GIFT_INFO[g].icon + (counts[g] > 1 ? '×' + counts[g] : '');
      b.title = G.GIFT_INFO[g].ar;
      const armed = (g === 'double' && state.doubleNext[pi]) || (g === 'control' && state.controlPending[pi]) ||
                    (g === 'shield' && state.shield[pi]) || (g === 'bonus' && state.extraRoll[pi]);
      const usable = canAct() && !animating && state.turn === pi && state.winner == null && !armed && (g === 'bonus' || g === 'coins' || !state.rolled);
      if (usable) b.addEventListener('click', () => doUseGift(g));
      else { b.classList.add('off'); b.addEventListener('click', () => toast(giftBlockReason(), 2200)); }
      box.appendChild(b);
    });
  }

  function giftBlockReason() {
    if (mode !== 'local' && state.turn !== myIdx) return 'استنى دور ' + names[state.turn] + ' 🙂';
    if (state.rolled) return 'الهدية دي بتتستخدم قبل الرمية — استعملها في دورك الجاي';
    return 'الهدية دي شغالة بالفعل ✅';
  }

  function doUseGift(g) {
    const res = G.useGift(state, g);
    if (!res.events.length || res.events[0].type === 'invalid') return;
    state = res.state;
    sndGift();
    const info = G.GIFT_INFO[g];
    toast('🎁 ' + info.ar + ' شغالة! ' + info.icon, 2200);
    if (g === 'control') setTimeout(() => toast('🎯 دوس ارمي واختار رقمك'), 2300);
    broadcast(res.events);
    render();
  }

  /* ---------- إيموجي طاير: حب + رخم ---------- */
  const EMOTE_GROUPS = [
    { label: 'حب 💕', items: ['❤️', '🌹', '😘', '🥰', '💖', '🍫', '🎉', '🌟', '💋', '💞', '😍', '🤗', '🥹', '🫶'] },
    { label: 'رخم 😜', items: ['💣', '🍌', '🍅', '🥚', '🧨', '🐸', '🤡', '👻', '🐍', '🐷', '🙈', '😝', '🥴', '🐭'] }
  ];
  const PRANK_EMOTES = EMOTE_GROUPS[1].items;

  function closeEmotePicker() {
    document.querySelectorAll('.emote-pop').forEach(el => el.remove());
    document.removeEventListener('click', emotePopAway);
  }
  function emotePopAway(e) {
    const pop = document.querySelector('.emote-pop');
    if (!pop) return;
    if (Date.now() - (pop._openedAt || 0) < 400) return; // تجاهل صدى أول ضغطة على الموبايل
    if (pop.contains(e.target)) return;
    if (e.target.closest && e.target.closest('.pgift')) return; // زرار الهدية نفسه بيتعامل معاها
    closeEmotePicker();
  }
  function openEmotePicker(pi, anchor) {
    if (mode !== 'local' && pi !== myIdx) { toast('ده زرار التاني 🙂'); return; }
    if (document.querySelector('.emote-pop')) { closeEmotePicker(); return; } // ضغطة تانية تقفله
    const btn = anchor || $('gift' + pi);
    if (!btn) return;
    const pop = document.createElement('div');
    pop.className = 'emote-pop';
    pop._openedAt = Date.now();
    EMOTE_GROUPS.forEach(g => {
      const lab = document.createElement('div');
      lab.className = 'ep-label';
      lab.textContent = g.label;
      pop.appendChild(lab);
      const row = document.createElement('div');
      row.className = 'ep-row';
      g.items.forEach(e => {
        const b = document.createElement('button');
        b.className = 'ep-item';
        b.textContent = e;
        b.addEventListener('click', () => { closeEmotePicker(); sendEmote(pi, e); });
        row.appendChild(b);
      });
      pop.appendChild(row);
    });
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect();
    const pw = pop.offsetWidth, ph = pop.offsetHeight;
    pop.style.left = Math.min(Math.max(8, r.left + r.width / 2 - pw / 2), innerWidth - pw - 8) + 'px';
    let top = r.top - ph - 8;
    if (top < 8) top = r.bottom + 8;
    pop.style.top = top + 'px';
    setTimeout(() => document.addEventListener('click', emotePopAway), 0);
  }

  /* ---------- تأثير الإيموجي على صورة التاني ---------- */
  const EMOTE_FX = {
    '💣': ['💥', 'avfx-bomb', 'fx-quake'],
    '🍅': ['🍅', 'avfx-splat', 'fx-wobble'],
    '🥚': ['🍳', 'avfx-drip', 'fx-wobble'],
    '🍌': ['🍌', 'avfx-slide', 'fx-slip'],
    '🧨': ['✨', 'avfx-spark', 'fx-quake'],
    '🐸': ['🐸', 'avfx-hop', 'fx-bounce-av'],
    '🐍': ['🐍', 'avfx-sway', 'fx-shiver'],
    '🤡': ['🤡', 'avfx-pop', 'fx-spin'],
    '👻': ['👻', 'avfx-boo', 'fx-shiver'],
    '🐷': ['🐷', 'avfx-pop', 'fx-bounce-av'],
    '🙈': ['🙈', 'avfx-pop', 'fx-shiver'],
    '😝': ['😝', 'avfx-pop', 'fx-wobble'],
    '🥴': ['🥴', 'avfx-pop', 'fx-spin'],
    '🐭': ['🐭', 'avfx-hop', 'fx-shiver']
  };
  const AVFX_LOVE = ['❤️', 'avfx-love', 'fx-glow'];
  const AVFX_CLASSES = ['fx-quake', 'fx-wobble', 'fx-slip', 'fx-spin', 'fx-shiver', 'fx-bounce-av', 'fx-glow'];

  function avatarFx(emoji, toPi) {
    const card = $('pcard' + toPi);
    const av = card && card.querySelector('.avatar');
    if (!av) return;
    const fx = EMOTE_FX[emoji] || AVFX_LOVE;
    const r = av.getBoundingClientRect();
    const o = document.createElement('div');
    o.className = 'av-fx ' + fx[1];
    o.textContent = fx[0];
    o.style.left = (r.left + r.width / 2) + 'px';
    o.style.top = (r.top + r.height / 2) + 'px';
    document.body.appendChild(o);
    av.classList.remove.apply(av.classList, AVFX_CLASSES);
    void av.offsetWidth;
    av.classList.add(fx[2]);
    sndGift();
    if (fx[1] === 'avfx-bomb') {
      // فلاش قوي لحظة الانفجار + دخان بعده
      const flash = document.createElement('div');
      flash.className = 'av-fx avfx-flash';
      flash.style.left = o.style.left;
      flash.style.top = o.style.top;
      document.body.appendChild(flash);
      setTimeout(() => flash.remove(), 500);
      setTimeout(() => { o.textContent = '💨'; o.classList.add('avfx-smoke'); }, 800);
    }
    setTimeout(() => { o.remove(); av.classList.remove(fx[2]); }, 1700);
  }

  function sendEmote(pi, emoji) {
    if (mode !== 'local' && pi !== myIdx) { toast('ده زرار التاني 🙂'); return; }
    showEmote(emoji, pi);
    if (mode !== 'local') Net.send({ type: 'emote', emoji, from: pi });
  }

  /* ---------- هدايا بالكوينز على صورة التاني ---------- */
  const COIN_GIFTS = [
    { e: '☕', ar: 'قهوة', c: 40 },
    { e: '🍭', ar: 'مصاصة', c: 45 },
    { e: '🌹', ar: 'وردة', c: 50 },
    { e: '🎈', ar: 'بالونة', c: 60 },
    { e: '🍫', ar: 'شوكولاتة', c: 75 },
    { e: '🌷', ar: 'توليب', c: 90 },
    { e: '🧸', ar: 'دبدوب', c: 100 },
    { e: '⭐', ar: 'نجمة', c: 120 },
    { e: '🕯️', ar: 'شمعة', c: 130 },
    { e: '💐', ar: 'باقة ورد', c: 150 },
    { e: '🎂', ar: 'تورتة', c: 200 },
    { e: '🎧', ar: 'سماعة', c: 250 },
    { e: '💍', ar: 'خاتم', c: 300 },
    { e: '🍽️', ar: 'عشاء', c: 350 },
    { e: '👑', ar: 'تاج', c: 400 },
    { e: '🌙', ar: 'ليلة رومانسية', c: 500 }
  ];
  let coinTarget = null;

  function onGiftBtn(pi) {
    // زرار الهدية على كارتي أنا = إيموجي مجاني، على كارت التاني = هدية بالكوينز
    if (mode === 'local') { openCoinPicker(state.turn === pi ? 1 - pi : pi); return; }
    if (pi === myIdx) openEmotePicker(pi);
    else openCoinPicker(pi);
  }

  function openCoinPicker(target) {
    coinTarget = target;
    const from = (mode === 'local') ? 1 - target : myIdx;
    $('cp-title').textContent = 'ابعت هدية لـ ' + names[target] + ' 🎁';
    $('cp-coins').textContent = '🪙 ' + (state.coins ? state.coins[from] : 0);
    const grid = $('cp-grid');
    grid.innerHTML = '';
    COIN_GIFTS.forEach(g => {
      const b = document.createElement('button');
      b.className = 'cp-item';
      b.innerHTML = '<span class="cp-e">' + g.e + '</span><span class="cp-ar">' + g.ar + '</span><span class="cp-c">🪙 ' + g.c + '</span>';
      b.addEventListener('click', () => sendCoinGift(g));
      grid.appendChild(b);
    });
    $('coin-picker').classList.remove('hidden');
  }

  function sendCoinGift(g) {
    $('coin-picker').classList.add('hidden');
    const from = (mode === 'local') ? 1 - coinTarget : myIdx;
    const res = G.sendCoinGift(state, from, g.c);
    if (!res.events.length || res.events[0].type === 'invalid') { toast('مش معاك كوينز كفاية 🪙 — اكسب من الأكل ودخول الوسط', 2400); return; }
    state = res.state;
    showCoinGift(g, from, coinTarget);
    if (mode !== 'local') Net.send({ type: 'coin-gift', e: g.e, ar: g.ar, c: g.c, from, to: coinTarget });
    broadcast(res.events);
    render();
  }

  // الإيموجي بيطير من كارت الباعت لصورة المستقبل على الموبايلين
  function showCoinGift(g, from, to) {
    const fromCard = $('pcard' + from), toCard = $('pcard' + to);
    if (!fromCard || !toCard) return;
    const a = fromCard.querySelector('.avatar').getBoundingClientRect();
    const b = toCard.querySelector('.avatar').getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'coin-gift-fly';
    el.textContent = g.e;
    el.style.left = (a.left + a.width / 2) + 'px';
    el.style.top = (a.top + a.height / 2) + 'px';
    document.body.appendChild(el);
    requestAnimationFrame(() => {
      el.style.left = (b.left + b.width / 2) + 'px';
      el.style.top = (b.top + b.height / 2) + 'px';
      el.classList.add('go');
    });
    sndGift();
    setTimeout(() => { el.classList.add('burst'); }, 1000);
    setTimeout(() => el.remove(), 1500);
    toast(names[from] + ' بعت ' + g.ar + ' ' + g.e + ' لـ ' + names[to] + ' (🪙 ' + g.c + ')', 2600);
  }
  // الإيموجي بيطير من كارت الباعت لصورة المستقبل: صغير ومش واقف في نص الشاشة
  function showEmote(emoji, fromPi) {
    const fromCard = $('pcard' + fromPi), toCard = $('pcard' + (1 - fromPi));
    let x = innerWidth / 2, y = innerHeight - 120, x2 = innerWidth / 2, y2 = 120;
    if (fromCard && toCard) {
      const a = fromCard.querySelector('.avatar').getBoundingClientRect();
      const b = toCard.querySelector('.avatar').getBoundingClientRect();
      x = a.left + a.width / 2; y = a.top + a.height / 2;
      x2 = b.left + b.width / 2; y2 = b.top + b.height / 2;
    }
    const el = document.createElement('div');
    el.className = 'coin-gift-fly';
    el.textContent = emoji;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    document.body.appendChild(el);
    requestAnimationFrame(() => {
      el.style.left = x2 + 'px';
      el.style.top = y2 + 'px';
      el.classList.add('go');
    });
    sndGift();
    setTimeout(() => el.classList.add('burst'), 900);
    setTimeout(() => avatarFx(emoji, 1 - fromPi), 950);
    setTimeout(() => el.remove(), 1400);
    toast((PRANK_EMOTES.indexOf(emoji) !== -1 ? '😜 ' : '💌 ') + names[fromPi] + ' بعت ' + emoji, 1800);
  }

  /* ---------- أنيميشن حركة القطعة (نطة نطة زي المرجع) ---------- */
  function cellCenter(r, c) {
    return { left: (c + 0.5) * CELL, top: (r + 0.5) * CELL };
  }

  // كارت كبير يوضح الهدية اللي اتاخدت بالظبط
  function showGiftReveal(player, gift) {
    const info = G.GIFT_INFO[gift];
    document.querySelectorAll('#gift-reveal').forEach(el => el.remove());
    const el = document.createElement('div');
    el.id = 'gift-reveal';
    el.innerHTML = '<div class="gr-card pc' + player + '">' +
      '<div class="gr-icon">' + info.icon + '</div>' +
      '<div class="gr-text">' +
      '<div class="gr-title">🎁 هدية جديدة!</div>' +
      '<div class="gr-name">' + info.ar + '</div>' +
      (info.desc ? '<div class="gr-desc">' + info.desc + '</div>' : '') +
      '<div class="gr-who">' + names[player] + '</div></div></div>';
    document.body.appendChild(el);
    setTimeout(() => { el.classList.add('gr-out'); setTimeout(() => el.remove(), 450); }, 2400);
  }

  async function animateMove(oldState, moveEv, events) {
    animating = true;
    $('btn-roll').disabled = true;
    const p = moveEv.player, ti = moveEv.token;

    // مكان القطعة على الشاشة (من الحالة القديمة)
    const [fr, fc] = G.tokenCell(p, ti, moveEv.from);
    const fromCell = cellEls[fr + ',' + fc];
    let orig = null;
    if (fromCell) {
      orig = Array.prototype.find.call(fromCell.querySelectorAll('.token'),
        t => t.classList.contains('pt' + p) && t.dataset.tok == String(ti));
    }

    // قطعة طايرة فوق الرقعة: الغلاف بيتحرك بـ transform بس (مفيش layout ولا إعادة رسم للرقعة)
    const boardEl = $('board');
    const cs = boardEl.clientWidth / 15;
    const wrap = document.createElement('div');
    wrap.className = 'fly-wrap';
    wrap.style.width = cs + 'px';
    wrap.style.height = cs + 'px';
    const fly = document.createElement('div');
    fly.className = 'token fly';
    fly.innerHTML = PAWN_SVG[p];
    wrap.appendChild(fly);
    boardEl.appendChild(wrap);
    const put = (r, c) => { wrap.style.transform = 'translate3d(' + (c * cs) + 'px,' + (r * cs) + 'px,0)'; };
    put(fr, fc);
    if (orig) orig.style.visibility = 'hidden';

    // المسار خانة خانة
    const steps = [];
    if (moveEv.from === -1) {
      // نطة كبيرة من البيت لأول خانة على المسار
      const [sr, sc] = G.tokenCell(p, ti, 0);
      wrap.style.transition = 'transform .38s ease-in-out';
      fly.classList.add('big-hop');
      put(sr, sc);
      sndSpawn();
      await sleep(410);
      fly.classList.remove('big-hop');
      wrap.style.transition = '';
    } else {
      for (let rel = moveEv.from + 1; rel <= moveEv.to; rel++) steps.push(G.tokenCell(p, ti, rel));
    }

    for (const [r, c] of steps) {
      wrap.style.transition = 'transform .16s ease';
      put(r, c);
      // نطة صغيرة بـ Web Animations: من غير ما نقرا offsetWidth كل خطوة
      if (fly.animate) {
        fly.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)', offset: 0.5 }, { transform: 'scale(1)' }],
          { duration: 170, easing: 'ease' });
      }
      sndStep();
      await sleep(165);
    }

    // نطاطة الهبوط
    fly.classList.add('land');
    sndLand();
    await sleep(300);

    // أنيميشن الأكل
    const caps = (events || []).filter(e => e.type === 'capture');
    for (const cap of caps) {
      const [cr, cc] = G.tokenCell(p, ti, moveEv.to); // خانة الهبوط نفسها
      const cell = cellEls[cr + ',' + cc];
      if (cell) {
        const victims = cell.querySelectorAll('.token.pt' + cap.player);
        victims.forEach(v => v.classList.add('captured-anim'));
      }
      sndCapture();
      await sleep(460);
    }

    wrap.remove();
    animating = false;
  }

  /* ---------- الأحداث ---------- */
  function showEvents(events) {
    for (const e of events) {
      if (e.type === 'roll') { lastRolls[e.player] = e.value; lastDoubled[e.player] = false; }
      else if (e.type === 'capture') { toast('😈 ' + names[e.by] + ' أخد قطعة!'); }
      else if (e.type === 'no-move') toast('😕 مفيش حركة ممكنة');
      else if (e.type === 'finish') toast('🎉 قطعة وصلت الآخر!');
      else if (e.type === 'extra') setTimeout(() => toast('🎲 ارمي تاني!'), 900);
      else if (e.type === 'gift') { showGiftReveal(e.player, e.gift); sndGift(); }
      else if (e.type === 'use-gift') toast(names[e.player] + ' استخدم ' + G.GIFT_INFO[e.gift].ar + ' ' + G.GIFT_INFO[e.gift].icon, 2200);
      else if (e.type === 'double') { lastDoubled[e.player] = true; toast('⚡ مسافة مضاعفة: ' + (e.value / 2) + ' × 2 = ' + e.value + '!', 3000); }
      else if (e.type === 'double-hold') toast('⚡ الضعف مش نافع في الرمية دي — اتحسبت عادية والهدية لسه معاك', 3200);
      else if (e.type === 'three-sixes') { toast('😬 تالت 6 ورا بعض — الرمية ماتت والدور فات!', 2800); beep(220, 0.3, 'sawtooth'); }
      else if (e.type === 'control') toast('🎯 ' + names[e.player] + ' اختار ' + e.value);
      else if (e.type === 'shield-block') { toast('🛡️ الدرع حماى القطعة!'); sndCapture(); }
      else if (e.type === 'skip') toast('⏭️ ' + names[e.player] + ' خسر دوره!', 2400);
      else if (e.type === 'win') showWin(e.player);
    }
    setPips($('mdice0'), lastRolls[0], lastDoubled[0]);
    setPips($('mdice1'), lastRolls[1], lastDoubled[1]);
  }

  function showWin(p) {
    sndWin();
    $('win-title').textContent = '🏆 مبروووك يا ' + names[p] + '!';
    $('win-sub').textContent = names[p] + ' كسب التحدي ❤️';
    $('overlay-win').classList.remove('hidden');
  }

  /* ---------- اللعب ---------- */
  function doRoll() {
    if (!canAct() || animating || state.rolled || state.winner != null) return;
    if (state.controlPending && state.controlPending[state.turn]) {
      $('picker').classList.remove('hidden');
      return;
    }
    rollNow(null);
  }

  function rollNow(forced) {
    $('picker').classList.add('hidden');
    const diceEl = $('dice');
    diceEl.classList.remove('rolling');
    void diceEl.offsetWidth;
    diceEl.classList.add('rolling');
    const cubeEl = diceEl.querySelector('.cube');
    if (cubeEl) { cubeEl.classList.remove('tumbling'); void cubeEl.offsetWidth; cubeEl.classList.add('tumbling'); }
    sndDice();
    // تقليب وشوش النرد أثناء الرمية
    const tumble = setInterval(() => setPips($('dice-pips'), 1 + Math.floor(Math.random() * 6)), 75);
    setTimeout(() => {
      clearInterval(tumble);
      if (cubeEl) cubeEl.classList.remove('tumbling');
      const res = G.rollDice(state, forced == null ? undefined : forced);
      if (res.events.length && res.events[0].type === 'need-value') { render(); return; }
      state = res.state;
      showEvents(res.events.filter(e => e.type !== 'move'));
      render();
      const rollEv = res.events.find(e => e.type === 'roll');
      if (rollEv && !res.events.some(e => e.type === 'double' || e.type === 'three-sixes')) toast('🎲 ' + rollEv.value);
      broadcast(res.events);
      // لو فيه حركة واحدة بس ممكنة، القطعة بتتحرك لوحدها بعد لحظة
      if (state.winner == null && G.legalMoves(state).length === 1) {
        setTimeout(() => {
          if (!animating && canAct() && state.rolled && state.winner == null) {
            const mv = G.legalMoves(state);
            if (mv.length === 1) doMove(mv[0]);
          }
        }, 850);
      }
    }, 450);
  }

  async function doMove(ti) {
    if (animating) return;
    const oldState = state;
    const res = G.applyMove(state, ti);
    if (res.events[0].type === 'invalid') return;
    state = res.state;
    broadcast(res.events);
    await animateMove(oldState, res.events[0], res.events);
    sndMove();
    render();
    showEvents(res.events.filter(e => e.type !== 'move' && e.type !== 'roll'));
  }

  function broadcast(events) {
    if (mode === 'local') return;
    Net.send({ type: 'sync', state, events, names, lastRolls });
  }

  /* ---------- أونلاين ---------- */
  function startGameScreen() {
    $('screen-start').classList.add('hidden');
    $('screen-wait').classList.add('hidden');
    $('overlay-win').classList.add('hidden');
    $('screen-game').classList.remove('hidden');
    render();
  }

  function resetMatch() {
    state = G.createGame();
    lastRolls = [null, null];
    lastDoubled = [false, false];
  }

  async function onNetData(msg) {
    if (!msg || !msg.type) return;
    if (msg.type === 'hello' && mode === 'host') {
      names[1] = (msg.name || 'لولو').slice(0, 12);
      resetMatch();
      Net.send({ type: 'start', state, names });
      startGameScreen();
      toast('🎉 ' + names[1] + ' دخل! يلا نلعب');
    } else if (msg.type === 'start' && mode === 'guest') {
      state = msg.state;
      names = msg.names;
      lastRolls = [null, null];
      lastDoubled = [false, false];
      startGameScreen();
    } else if (msg.type === 'sync') {
      const oldState = state;
      state = msg.state;
      names = msg.names || names;
      lastRolls = msg.lastRolls || lastRolls;
      const moveEv = (msg.events || []).find(e => e.type === 'move');
      const rollEv = (msg.events || []).find(e => e.type === 'roll');
      if (rollEv) { sndDice(); toast('🎲 ' + rollEv.value); }
      if (moveEv && !animating) {
        // الشاشة لسه معروض عليها الحالة القديمة، حرك منها مباشرة
        await animateMove(oldState, moveEv, msg.events);
      }
      render();
      showEvents((msg.events || []).filter(e => e.type !== 'move' && e.type !== 'roll'));
    } else if (msg.type === 'coin-gift') {
      showCoinGift({ e: msg.e, ar: msg.ar, c: msg.c }, msg.from, msg.to != null ? msg.to : myIdx);
    } else if (msg.type === 'emote') {
      showEmote(msg.emoji, msg.from != null ? msg.from : (1 - myIdx));
    } else if (msg.type === 'rematch' && mode === 'host') {
      resetMatch();
      Net.send({ type: 'start', state, names });
      $('overlay-win').classList.add('hidden');
      render();
    }
  }

  function netError(e) {
    const m = $('start-msg');
    if (e && e.type === 'peer-unavailable') m.textContent = 'الرقم ده مش موجود — اتأكد وحاول تاني';
    else if (e && e.type === 'unavailable-id') { code = Net.mkCode(); m.textContent = 'الرقم اتاخد، جرب إنشاء تاني'; }
    else m.textContent = 'في مشكلة في الاتصال — جرب تاني';
    console.warn('net error', e && e.type);
  }

  function netClosed() {
    if ($('screen-game').classList.contains('hidden')) return;
    toast('⚠️ الاتصال قطع');
    setTimeout(() => location.reload(), 1600);
  }

  function doHost() {
    const name = $('inp-name').value.trim();
    if (!name) { $('start-msg').textContent = 'اكتب اسمك الأول 🙂'; return; }
    names[0] = name;
    mode = 'host'; myIdx = 0;
    code = Net.mkCode();
    $('start-msg').textContent = 'بنجهز الغرفة…';
    Net.host(code, {
      onOpen: c => {
        code = c;
        $('room-code').textContent = c.split('').join(' ');
        $('screen-start').classList.add('hidden');
        $('screen-wait').classList.remove('hidden');
      },
      onConnect: () => {},
      onData: onNetData,
      onClose: netClosed,
      onError: netError
    });
  }

  function doJoin() {
    const name = $('inp-name').value.trim();
    const c = $('inp-code').value.trim();
    if (!name) { $('start-msg').textContent = 'اكتب اسمك الأول 🙂'; return; }
    if (!/^\d{4}$/.test(c)) { $('start-msg').textContent = 'اكتب رقم الغرفة (4 أرقام)'; return; }
    names[1] = name;
    mode = 'guest'; myIdx = 1;
    $('start-msg').textContent = 'بدخل الغرفة…';
    // لو الاتصال وقف أكتر من 15 ثانية (شبكة بتبوظ WebRTC)، وضحلها وجرب تاني
    const joinTimeout = setTimeout(() => {
      if (!$('screen-game').classList.contains('hidden')) return;
      Net.destroy();
      $('start-msg').textContent = 'الاتصال واقف — اتأكد إن صاحب الغرفة لسه فاتحها وجرب تاني 🔄';
    }, 15000);
    Net.join(c, {
      onOpen: () => { clearTimeout(joinTimeout); Net.send({ type: 'hello', name }); $('start-msg').textContent = 'اتصلنا! بنجهز اللعبة…'; },
      onData: onNetData,
      onClose: netClosed,
      onError: e => { clearTimeout(joinTimeout); netError(e); }
    });
  }

  function copyInvite() {
    const url = location.href.split('?')[0];
    const text = 'يلا نلعب لودو لولو 🎲❤️\nافتح اللينك ده واختار «دخول برقم» واكتب الرقم: ' + code + '\n' + url;
    const note = $('copy-note');
    const done = () => { note.textContent = 'اتنسخت ✅ ابعتها له/لها 💌'; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { $('copy-note').textContent = text; }
    ta.remove();
  }

  /* ---------- عداد 10 ثواني: الكمبيوتر يلعب لو اللاعب سايب الدور ---------- */
  const IDLE_SECONDS = 10;
  const IDLE_AFTER_AUTO_ROLL = 2;
  let idleTimer = null, idleTick = null, idleLeft = 0, autoRolled = false;

  function stopIdle() {
    if (idleTimer) clearTimeout(idleTimer);
    if (idleTick) clearInterval(idleTick);
    idleTimer = null; idleTick = null;
    const el = $('autoplay');
    if (el) el.classList.add('hidden');
  }

  function resetIdle() {
    stopIdle();
    if (state.winner != null || animating || !canAct()) { autoRolled = false; return; }
    const secs = autoRolled ? IDLE_AFTER_AUTO_ROLL : IDLE_SECONDS;
    autoRolled = false;
    idleLeft = secs;
    const el = $('autoplay');
    const paint = () => {
      if (!el) return;
      el.classList.remove('hidden');
      el.textContent = '⏳ الكمبيوتر هيلعب بعد ' + idleLeft + ' ثانية';
    };
    paint();
    idleTick = setInterval(() => {
      idleLeft--;
      if (idleLeft <= 0) { if (idleTick) clearInterval(idleTick); idleTick = null; return; }
      paint();
    }, 1000);
    idleTimer = setTimeout(() => { stopIdle(); autoPlay(); }, secs * 1000);
  }

  // اختيار حركة الكمبيوتر: دخول الوسط أولاً، وبعدين الأكل، وبعدين أبعد حركة
  function pickAutoMove() {
    const moves = G.legalMoves(state);
    if (!moves.length) return null;
    const p = state.turn, d = state.dice, opp = 1 - p;
    const score = (i) => {
      const from = state.players[p].tokens[i];
      const to = from === -1 ? 0 : from + d;
      let sc = to;
      if (to === G.FINISH) sc += 1000;
      else if (to <= 50) {
        const abs = G.absPos(p, to);
        if (G.SAFE.indexOf(abs) === -1 && !state.shield[opp]) {
          const hit = state.players[opp].tokens.some(r => r >= 0 && r <= 50 && G.absPos(opp, r) === abs);
          if (hit) sc += 500;
        }
      }
      return sc;
    };
    return moves.reduce((best, i) => (score(i) > score(best) ? i : best), moves[0]);
  }

  function autoPlay() {
    if (!canAct() || animating || state.winner != null) return;
    if (!state.rolled) {
      autoRolled = true;
      if (state.controlPending && state.controlPending[state.turn]) rollNow(1 + Math.floor(Math.random() * 6));
      else rollNow(null);
      return;
    }
    const pick = pickAutoMove();
    if (pick != null) doMove(pick);
  }

  /* ---------- وضع تجريبي للاختبار ---------- */
  function demoMode() {
    mode = 'local';
    state = G.createGame();
    state.players[0].tokens = [12, 30, 51, -1];
    state.players[1].tokens = [5, 40, 0, -1];
    state.turn = 0;
    state.gifts = [['double', 'coins', 'skip', 'shield', 'box'], ['control', 'bonus', 'coins']];
    state.skip = [false, true];
    names = ['هادي', 'لولو'];
    lastRolls = [6, 3];
    startGameScreen();
    toast('وضع تجريبي — دوس ارمي النرد');
  }

  /* ---------- ربط الأزرار ---------- */
  window.addEventListener('DOMContentLoaded', () => {
    buildBoard();
    initVersioning();
    buildCube();
    setPips($('dice-pips'), null);
    let on3d = true;
    try { on3d = localStorage.getItem('ludo-3d') !== '0'; } catch (e) {}
    apply3dMode(on3d);
    $('btn-3d').addEventListener('click', () => apply3dMode(!document.body.classList.contains('mode-3d')));
    $('btn-create').addEventListener('click', doHost);
    $('btn-join').addEventListener('click', doJoin);
    $('btn-local').addEventListener('click', () => {
      const name = $('inp-name').value.trim();
      names = [name || 'هادي', 'لولو'];
      mode = 'local';
      resetMatch();
      startGameScreen();
    });
    $('btn-roll').addEventListener('click', doRoll);
    $('btn-copy').addEventListener('click', copyInvite);
    $('btn-cancel-wait').addEventListener('click', () => { Net.destroy(); location.reload(); });
    $('gift0').addEventListener('click', () => onGiftBtn(0));
    $('gift1').addEventListener('click', () => onGiftBtn(1));
    // زرار الإيموجي المخصص جنب زرار النرد: يفتح منقّي الحب + الرخم من جهازك إنت
    $('btn-emote').addEventListener('click', () => {
      const pi = (mode === 'local') ? state.turn : myIdx;
      openEmotePicker(pi, $('btn-emote'));
    });
    $('cp-close').addEventListener('click', () => $('coin-picker').classList.add('hidden'));
    document.querySelectorAll('.pick').forEach(b => b.addEventListener('click', () => rollNow(parseInt(b.dataset.v, 10))));
    $('btn-again').addEventListener('click', () => {
      if (mode === 'local') { resetMatch(); $('overlay-win').classList.add('hidden'); render(); }
      else if (mode === 'host') { resetMatch(); Net.send({ type: 'start', state, names }); $('overlay-win').classList.add('hidden'); render(); }
      else Net.send({ type: 'rematch' });
    });
    $('btn-exit').addEventListener('click', () => { Net.destroy(); location.reload(); });

    if (location.search.indexOf('demo') !== -1) demoMode();
  });

  // hook للاختبار
  window.__ludo = {
    getState: () => state,
    legalMoves: () => G.legalMoves(state),
    names: () => names,
    roll: doRoll,
    rollNow: rollNow,
    move: doMove,
    useGift: doUseGift,
    emotePicker: openEmotePicker,
    autoPlay: autoPlay,
    mode: () => mode
  };
})();

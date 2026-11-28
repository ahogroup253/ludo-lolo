/* ui.js — واجهة لودو لولو */
(function () {
  'use strict';
  const G = window.LudoGame;
  const $ = id => document.getElementById(id);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const CELL = 100 / 15;

  let mode = null;          // 'host' | 'guest' | 'local'
  let myIdx = 0;
  let names = ['هادي', 'لولو'];
  let state = G.createGame();
  let code = null;
  let cellEls = {};         // "r,c" -> div
  let lastRolls = [null, null];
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
  const sndDice = () => { beep(500, 0.07, 'square'); beep(700, 0.07, 'square', 0.09); };
  const sndStep = () => beep(520, 0.05, 'sine');
  const sndLand = () => beep(340, 0.12, 'sine');
  const sndMove = () => beep(440, 0.09, 'sine');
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

  /* ---------- نرد بالنقاط ---------- */
  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function setPips(container, v) {
    if (!container) return;
    let box = container.querySelector('.pips');
    if (v && v > 6) { // رمية مضاعفة: اعرض الرقم
      if (box) box.remove();
      let n = container.querySelector('.dice-num');
      if (!n) { n = document.createElement('div'); n.className = 'dice-num'; container.appendChild(n); }
      n.textContent = v;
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
            if (G.GIFT_SQUARES.indexOf(cell.idx) !== -1) d.classList.add('gift-cell');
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
  function render(justMoved) {
    Object.values(cellEls).forEach(el => el.querySelectorAll('.token').forEach(t => t.remove()));
    const movable = new Set(canAct() && !animating ? G.legalMoves(state) : []);

    state.players.forEach((pl, pi) => {
      pl.tokens.forEach((rel, ti) => {
        const [r, c] = G.tokenCell(pi, ti, rel);
        const el = cellEls[r + ',' + c];
        if (!el) return;
        const t = document.createElement('div');
        t.className = 'token pt' + pi;
        t.dataset.tok = ti;
        t.innerHTML = pawnSVG(pi);
        if (justMoved && justMoved.player === pi && justMoved.token === ti) t.classList.add('just-moved');
        if (pi === state.turn && movable.has(ti)) {
          t.classList.add('movable');
          t.addEventListener('click', () => doMove(ti));
        }
        el.appendChild(t);
      });
    });

    // كروت اللاعبين + أسماء البيوت
    $('pcard0').classList.toggle('active', state.turn === 0 && state.winner == null);
    $('pcard1').classList.toggle('active', state.turn === 1 && state.winner == null);
    $('pcard0').querySelector('.pname').textContent = names[0];
    $('pcard1').querySelector('.pname').textContent = names[1];
    const q0 = $('qname0'), q1 = $('qname1');
    if (q0) q0.textContent = names[0];
    if (q1) q1.textContent = names[1];
    setPips($('mdice0'), lastRolls[0]);
    setPips($('mdice1'), lastRolls[1]);
    renderGifts(0);
    renderGifts(1);

    // النرد والزرار
    setPips($('dice-pips'), state.dice);
    $('btn-roll').disabled = !canAct() || animating || state.rolled || state.winner != null;

    // رسالة الدور
    if (state.winner != null) $('turn-msg').textContent = '';
    else if (animating) $('turn-msg').textContent = '';
    else if (canAct()) $('turn-msg').textContent = state.rolled ? 'اختار قطعة وحركها' : 'دورك يا ' + names[state.turn] + ' 🎲';
    else $('turn-msg').textContent = 'دور ' + names[state.turn] + '… استنى';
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
  function renderGifts(pi) {
    const box = $('pgifts' + pi);
    if (!box) return;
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
      const usable = canAct() && !animating && state.turn === pi && state.winner == null && !armed && (g === 'bonus' || !state.rolled);
      b.disabled = !usable;
      if (usable) b.addEventListener('click', () => doUseGift(g));
      box.appendChild(b);
    });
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

  /* ---------- هدايا الحب (إيموجي طاير) ---------- */
  const EMOTES = ['❤️', '🌹', '😘', '😂', '🍫', '🍅'];
  let emoteIdx = 0;
  function sendEmote(pi) {
    if (mode !== 'local' && pi !== myIdx) { toast('ده زرار التاني 🙂'); return; }
    const emoji = EMOTES[emoteIdx++ % EMOTES.length];
    showEmote(emoji, names[pi]);
    if (mode !== 'local') Net.send({ type: 'emote', emoji, from: pi });
  }
  function showEmote(emoji, fromName) {
    const el = $('emote-fly');
    el.textContent = emoji;
    el.classList.remove('hidden', 'go');
    void el.offsetWidth;
    el.classList.add('go');
    sndGift();
    toast('💌 ' + fromName + ' بعت هدية');
    setTimeout(() => el.classList.add('hidden'), 1700);
  }

  /* ---------- أنيميشن حركة القطعة (نطة نطة زي المرجع) ---------- */
  function cellCenter(r, c) {
    return { left: (c + 0.5) * CELL, top: (r + 0.5) * CELL };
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

    // قطعة طايرة فوق الرقعة
    const fly = document.createElement('div');
    fly.className = 'token fly';
    fly.innerHTML = pawnSVG(p);
    fly.style.width = CELL + '%';
    fly.style.height = CELL + '%';
    const start = cellCenter(fr, fc);
    fly.style.left = start.left + '%';
    fly.style.top = start.top + '%';
    $('board').appendChild(fly);
    if (orig) orig.style.visibility = 'hidden';

    // المسار خانة خانة
    const steps = [];
    if (moveEv.from === -1) {
      fly.style.transform = 'translate(-50%,-50%) scale(0.2)';
      await sleep(30);
      fly.style.transition = 'transform .25s ease';
      fly.style.transform = 'translate(-50%,-50%) scale(1.1)';
      await sleep(240);
      fly.style.transition = '';
      steps.push(G.tokenCell(p, ti, 0));
    } else {
      for (let rel = moveEv.from + 1; rel <= moveEv.to; rel++) steps.push(G.tokenCell(p, ti, rel));
    }

    for (const [r, c] of steps) {
      const pos = cellCenter(r, c);
      fly.style.transition = 'left .16s ease, top .16s ease';
      fly.style.left = pos.left + '%';
      fly.style.top = pos.top + '%';
      fly.classList.remove('hop');
      void fly.offsetWidth;
      fly.classList.add('hop');
      sndStep();
      await sleep(165);
    }

    // نطاطة الهبوط
    fly.classList.remove('hop');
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

    fly.remove();
    animating = false;
  }

  /* ---------- الأحداث ---------- */
  function showEvents(events) {
    for (const e of events) {
      if (e.type === 'roll') lastRolls[e.player] = e.value;
      else if (e.type === 'capture') { toast('😈 ' + names[e.by] + ' أخد قطعة!'); }
      else if (e.type === 'no-move') toast('😕 مفيش حركة ممكنة');
      else if (e.type === 'finish') toast('🎉 قطعة وصلت الآخر!');
      else if (e.type === 'extra') setTimeout(() => toast('🎲 ارمي تاني!'), 900);
      else if (e.type === 'gift') { toast('🎁 ' + names[e.player] + ' خد هدية: ' + G.GIFT_INFO[e.gift].icon + ' ' + G.GIFT_INFO[e.gift].ar + '!', 2400); sndGift(); }
      else if (e.type === 'use-gift') toast(names[e.player] + ' استخدم ' + G.GIFT_INFO[e.gift].ar + ' ' + G.GIFT_INFO[e.gift].icon, 2200);
      else if (e.type === 'double') toast('⚡ مسافة مضاعفة: ' + e.value + '!', 2200);
      else if (e.type === 'control') toast('🎯 ' + names[e.player] + ' اختار ' + e.value);
      else if (e.type === 'shield-block') { toast('🛡️ الدرع حماى القطعة!'); sndCapture(); }
      else if (e.type === 'win') showWin(e.player);
    }
    setPips($('mdice0'), lastRolls[0]);
    setPips($('mdice1'), lastRolls[1]);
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
    sndDice();
    // تقليب وشوش النرد أثناء الرمية
    const tumble = setInterval(() => setPips($('dice-pips'), 1 + Math.floor(Math.random() * 6)), 75);
    setTimeout(() => {
      clearInterval(tumble);
      const res = G.rollDice(state, forced == null ? undefined : forced);
      if (res.events.length && res.events[0].type === 'need-value') { render(); return; }
      state = res.state;
      showEvents(res.events.filter(e => e.type !== 'move'));
      render();
      const rollEv = res.events.find(e => e.type === 'roll');
      if (rollEv) toast('🎲 ' + rollEv.value);
      broadcast(res.events);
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
    } else if (msg.type === 'emote') {
      showEmote(msg.emoji, names[msg.from != null ? msg.from : (1 - myIdx)]);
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
    Net.join(c, {
      onOpen: () => { Net.send({ type: 'hello', name }); $('start-msg').textContent = 'اتصلنا! بنجهز اللعبة…'; },
      onData: onNetData,
      onClose: netClosed,
      onError: netError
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

  /* ---------- وضع تجريبي للاختبار ---------- */
  function demoMode() {
    mode = 'local';
    state = G.createGame();
    state.players[0].tokens = [12, 30, 51, -1];
    state.players[1].tokens = [5, 40, 0, -1];
    state.turn = 0;
    state.gifts = [['double', 'shield'], ['control', 'bonus']];
    names = ['هادي', 'لولو'];
    lastRolls = [6, 3];
    startGameScreen();
    toast('وضع تجريبي — دوس ارمي النرد');
  }

  /* ---------- ربط الأزرار ---------- */
  window.addEventListener('DOMContentLoaded', () => {
    buildBoard();
    setPips($('dice-pips'), null);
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
    $('gift0').addEventListener('click', () => sendEmote(0));
    $('gift1').addEventListener('click', () => sendEmote(1));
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
    move: doMove,
    mode: () => mode
  };
})();

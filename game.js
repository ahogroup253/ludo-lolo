/* game.js — قواعد لعبة اللودو (نقية، تشتغل في المتصفح و node)
   2 players: 0 = red (top-left), 1 = yellow (bottom-right). */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LudoGame = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 52 main-track cells, clockwise, starting at red's start square (6,1)
  const TRACK = [
    [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
    [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
    [0, 7], [0, 8],
    [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
    [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
    [7, 14], [8, 14],
    [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
    [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
    [14, 7], [14, 6],
    [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
    [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
    [7, 0], [6, 0]
  ];

  const PLAYERS = [
    {
      key: 'red', ar: 'الأحمر', color: '#e03131', dark: '#a61e1e',
      start: 0,
      base: [[1, 1], [1, 4], [4, 1], [4, 4]],
      home: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6]]
    },
    {
      key: 'yellow', ar: 'الأصفر', color: '#f5b301', dark: '#c68a00',
      start: 26,
      base: [[10, 10], [10, 13], [13, 10], [13, 13]],
      home: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 8]]
    }
  ];

  // star squares (starts + stars) — no capture here
  const SAFE = [0, 8, 13, 21, 26, 34, 39, 47];
  const FINISH = 56; // rel 0-50 track, 51-55 home column (5 خانات), 56 done (الوسط)

  // خانات الهدايا: اللي يقف عليها ياخد هدية (6 خانات بتتنقل بعد كل هدية)
  const GIFT_SQUARES = [5, 12, 18, 31, 38, 44];
  const GIFT_TYPES = ['double', 'control', 'shield', 'bonus', 'coins', 'skip', 'box'];
  const GIFT_INFO = {
    double: { icon: '⚡', ar: 'مسافة مضاعفة', desc: 'الرمية الجاية تمشي ضعف الرقم' },
    control: { icon: '🎯', ar: 'تحكم في النرد', desc: 'اختار رقم النرد اللي يعجبك' },
    shield: { icon: '🛡️', ar: 'درع الحماية', desc: 'ممنوع حد ياكلك لحد دورك الجاي' },
    bonus: { icon: '🔁', ar: 'رمية زيادة', desc: 'ارمي النرد مرة كمان فوراً' },
    coins: { icon: '💰', ar: 'كنز كوينز', desc: 'زود 150 كوينز على طول' },
    skip: { icon: '⏭️', ar: 'تعطيل الخصم', desc: 'الخصم يخسر دوره الجاي' },
    box: { icon: '📦', ar: 'صندوق هدايا', desc: 'افتحه يطلعلك هدية عشوائية' }
  };

  function clone(s) { return JSON.parse(JSON.stringify(s)); }

  function absPos(playerIdx, rel) {
    return (PLAYERS[playerIdx].start + rel) % 52;
  }

  // board cell [row,col] for a token in a given relative position
  function tokenCell(playerIdx, tokenIdx, rel) {
    if (rel === -1) return PLAYERS[playerIdx].base[tokenIdx];
    if (rel <= 50) return TRACK[absPos(playerIdx, rel)];
    if (rel <= 55) return PLAYERS[playerIdx].home[rel - 51];
    return [7, 7]; // finished -> center
  }

  function createGame() {
    return {
      players: [{ tokens: [-1, -1, -1, -1] }, { tokens: [-1, -1, -1, -1] }],
      turn: 0,
      dice: null,
      diceRaw: null, // الرمية الطبيعية قبل المضاعفة (الستات والرمية الزيادة بتحسب عليها)
      rolled: false,
      winner: null,
      gifts: [[], []],
      giftSquares: GIFT_SQUARES.slice(),
      coins: [10000, 10000],
      shield: [false, false],
      sixes: [0, 0], // ستات متتالية في نفس السلسلة
      doubleNext: [false, false],
      controlPending: [false, false],
      extraRoll: [false, false],
      skip: [false, false],
      lastEvent: null
    };
  }

  function legalMoves(state) {
    if (!state.rolled || state.dice == null || state.winner != null) return [];
    const d = state.dice;
    const toks = state.players[state.turn].tokens;
    const out = [];
    for (let i = 0; i < 4; i++) {
      const r = toks[i];
      if (r === FINISH) continue;
      if (r === -1) { if (d === 6) out.push(i); }
      else if (r + d <= FINISH) out.push(i);
    }
    return out;
  }

  function endTurn(s, events) {
    const out = s.turn;
    s.turn = 1 - s.turn;
    s.rolled = false;
    s.dice = null;
    s.diceRaw = null;
    s.sixes[out] = 0; // سلسلة الستات بتتصفّر مع نهاية الدور
    // لو الخصم عليه هدية "تعطيل" يخسر دوره ويرجع الدور للي لعب
    if (s.skip && s.skip[s.turn]) {
      s.skip[s.turn] = false;
      if (events) events.push({ type: 'skip', player: s.turn });
      s.turn = 1 - s.turn;
    }
    // درع اللاعب اللي جه دوره بيخلص — الدرع بيحميك طول دور الخصم لحد ما تلعب تاني
    if (s.turn !== out && s.shield) s.shield[s.turn] = false;
    if (events) events.push({ type: 'turn', player: s.turn });
    return s;
  }

  // قيمة النرد: الـ6 بتطلع أكتر شوية (حوالي 23%) للاعبين الاتنين بنفس الطريقة
  function rollValue() {
    const r = Math.random();
    if (r < 0.23) return 6;
    const i = Math.floor(((r - 0.23) / 0.77) * 5);
    return 1 + Math.min(4, Math.max(0, i));
  }

  function rollDice(state, forced) {
    if (state.rolled || state.winner != null) return { state, events: [{ type: 'invalid' }] };
    let s = clone(state);
    const p = s.turn;
    const events = [];
    let d;
    if (s.controlPending[p]) {
      if (forced == null || forced < 1 || forced > 6) return { state, events: [{ type: 'need-value' }] };
      d = forced;
      s.controlPending[p] = false;
      events.push({ type: 'control', player: p, value: d });
    } else {
      d = (forced != null && forced >= 1 && forced <= 6)
        ? forced : rollValue();
    }
    // تلاتة ستات ورا بعض: الرمية التالتة بتموت والدور بيفوت (لازم تكون 6 طبيعية مش مضاعفة)
    const raw = d;
    s.sixes[p] = raw === 6 ? (s.sixes[p] || 0) + 1 : 0;
    if (s.sixes[p] >= 3) {
      s.sixes[p] = 0;
      events.unshift({ type: 'roll', player: p, value: 6 });
      events.push({ type: 'three-sixes', player: p });
      s = endTurn(s, events);
      s.lastEvent = events[events.length - 1];
      return { state: s, events };
    }
    // ⚡ المسافة المضاعفة: بتتحسب بس لو المضاعفة هتفرق فعلاً في الرمية دي
    const doubled = !!s.doubleNext[p];
    if (doubled) d = raw * 2;
    s.dice = d;
    s.diceRaw = raw;
    s.rolled = true;
    let moves = legalMoves(s);
    if (doubled && moves.length === 0) {
      // المضاعفة مش هتسمح بأي حركة (خروج من البيت أو أوفرشوت): الرمية تتحسب عادية والهدية تفضل معاك
      s.dice = raw;
      moves = legalMoves(s);
      events.push({ type: 'double-hold', player: p, value: raw });
    } else if (doubled) {
      s.doubleNext[p] = false;
      events.push({ type: 'double', player: p, value: d });
    }
    events.unshift({ type: 'roll', player: p, value: s.dice });
    if (moves.length === 0) {
      events.push({ type: 'no-move', player: s.turn });
      if (s.extraRoll[s.turn]) {
        s.extraRoll[s.turn] = false;
        s.rolled = false;
        s.dice = null;
        s.diceRaw = null;
        events.push({ type: 'extra', player: s.turn });
      } else {
        s = endTurn(s, events);
      }
    }
    s.lastEvent = events[events.length - 1];
    return { state: s, events };
  }

  // استخدام هدية من الشنطة (في دورك)
  function useGift(state, gift) {
    if (state.winner != null) return { state, events: [{ type: 'invalid' }] };
    const p = state.turn;
    const idx = state.gifts[p].indexOf(gift);
    if (idx === -1) return { state, events: [{ type: 'invalid' }] };
    if (gift !== 'bonus' && gift !== 'coins' && state.rolled) return { state, events: [{ type: 'invalid' }] };
    let s = clone(state);
    s.gifts[p].splice(idx, 1);
    const events = [{ type: 'use-gift', player: p, gift }];
    if (gift === 'double') s.doubleNext[p] = true;
    else if (gift === 'control') s.controlPending[p] = true;
    else if (gift === 'shield') s.shield[p] = true;
    else if (gift === 'bonus') s.extraRoll[p] = true;
    else if (gift === 'coins') s.coins[p] += 1000;
    else if (gift === 'skip') s.skip[1 - p] = true;
    else if (gift === 'box') {
      const pool = GIFT_TYPES.filter(t => t !== 'box');
      const got = pool[Math.floor(Math.random() * pool.length)];
      s.gifts[p].push(got);
      events.push({ type: 'gift', player: p, gift: got });
    }
    s.lastEvent = events[events.length - 1];
    return { state: s, events };
  }

  function applyMove(state, tokenIdx) {
    if (!legalMoves(state).includes(tokenIdx)) return { state, events: [{ type: 'invalid' }] };
    let s = clone(state);
    const p = s.turn;
    const d = s.dice;
    const from = s.players[p].tokens[tokenIdx];
    const to = from === -1 ? 0 : from + d;
    s.players[p].tokens[tokenIdx] = to;
    const events = [{ type: 'move', player: p, token: tokenIdx, from, to }];
    // الرمية الزيادة بتتحسب على الـ6 الطبيعية (المضاعفة لـ6 بتفضل واخدة رمية زيادة، والمضاعفة من 3 لأ)
    const naturalSix = (s.diceRaw != null ? s.diceRaw : d) === 6;
    let extra = naturalSix;

    if (to <= 50) {
      const abs = absPos(p, to);
      const opp = 1 - p;
      if (SAFE.indexOf(abs) === -1 && !s.shield[opp]) {
        for (let i = 0; i < 4; i++) {
          const r = s.players[opp].tokens[i];
          if (r >= 0 && r <= 50 && absPos(opp, r) === abs) {
            s.players[opp].tokens[i] = -1;
            extra = true;
            s.coins[p] += 100; // كوينز على الأكل
            events.push({ type: 'capture', player: opp, token: i, by: p });
          }
        }
      } else if (SAFE.indexOf(abs) === -1 && s.shield[opp]) {
        const blocked = s.players[opp].tokens.some(r => r >= 0 && r <= 50 && absPos(opp, r) === abs);
        if (blocked) events.push({ type: 'shield-block', player: opp, by: p });
      }
      // خانة هدية؟
      if (s.giftSquares.indexOf(abs) !== -1) {
        const g = GIFT_TYPES[Math.floor(Math.random() * GIFT_TYPES.length)];
        s.gifts[p].push(g);
        events.push({ type: 'gift', player: p, gift: g });
        // الهدية بتتنقل لمكان تاني على الرقعة بعد ما تتاخد
        s.giftSquares = s.giftSquares.filter(x => x !== abs);
        let cand;
        do { cand = Math.floor(Math.random() * 52); }
        while (SAFE.indexOf(cand) !== -1 || s.giftSquares.indexOf(cand) !== -1);
        s.giftSquares.push(cand);
      }
    }
    if (to === FINISH) {
      s.coins[p] += 250; // كوينز على دخول الوسط
      events.push({ type: 'finish', player: p, token: tokenIdx });
      extra = true;
    }
    if (s.players[p].tokens.every(t => t === FINISH)) {
      s.winner = p;
      events.push({ type: 'win', player: p });
    }
    if (s.winner == null) {
      if (s.extraRoll[p]) { s.extraRoll[p] = false; extra = true; }
      if (extra) {
        s.rolled = false;
        s.dice = null;
        s.diceRaw = null;
        events.push({ type: 'extra', player: p });
      } else {
        s = endTurn(s, events);
      }
    }
    s.lastEvent = events[events.length - 1];
    return { state: s, events };
  }

  // describe board cells for rendering: map "r,c" -> info
  function boardInfo() {
    const cells = {}; // key "r,c"
    const put = (r, c, obj) => { cells[r + ',' + c] = Object.assign({ row: r, col: c }, obj); };

    // track
    TRACK.forEach(([r, c], i) => {
      put(r, c, {
        kind: 'track', idx: i,
        safe: SAFE.indexOf(i) !== -1,
        start: i === 0 ? 0 : (i === 26 ? 1 : -1)
      });
    });
    // home columns
    PLAYERS.forEach((pl, pi) => {
      pl.home.forEach(([r, c], k) => put(r, c, { kind: 'home', player: pi, k }));
      pl.base.forEach(([r, c], k) => put(r, c, { kind: 'spot', player: pi, k }));
    });
    put(7, 7, { kind: 'center' });
    return cells;
  }

  // هدية بالكوينز للاعب التاني (كوينز افتراضية بس، مش فلوس حقيقية)
  function sendCoinGift(state, from, cost) {
    const s = clone(state);
    if (!s.coins || s.coins[from] < cost) return { state, events: [{ type: 'invalid' }] };
    s.coins[from] -= cost;
    const events = [{ type: 'coin-gift', player: from, cost }];
    s.lastEvent = events[0];
    return { state: s, events };
  }

  return { TRACK, PLAYERS, SAFE, FINISH, GIFT_SQUARES, GIFT_TYPES, GIFT_INFO, createGame, rollDice, rollValue, applyMove, useGift, sendCoinGift, legalMoves, absPos, tokenCell, boardInfo };
});

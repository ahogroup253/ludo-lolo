/* node tests for game.js rules */
const G = require('./game.js');
let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name); }
}

// 1. cannot move without rolling
let s = G.createGame();
ok(G.legalMoves(s).length === 0, 'no moves before roll');

// 2. needs 6 to leave base
let r = G.rollDice(s, 3);
s = r.state;
ok(s.turn === 1 && !s.rolled, 'roll 3 with all tokens in base -> turn passes');
ok(G.legalMoves(G.rollDice(G.createGame(), 5).state).length === 0, '5 cannot leave base');

// 3. 6 leaves base and grants extra turn
r = G.rollDice(G.createGame(), 6);
s = r.state;
ok(s.turn === 0 && s.rolled && G.legalMoves(s).length === 4, '6 -> 4 tokens can enter');
let m = G.applyMove(s, 0);
s = m.state;
ok(s.players[0].tokens[0] === 0, 'token entered at rel 0');
ok(s.turn === 0 && !s.rolled, 'extra turn after 6');

// 4. normal move, then turn passes
r = G.rollDice(s, 4); s = r.state;
m = G.applyMove(s, 0); s = m.state;
ok(s.players[0].tokens[0] === 4, 'moved 4');
ok(s.turn === 1, 'turn passed');

// 5. capture: red lands on yellow's abs square (non-safe)
s = G.createGame();
s.players[1].tokens[0] = 0;            // yellow at abs 26 (its start, safe)
s.players[1].tokens[1] = 4;            // yellow at abs 30 (not safe)
s.players[0].tokens[0] = 25;           // red at abs 25
r = G.rollDice(s, 5); s = r.state;     // red -> rel 30 -> abs 30
m = G.applyMove(s, 0); s = m.state;
ok(s.players[1].tokens[1] === -1, 'captured token back to base');
ok(s.turn === 0 && !s.rolled, 'extra turn after capture');
ok(m.events.some(e => e.type === 'capture'), 'capture event emitted');

// 6. no capture on safe square
s = G.createGame();
s.players[1].tokens[0] = 0;            // yellow at abs 26 (safe)
s.players[0].tokens[0] = 21;           // red at abs 21
r = G.rollDice(s, 5); s = r.state;     // red -> 26 abs 47? compute: red start 0, rel 26 -> abs 26 safe
m = G.applyMove(s, 0); s = m.state;
ok(s.players[1].tokens[0] === 0, 'safe square: no capture');

// 7. overshoot home rejected, exact finish allowed
s = G.createGame();
s.players[0].tokens = [54, 56, 56, 56]; // one token 2 away from finish
r = G.rollDice(s, 3); s = r.state;
ok(G.legalMoves(s).length === 0, 'overshoot (54+3>56) not allowed');
ok(s.turn === 1, 'no-move turn passes');
s = G.createGame();
s.players[0].tokens = [54, 56, 56, 56];
r = G.rollDice(s, 2); s = r.state;
ok(G.legalMoves(s).length === 1, 'exact 2 allowed');
m = G.applyMove(s, 0); s = m.state;
ok(s.winner === 0, 'all 4 finished -> winner');
ok(m.events.some(e => e.type === 'win'), 'win event emitted');

// 8. abs position math and cells
ok(G.absPos(1, 0) === 26, 'yellow abs start');
const c1 = G.tokenCell(0, 0, -1), c2 = G.tokenCell(0, 0, 0), c3 = G.tokenCell(0, 0, 51);
ok(c1[0] === 1 && c1[1] === 1, 'base cell');
ok(c2[0] === 6 && c2[1] === 1, 'start cell');
ok(c3[0] === 7 && c3[1] === 1, 'home column cell');
ok(G.tokenCell(1, 2, 56)[0] === 7 && G.tokenCell(1, 2, 56)[1] === 7, 'finished -> center');

// 9. full random game terminates
s = G.createGame();
let steps = 0;
while (s.winner == null && steps < 20000) {
  r = G.rollDice(s); s = r.state;
  const mv = G.legalMoves(s);
  if (mv.length) { s = G.applyMove(s, mv[Math.floor(Math.random() * mv.length)]).state; }
  steps++;
}
ok(s.winner != null, 'random game terminates with a winner (steps=' + steps + ')');

// 10. boardInfo covers 52 track + 12 home + 8 spots + center
const bi = G.boardInfo();
const kinds = Object.values(bi).reduce((a, c) => { a[c.kind] = (a[c.kind] || 0) + 1; return a; }, {});
ok(kinds.track === 52 && kinds.home === 12 && kinds.spot === 8 && kinds.center === 1, 'boardInfo counts: ' + JSON.stringify(kinds));

// 11. gift square grants a gift on landing (red rel 2 + roll 3 -> abs 5)
s = G.createGame();
s.players[0].tokens[0] = 2;
r = G.rollDice(s, 3); s = r.state;
m = G.applyMove(s, 0); s = m.state;
ok(s.gifts[0].length === 1 && G.GIFT_TYPES.includes(s.gifts[0][0]), 'gift granted on gift square: ' + s.gifts[0][0]);
ok(m.events.some(e => e.type === 'gift'), 'gift event emitted');
ok(s.giftSquares.indexOf(5) === -1 && s.giftSquares.length === G.GIFT_SQUARES.length, 'gift square relocates after being taken');

// 12. shield blocks capture for one opponent turn
s = G.createGame();
s.players[1].tokens[0] = 4;             // yellow at abs 30
s.players[0].tokens[0] = 25;            // red at abs 25
s.gifts[1].push('shield');
s.turn = 1;
let u = G.useGift(s, 'shield'); s = u.state;
ok(s.shield[1] === true, 'shield activated');
s.turn = 0;                             // simulate turn passing to red
r = G.rollDice(s, 5); s = r.state;      // red -> abs 30 where yellow sits
m = G.applyMove(s, 0); s = m.state;
ok(s.players[1].tokens[0] === 4, 'shield blocked capture (yellow token survives)');
ok(m.events.some(e => e.type === 'shield-block'), 'shield-block event emitted');

// 13. double doubles the roll
s = G.createGame();
s.players[0].tokens[0] = 10;
s.gifts[0].push('double');
u = G.useGift(s, 'double'); s = u.state;
ok(s.doubleNext[0] === true, 'double armed');
r = G.rollDice(s, 3); s = r.state;
ok(s.dice === 6, 'roll 3 doubled to 6');
ok(r.events.some(e => e.type === 'double'), 'double event emitted');

// 14. control requires a chosen value and uses it
s = G.createGame();
s.gifts[0].push('control');
u = G.useGift(s, 'control'); s = u.state;
s.players[0].tokens[0] = 10;            // token on track so the roll has moves
r = G.rollDice(s); 
ok(r.events[0].type === 'need-value', 'control asks for a value');
r = G.rollDice(s, 5); s = r.state;
ok(s.dice === 5 && !s.controlPending[0], 'control applied chosen value');

// 15. bonus grants extra turn when turn would pass
s = G.createGame();
s.players[0].tokens[0] = 10;
s.gifts[0].push('bonus');
u = G.useGift(s, 'bonus'); s = u.state;
r = G.rollDice(s, 2); s = r.state;
m = G.applyMove(s, 0); s = m.state;
ok(s.turn === 0 && !s.rolled, 'bonus roll keeps the turn');
ok(!s.extraRoll[0], 'bonus consumed');

// 16. gift not usable without owning it / wrong timing
s = G.createGame();
u = G.useGift(s, 'double');
ok(u.events[0].type === 'invalid', 'cannot use gift you do not have');

// 17. full random game WITH gifts terminates and invariants hold
s = G.createGame();
steps = 0;
while (s.winner == null && steps < 20000) {
  if (s.gifts[s.turn].length && Math.random() < 0.4 && (!s.rolled || s.gifts[s.turn][0] === 'bonus')) {
    s = G.useGift(s, s.gifts[s.turn][0]).state;
  }
  if (s.controlPending[s.turn]) { r = G.rollDice(s, 1 + Math.floor(Math.random() * 6)); }
  else { r = G.rollDice(s); }
  s = r.state;
  const mv = G.legalMoves(s);
  if (mv.length) { s = G.applyMove(s, mv[Math.floor(Math.random() * mv.length)]).state; }
  steps++;
}
ok(s.winner != null, 'random game with gifts terminates (steps=' + steps + ')');

// 18. coin economy: capture +25, finish +50, coin gifts deduct and validate
s = G.createGame();
ok(s.coins[0] === 10000 && s.coins[1] === 10000, 'coins start at 10000');
s = G.createGame();
s.players[0].tokens = [10, -1, -1, -1]; // red abs 10, rolls 5 -> abs 15 (not safe)
s.players[1].tokens = [41, -1, -1, -1]; // yellow rel 41 -> abs (26+41)%52 = 15
r = G.rollDice(s, 5); s = r.state;
m = G.applyMove(s, 0); s = m.state;
ok(m.events.some(e => e.type === 'capture'), 'capture happened');
ok(s.coins[0] === 10100, 'capture earns 100 coins: ' + s.coins[0]);
s = G.createGame();
s.players[0].tokens = [54, 56, 56, 56];
r = G.rollDice(s, 2); s = r.state;
m = G.applyMove(s, 0); s = m.state;
ok(s.coins[0] === 10250, 'finish earns 250 coins: ' + s.coins[0]);
let cg = G.sendCoinGift(s, 0, 300);
ok(cg.state.coins[0] === 9950, 'coin gift deducts cost');
cg = G.sendCoinGift(cg.state, 0, 20000);
ok(cg.events[0].type === 'invalid' && cg.state.coins[0] === 9950, 'coin gift rejected when balance too low');

// 19. new gifts: coins treasure, skip opponent, gift box
ok(G.GIFT_SQUARES.length === 6, 'six gift squares on the board');
ok(G.GIFT_TYPES.length === 7, 'seven gift types in the pool');
s = G.createGame();
s.gifts[0].push('coins');
let ng = G.useGift(s, 'coins');
ok(ng.state.coins[0] === 11000, 'coins gift adds 1000: ' + ng.state.coins[0]);
ok(ng.state.gifts[0].length === 0, 'coins gift consumed');
ng = G.useGift(ng.state, 'coins');
ok(ng.events[0].type === 'invalid', 'cannot use a gift you do not have');

// coins gift is usable even after rolling (like bonus)
s = G.createGame();
s.gifts[0].push('coins');
s.rolled = true; s.dice = 3;
ng = G.useGift(s, 'coins');
ok(ng.events[0].type === 'use-gift' && ng.state.coins[0] === 11000, 'coins gift usable after rolling');

// skip: opponent loses their next turn, turn comes back to me
s = G.createGame();
s.gifts[0].push('skip');
ng = G.useGift(s, 'skip');
ok(ng.state.skip[1] === true, 'skip armed on opponent');
s = ng.state;
s.players[0].tokens = [10, 56, 56, 56];   // red rolls 3 -> rel 13 (abs 13 safe), no extra
r = G.rollDice(s, 3); s = r.state;
m = G.applyMove(s, 0); s = m.state;
ok(m.events.some(e => e.type === 'skip'), 'skip event emitted');
ok(s.turn === 0, 'turn returned to me after opponent skipped: turn=' + s.turn);
ok(s.skip[1] === false, 'skip consumed once');
ok(!s.rolled, 'I still get to roll again');

// skip also applies when the skipped player has no legal move
s = G.createGame();
s.skip[1] = true;
r = G.rollDice(s, 3); s = r.state;      // red has all tokens in base, 3 -> no move -> endTurn
ok(r.events.some(e => e.type === 'skip') && s.turn === 0, 'skip applies on a no-move pass');

// box: opens into another gift, never into another box
s = G.createGame();
s.gifts[0].push('box');
ng = G.useGift(s, 'box');
ok(ng.state.gifts[0].length === 1 && ng.state.gifts[0][0] !== 'box', 'box opens into a real gift: ' + ng.state.gifts[0][0]);
ok(ng.events.some(e => e.type === 'gift'), 'box emits a gift event for the reveal card');

// shield survives your own roll and expires only when your next turn starts (via endTurn)
s = G.createGame();
s.shield[0] = true;
s.players[0].tokens = [10, -1, -1, -1];
r = G.rollDice(s, 6); s = r.state;
ok(s.shield[0] === true, 'shield survives my own roll after it was up');
m = G.applyMove(s, 0); s = m.state;      // extra roll on 6: still my turn, shield stays
ok(s.shield[0] === true && s.turn === 0, 'shield stays through extra rolls');
r = G.rollDice(s, 2); s = r.state;
m = G.applyMove(s, 0); s = m.state;      // no extra: turn passes, my shield still up during opponent turn
ok(s.shield[0] === true && s.turn === 1, 'shield still up during opponent turn');
s.players[1].tokens = [30, -1, -1, -1];
r = G.rollDice(s, 3); s = r.state;
m = G.applyMove(s, 0); s = m.state;      // opponent done, my turn starts -> shield expires
ok(s.shield[0] === false && s.turn === 0, 'shield clears when my turn starts again');


// 20. المسافة المضاعفة: تشتغل صح ومتضيعش الدور
s = G.createGame();
s.players[0].tokens = [10, -1, -1, -1];
s.gifts[0].push('double');
let dg = G.useGift(s, 'double');
ok(dg.state.doubleNext[0] === true, 'double armed');
let dr = G.rollDice(dg.state, 3);
s = dr.state;
ok(s.dice === 6, 'doubled roll value is 6: ' + s.dice);
ok(dr.events.some(e => e.type === 'double'), 'double event emitted');
ok(s.doubleNext[0] === false, 'double consumed when it works');
m = G.applyMove(s, 0); s = m.state;
ok(s.players[0].tokens[0] === 16, 'token moved 6 (doubled): ' + s.players[0].tokens[0]);

// 20b. doubled 6 (=12) with everything in base: falls back to the plain 6, gift stays
s = G.createGame();
s.gifts[0].push('double');
dg = G.useGift(s, 'double');
dr = G.rollDice(dg.state, 6);
s = dr.state;
ok(s.dice === 6, 'dead double falls back to the plain roll: ' + s.dice);
ok(dr.events.some(e => e.type === 'double-hold'), 'double-hold event emitted');
ok(s.doubleNext[0] === true, 'double stays armed after a dead roll');
ok(s.turn === 0 && s.rolled, 'player keeps the turn with the plain roll');
ok(G.legalMoves(s).length === 4, 'can still leave base with the plain 6');

// 20c. doubled roll that would overshoot the finish falls back too
s = G.createGame();
s.players[0].tokens = [50, 56, 56, 56];
s.gifts[0].push('double');
dg = G.useGift(s, 'double');
dr = G.rollDice(dg.state, 4);
s = dr.state;
ok(s.dice === 4, 'overshoot double falls back to 4: ' + s.dice);
ok(G.legalMoves(s).length === 1, 'plain 4 can still move to 54');
ok(s.doubleNext[0] === true, 'gift kept for the next roll');

// 20d. no move at all even plain: turn passes, gift still armed
s = G.createGame();
s.gifts[0].push('double');
dg = G.useGift(s, 'double');
dr = G.rollDice(dg.state, 2);
s = dr.state;
ok(s.turn === 1, 'no move even doubled: turn passes');
ok(s.doubleNext[0] === true, 'gift still armed after a wasted turn');

// 21. النرد: ال6 بتطلع حوالي 23% وباقي الوشوش موجودة
const cnt = {1:0,2:0,3:0,4:0,5:0,6:0};
const N = 60000;
for (let i = 0; i < N; i++) cnt[G.rollValue()]++;
const p6 = cnt[6] / N;
ok(p6 > 0.21 && p6 < 0.25, '6 comes up ~23%: ' + (p6 * 100).toFixed(1) + '%');
ok([1,2,3,4,5].every(v => cnt[v] > 0), 'all other faces still appear');
const spread = [1,2,3,4,5].map(v => cnt[v] / N);
ok(Math.max(...spread) - Math.min(...spread) < 0.01, 'other faces stay even');

// 22. starting coins
ok(G.createGame().coins[0] === 10000 && G.createGame().coins[1] === 10000, 'both players start with 10000');

// 23. تلاتة ستات ورا بعض: الرمية التالتة بتموت والدور بيفوت
s = G.createGame();
s.players[0].tokens = [10, -1, -1, -1];
r = G.rollDice(s, 6); s = r.state;
m = G.applyMove(s, 0); s = m.state;      // 10 -> 16, extra
ok(s.sixes[0] === 1, 'six counter = 1');
r = G.rollDice(s, 6); s = r.state;
m = G.applyMove(s, 0); s = m.state;      // 16 -> 22, extra
ok(s.sixes[0] === 2, 'six counter = 2');
r = G.rollDice(s, 6); s = r.state;
ok(r.events.some(e => e.type === 'three-sixes'), 'third consecutive six forfeits');
ok(r.events.some(e => e.type === 'roll' && e.value === 6), 'the dead 6 still shows as a roll');
ok(s.turn === 1 && !s.rolled, 'turn passes after third six');
ok(s.players[0].tokens[0] === 22, 'token did not move on the dead roll');
ok(s.sixes[0] === 0, 'counter reset after forfeit');

// 24. السلسلة بتتصفّر لو رمية مش 6 جت في النص
s = G.createGame();
s.players[0].tokens = [10, -1, -1, -1];
r = G.rollDice(s, 6); s = r.state; m = G.applyMove(s, 0); s = m.state; // 10->16
r = G.rollDice(s, 6); s = r.state; m = G.applyMove(s, 0); s = m.state; // 16->22, streak 2
r = G.rollDice(s, 3); s = r.state; m = G.applyMove(s, 0); s = m.state; // 22->25, streak broken, turn passes
ok(s.turn === 1, 'turn passed after the 3');
ok(s.sixes[0] === 0, 'streak reset by non-six');
s.players[1].tokens = [30, -1, -1, -1];
r = G.rollDice(s, 4); s = r.state; m = G.applyMove(s, 0); s = m.state; // yellow 30->34, turn back
ok(s.turn === 0, 'turn back to red');
r = G.rollDice(s, 6); s = r.state; m = G.applyMove(s, 0); s = m.state; // 25->31
r = G.rollDice(s, 6); s = r.state;
ok(!r.events.some(e => e.type === 'three-sixes'), 'no forfeit on the second six of a fresh streak');
m = G.applyMove(s, 0); s = m.state; // 31->37
r = G.rollDice(s, 6); s = r.state;
ok(r.events.some(e => e.type === 'three-sixes'), 'third six of the fresh streak forfeits');

// 25. الستات المضاعفة (هدية ⚡) مبتتحسبش في السلسلة
s = G.createGame();
s.players[0].tokens = [10, -1, -1, -1];
s.gifts[0].push('double');
let u2 = G.useGift(s, 'double'); s = u2.state;
r = G.rollDice(s, 6); s = r.state;      // 6 طبيعية -> 12 مضاعفة
ok(s.dice === 12 && s.sixes[0] === 1, 'doubled natural 6 counts once: dice=' + s.dice);
m = G.applyMove(s, 0); s = m.state;     // 10 -> 22
s.gifts[0].push('double');
u2 = G.useGift(s, 'double'); s = u2.state;
r = G.rollDice(s, 3); s = r.state;      // 3 -> 6 مضاعفة: مش 6 طبيعية
ok(s.dice === 6 && s.sixes[0] === 0, 'doubled 3 is not a six in the streak');

// 26. الدرع بيفضل شغال بعد رمية التسليح وبيحمي طول دور الخصم وبيخلص أول ما دورك يجي
s = G.createGame();
s.players[1].tokens = [20, -1, -1, -1]; // yellow rel 20 -> abs 46
s.players[0].tokens = [47, -1, -1, -1]; // red rel 47 -> abs 47
s.turn = 1;
s.gifts[1].push('shield');
u2 = G.useGift(s, 'shield'); s = u2.state;
r = G.rollDice(s, 3); s = r.state;      // yellow rolls right after arming
ok(s.shield[1] === true, 'shield survives the arming roll (regression)');
m = G.applyMove(s, 0); s = m.state;     // yellow 20 -> 23 (abs 49), turn passes to red
ok(s.turn === 0 && s.shield[1] === true, 'shield stays up for the opponent turn');
r = G.rollDice(s, 2); s = r.state;      // red 47 -> 49 where yellow sits
m = G.applyMove(s, 0); s = m.state;
ok(m.events.some(e => e.type === 'shield-block'), 'shield blocked the capture');
ok(s.players[1].tokens[0] === 23, 'shielded token survived');
ok(s.turn === 1 && s.shield[1] === false, 'shield expires when the shielded player\'s turn comes');

// 27. الدرع مبيتشيلش درع اللاعب التاني لما الدور يرجع بالتعطيل (skip bounce)
s = G.createGame();
s.players[0].tokens = [10, -1, -1, -1];
s.players[1].tokens = [30, -1, -1, -1];
s.gifts[0].push('shield');
s.gifts[0].push('skip');
u2 = G.useGift(s, 'shield'); s = u2.state;
u2 = G.useGift(s, 'skip'); s = u2.state; // skip على الأصفر
r = G.rollDice(s, 3); s = r.state;
m = G.applyMove(s, 0); s = m.state;      // turn -> yellow skipped -> back to red
ok(s.turn === 0, 'skip bounced the turn back');
ok(s.shield[0] === true, 'shield survives a skipped opponent turn');

// 28. random full game WITH the three-sixes rule still terminates
s = G.createGame();
steps = 0;
while (s.winner == null && steps < 20000) {
  if (s.gifts[s.turn].length && Math.random() < 0.4 && (!s.rolled || s.gifts[s.turn][0] === 'bonus')) {
    s = G.useGift(s, s.gifts[s.turn][0]).state;
  }
  if (s.controlPending[s.turn]) { r = G.rollDice(s, 1 + Math.floor(Math.random() * 6)); }
  else { r = G.rollDice(s); }
  s = r.state;
  const mv = G.legalMoves(s);
  if (mv.length) { s = G.applyMove(s, mv[Math.floor(Math.random() * mv.length)]).state; }
  steps++;
}
ok(s.winner != null, 'random game with three-sixes rule terminates (steps=' + steps + ')');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

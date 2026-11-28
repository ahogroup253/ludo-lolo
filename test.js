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
ok(s.giftSquares.indexOf(5) === -1 && s.giftSquares.length === 4, 'gift square relocates after being taken');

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
ok(s.coins[0] === 500 && s.coins[1] === 500, 'coins start at 500');
s = G.createGame();
s.players[0].tokens = [10, -1, -1, -1]; // red abs 10, rolls 5 -> abs 15 (not safe)
s.players[1].tokens = [41, -1, -1, -1]; // yellow rel 41 -> abs (26+41)%52 = 15
r = G.rollDice(s, 5); s = r.state;
m = G.applyMove(s, 0); s = m.state;
ok(m.events.some(e => e.type === 'capture'), 'capture happened');
ok(s.coins[0] === 525, 'capture earns 25 coins: ' + s.coins[0]);
s = G.createGame();
s.players[0].tokens = [54, 56, 56, 56];
r = G.rollDice(s, 2); s = r.state;
m = G.applyMove(s, 0); s = m.state;
ok(s.coins[0] === 550, 'finish earns 50 coins: ' + s.coins[0]);
let cg = G.sendCoinGift(s, 0, 300);
ok(cg.state.coins[0] === 250, 'coin gift deducts cost');
cg = G.sendCoinGift(cg.state, 0, 300);
ok(cg.events[0].type === 'invalid' && cg.state.coins[0] === 250, 'coin gift rejected when balance too low');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

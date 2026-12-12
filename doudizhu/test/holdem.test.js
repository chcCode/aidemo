const assert = require('node:assert/strict');
const test = require('node:test');
const P = require('../holdem');

const deck = P.deck();
const cards = (...specs) => specs.map(([rank, suit]) => deck.find((card) => card.rank === rank && card.suit === suit));
const sum = (values) => values.reduce((a, b) => a + b, 0);

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function rig(state, board, holes) {
  const wanted = new Set(board.concat(...holes).map(({ id }) => id));
  const available = deck.filter(({ id }) => !wanted.has(id));
  state.players.forEach((player, seat) => { player.hole = holes[seat]; });
  const sequence = [available.pop(), ...board.slice(0, 3), available.pop(), board[3], available.pop(), board[4]];
  state.deck = available.concat(sequence.reverse());
}

test('德州只用 52 张牌，比较最佳五张组合及同牌型踢脚', () => {
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck.map(({ id }) => id)).size, 52);
  assert.equal(deck.filter(({ rank }) => rank === 2).length, 4);
  const royal = cards([14, '♠'], [13, '♠'], [12, '♠'], [11, '♠'], [10, '♠']);
  const wheel = cards([14, '♠'], [2, '♦'], [3, '♠'], [4, '♠'], [5, '♣']);
  assert.deepEqual(P.evaluate(royal), [9]);
  assert.deepEqual(P.evaluate(cards([2, '♣'], [3, '♣'], [4, '♣'], [5, '♣'], [6, '♣'])), [8, 6]);
  assert.deepEqual(P.evaluate(wheel), [4, 5]);
  assert.deepEqual(P.evaluate(cards([14, '♠'], [13, '♦'], [8, '♠'], [4, '♣'], [5, '♣'])), [0, 14, 13, 8, 5, 4]);
  assert.deepEqual(P.evaluate(cards([4, '♠'], [4, '♦'], [4, '♣'], [4, '♥'], [13, '♣'], [14, '♣'], [12, '♣'])), [7, 4, 14]);
  assert.deepEqual(P.evaluate(cards([6, '♠'], [6, '♦'], [6, '♣'], [5, '♠'], [5, '♦'], [5, '♣'], [14, '♣'])), [6, 6, 5]);
  assert.deepEqual(P.evaluate(cards([14, '♣'], [10, '♣'], [8, '♣'], [5, '♣'], [4, '♣'])), [5, 14, 10, 8, 5, 4]);
  assert.deepEqual(P.evaluate(cards([7, '♠'], [7, '♣'], [7, '♥'], [13, '♦'], [6, '♣'])), [3, 7, 13, 6]);
  assert.deepEqual(P.evaluate(cards([7, '♠'], [7, '♣'], [9, '♠'], [9, '♥'], [6, '♣'])), [2, 9, 7, 6]);
  const pair = (kicker) => P.evaluate(cards([10, '♣'], [10, '♦'], [4, '♠'], [7, '♥'], [kicker, '♣']));
  assert.deepEqual(pair(14), [1, 10, 14, 7, 4]);
  assert.ok(P.compare(pair(14), pair(13)) > 0);
});

test('三家下注、大小盲轮换、翻牌 3/1/1、下一手筹码沿用', () => {
  const state = P.start(undefined, -1, random(4));
  assert.deepEqual([state.button, state.small, state.big, state.turn], [0, 1, 2, 0]);
  assert.deepEqual(state.players.map(({ total }) => total), [0, 5, 10]);
  assert.deepEqual(P.legal(state), { call: 10, min: 20, max: 500, canRaise: true, canAllIn: true });
  assert.equal(P.nextHand(state), null);
  assert.equal(P.act(state, 'raise', 15), false);
  assert.ok(P.act(state, 'raise', 25));
  assert.equal(P.legal(state).min, 40);
  assert.ok(P.act(state, 'match'));
  assert.ok(P.act(state, 'match'));
  for (const [street, length] of [[1, 3], [2, 4], [3, 5]]) {
    assert.equal(state.street, street);
    assert.equal(state.board.length, length);
    for (const seat of [1, 2, 0]) {
      assert.equal(state.turn, seat);
      assert.equal(P.legal(state).call, 0);
      assert.ok(P.act(state, 'match'));
    }
  }
  assert.equal(state.outcome.showdown, true);
  assert.equal(sum(state.players.map(({ stack }) => stack)), 1500);
  const next = P.nextHand(state, random(5));
  assert.deepEqual([next.button, next.small, next.big, next.turn], [1, 2, 0, 1]);
  assert.deepEqual(next.players.map(({ stack, total }) => stack + total), state.players.map(({ stack }) => stack));
});

test('底池比例以跟注后底池计算，适用于翻牌前和翻牌后', () => {
  const state = P.start(undefined, -1, random(23));
  const amounts = () => [25, 50, 75, 100].map((percent) => P.potRaiseTo(state, percent));
  assert.deepEqual(amounts(), [20, 23, 29, 35]);
  assert.equal(P.pot(state), 15);
  assert.ok(P.act(state, 'raise', amounts()[3]));
  assert.equal(P.legal(state).call, 30);
  assert.deepEqual(amounts(), [60, 75, 95, 115]);
  assert.ok(P.act(state, 'match'));
  assert.ok(P.act(state, 'match'));
  assert.equal(state.street, 1);
  assert.deepEqual(amounts(), [26, 53, 79, 105]);
});

test('底池比例受筹码上限约束，只能短码全下时不提供预设', () => {
  const capped = P.start([30, 500, 500], -1, random(23));
  assert.equal(P.potRaiseTo(capped, 100), 30);
  assert.equal(P.potRaiseTo(capped, 0), null);
  assert.equal(P.potRaiseTo(capped, 101), null);
  assert.ok(P.act(capped, 'raise', P.potRaiseTo(capped, 100)));
  assert.equal(capped.players[0].stack, 0);

  const short = P.start([18, 500, 500], -1, random(23));
  assert.equal(P.legal(short).canAllIn, true);
  assert.equal(P.potRaiseTo(short, 50), null);
});

test('短码全下不重新开放加注；未行动玩家仍可加注', () => {
  const state = P.start([200, 45, 200], -1, random(14));
  assert.ok(P.act(state, 'raise', 40));
  assert.ok(P.act(state, 'raise', 45));
  assert.equal(P.legal(state).canRaise, true);
  assert.equal(P.legal(state).min, 75);
  assert.ok(P.act(state, 'match'));
  assert.equal(state.turn, 0);
  assert.equal(P.legal(state).call, 5);
  assert.equal(P.legal(state).canRaise, false);
  assert.equal(P.potRaiseTo(state, 100), null);
  assert.equal(P.act(state, 'raise', 75), false);
  assert.ok(P.act(state, 'match'));
  assert.equal(state.street, 1);
});

test('三人全下：主池、边池和未跟注筹码分别结算', () => {
  const state = P.start([170, 40, 100]);
  rig(state, cards([2, '♣'], [7, '♦'], [9, '♥'], [11, '♠'], [12, '♣']), [
    cards([14, '♠'], [14, '♣']), cards([12, '♦'], [12, '♥']), cards([11, '♣'], [11, '♦'])
  ]);
  assert.ok(P.act(state, 'raise', 170));
  assert.ok(P.act(state, 'match'));
  assert.ok(P.act(state, 'match'));
  assert.deepEqual(state.outcome.pots, [{ amount: 120, winners: [1] }, { amount: 120, winners: [2] }]);
  assert.deepEqual(state.outcome.refunds, [70, 0, 0]);
  assert.deepEqual(state.players.map(({ stack }) => stack), [70, 120, 120]);
  assert.deepEqual(state.outcome.deltas, [-100, 80, 20]);
});

test('公共牌可作为最佳五张；弃牌筹码仍在主池，奇数筹码从庄位后分', () => {
  const state = P.start([100, 100, 100]);
  rig(state, cards([14, '♥'], [13, '♥'], [12, '♥'], [11, '♥'], [10, '♥']), [
    cards([3, '♣'], [2, '♣']), cards([8, '♦'], [8, '♠']), cards([9, '♣'], [5, '♠'])
  ]);
  assert.ok(P.act(state, 'match'));
  assert.ok(P.act(state, 'fold'));
  while (!state.outcome) assert.ok(P.act(state, 'match'));
  assert.deepEqual(state.outcome.pots, [{ amount: 25, winners: [0, 2] }]);
  assert.deepEqual(state.outcome.values, [[9], null, [9]]);
  assert.deepEqual(state.outcome.payouts, [12, 0, 13]);
});

test('全员弃牌不摊牌；已全下的短大盲不用补到名义盲注', () => {
  const state = P.start(undefined, -1, random(23));
  assert.ok(P.act(state, 'raise', 50));
  assert.ok(P.act(state, 'fold'));
  assert.ok(P.act(state, 'fold'));
  assert.equal(state.outcome.showdown, false);
  assert.deepEqual(state.outcome.pots, [{ amount: 25, winners: [0] }]);
  assert.deepEqual(state.outcome.refunds, [40, 0, 0]);
  assert.deepEqual(state.outcome.values, [null, null, null]);

  const short = P.start([80, 3, 7], -1, random(3));
  assert.equal(P.legal(short).call, 7);
  assert.equal(P.legal(short).canRaise, false);
  assert.ok(P.act(short, 'match'));
  assert.equal(short.outcome.showdown, true);
  assert.equal(short.board.length, 5);
});

test('淘汰后进入单挑，避免连续两次大盲；单挑翻牌后大盲先行动', () => {
  const state = P.start([10, 200, 200]);
  rig(state, cards([2, '♣'], [7, '♦'], [9, '♥'], [11, '♠'], [12, '♣']), [
    cards([3, '♦'], [4, '♥']), cards([11, '♣'], [11, '♦']), cards([14, '♠'], [14, '♣'])
  ]);
  while (!state.outcome) assert.ok(P.act(state, 'match'));
  assert.equal(state.players[0].stack, 0);
  const headsUp = P.nextHand(state, random(1));
  assert.deepEqual([headsUp.button, headsUp.small, headsUp.big, headsUp.turn], [2, 2, 1, 2]);
  assert.equal(headsUp.players[0].hole.length, 0);
  assert.ok(P.act(headsUp, 'match'));
  assert.ok(P.act(headsUp, 'match'));
  assert.equal(headsUp.street, 1);
  assert.equal(headsUp.turn, 1);
});

test('模拟 72 手不同筹码与下注轨迹，不丢牌、不丢筹码', () => {
  for (let seed = 0; seed < 72; seed++) {
    const rng = random(seed);
    const stacks = [0, 0, 0].map(() => 1 + Math.floor(rng() * 400));
    const state = P.start(stacks, seed % 3, rng);
    let turns = 0;
    while (!state.outcome && turns++ < 120) {
      const { call, canRaise, max, min } = P.legal(state);
      const roll = rng();
      const valid = seed % 8 === 0 ? P.ai(state, rng)
        : canRaise && roll < 0.3 ? P.act(state, 'raise', Math.min(max, min + Math.floor(rng() * 60)))
          : call && roll < 0.39 ? P.act(state, 'fold') : P.act(state, 'match');
      assert.ok(valid);
      assert.equal(sum(state.players.map(({ stack }) => stack)) + (state.outcome ? 0 : P.pot(state)), sum(stacks));
    }
    assert.ok(state.outcome, `牌局未结束: ${seed}`);
    assert.equal(sum(state.outcome.deltas), 0);
    assert.equal(sum(state.outcome.payouts) + sum(state.outcome.refunds), P.pot(state));
    const dealt = state.players.flatMap(({ hole }) => hole).concat(state.board);
    assert.equal(new Set(dealt.map(({ id }) => id)).size, dealt.length);
  }
});

const assert = require('node:assert/strict');
const test = require('node:test');
const R = require('../rules');
const G = require('../round');

const deck = R.deck();
const wild = { mode: R.WILD, wild: [7, 9] };
const score = { mode: R.SCORE, wild: [] };
const cards = (...ranks) => {
  const shuffled = [...deck];
  return ranks.map((rank) => shuffled.splice(shuffled.findIndex((card) => card.rank === rank), 1)[0]);
};
const find = (rules, type, hand, rank) => R.moves(hand, rules, null, true)
  .find((play) => play.type === type && (rank === undefined || play.rank === rank));
const sum = (values) => values.reduce((a, b) => a + b, 0);

function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

test('标准牌型、连续限制和同牌型同长度压制', () => {
  assert.equal(deck.length, 54);
  assert.equal(new Set(deck.map(({ id }) => id)).size, 54);
  assert.equal(R.points(deck), 100);
  const cases = [
    ['single', [17]], ['pair', [15, 15]], ['triple', [3, 3, 3]], ['tripleOne', [3, 3, 3, 16]],
    ['triplePair', [3, 3, 3, 4, 4]], ['straight', [10, 11, 12, 13, 14]],
    ['doubleStraight', [3, 3, 4, 4, 5, 5]], ['plane', [3, 3, 3, 4, 4, 4]],
    ['planeSingle', [3, 3, 3, 4, 4, 4, 5, 5]], ['planePair', [3, 3, 3, 4, 4, 4, 5, 5, 6, 6]],
    ['fourSingle', [3, 3, 3, 3, 4, 4]], ['fourPair', [3, 3, 3, 3, 4, 4, 5, 5]]
  ];
  for (const [type, hand] of cases) assert.ok(find(score, type, cards(...hand)), type);
  assert.equal(find(score, 'straight', cards(11, 12, 13, 14, 15)), undefined);
  assert.equal(find(score, 'planeSingle', cards(3, 3, 3, 3, 4, 4, 4, 5)), undefined);
  const short = find(score, 'straight', cards(3, 4, 5, 6, 7));
  assert.ok(R.beats(find(score, 'straight', cards(4, 5, 6, 7, 8)), short));
  assert.ok(!R.beats(find(score, 'straight', cards(4, 5, 6, 7, 8, 9)), short));
  assert.ok(!R.beats(find(score, 'triplePair', cards(13, 13, 13, 14, 14)), short));
});

test('癞子代牌映射、原点数与王的限制', () => {
  assert.equal(find(wild, 'single', cards(7), 7).rank, 7);
  assert.equal(find(wild, 'single', cards(7), 16), undefined);
  assert.equal(find(wild, 'pair', cards(7, 7), 3), undefined);
  assert.ok(find(wild, 'pair', cards(3, 7), 3));
  assert.equal(find(wild, 'pair', cards(16, 7), 16), undefined);
  assert.equal(find(wild, 'rocket', cards(16, 7)), undefined);
  const straight = find(wild, 'straight', cards(3, 4, 6, 7, 9), 7);
  assert.deepEqual(straight.layout.map(({ rank }) => rank), [3, 4, 5, 6, 7]);
  assert.equal(straight.layout.find(({ rank }) => rank === 5).card.rank, 9);
  assert.ok(find(wild, 'planePair', cards(3, 3, 3, 4, 4, 7, 5, 9, 6, 6), 4));
});

test('天地癞子炸弹级别覆盖四张至十二张和王炸', () => {
  const ascending = [
    find(wild, 'soft', cards(15, 15, 15, 7)),
    find(wild, 'hard', cards(3, 3, 3, 3)),
    find(wild, 'mixed', cards(7, 7, 7, 9)),
    find(wild, 'pure', cards(7, 7, 7, 7)),
    find(wild, 'soft', cards(3, 3, 3, 7, 9)),
    find(wild, 'mixed', cards(7, 7, 7, 9, 9)),
    find(wild, 'mixed', cards(7, 7, 7, 7, 9, 9, 9, 9)),
    find(wild, 'soft', cards(3, 3, 3, 3, 7, 7, 7, 7, 9, 9, 9, 9)),
    find(wild, 'rocket', cards(16, 17))
  ];
  assert.deepEqual(ascending.map(({ factor }) => factor), [2, 4, 4, 4, 6, 6, 6, 6, 6]);
  for (let i = 1; i < ascending.length; i++) {
    assert.ok(R.beats(ascending[i], ascending[i - 1]));
    assert.ok(!R.beats(ascending[i - 1], ascending[i]));
  }
});

test('510K 炸弹符合腾讯版优先级，同级不互压', () => {
  const mixed = find(score, 'mixed510', [deck[8], deck[29], deck[42]]);
  const hard = find(score, 'hard', cards(15, 15, 15, 15));
  const suited = find(score, 'suited510', [deck[8], deck[28], deck[40]]);
  const suitedSpades = find(score, 'suited510', [deck[11], deck[31], deck[43]]);
  assert.equal(find(wild, 'suited510', [deck[8], deck[28], deck[40]]), undefined);
  assert.ok(R.beats(mixed, find(score, 'triple', cards(15, 15, 15))));
  assert.ok(R.beats(hard, mixed));
  assert.ok(R.beats(suited, hard));
  assert.ok(R.beats(find(score, 'rocket', cards(16, 17)), suited));
  assert.ok(!R.beats(suited, suitedSpades));
  assert.ok(!R.beats(suitedSpades, suited));
});

test('叫抢、重发、身份底牌及加倍', () => {
  const state = G.start(R.WILD, random(2024));
  const first = state.turn;
  const second = (first + 1) % 3;
  const third = (first + 2) % 3;
  assert.deepEqual(state.hands.map((hand) => hand.length), [17, 17, 17]);
  assert.equal(state.rules.wild.length, 1);
  assert.ok(G.bid(state, false));
  assert.ok(G.bid(state, true));
  assert.equal(state.turn, third);
  assert.ok(G.bid(state, true));
  assert.equal(state.turn, second);
  assert.ok(G.bid(state, false));
  assert.equal(state.landlord, third);
  assert.equal(state.multiplier, 2);
  assert.equal(state.hands[third].length, 20);
  assert.ok(state.bottom.every((card) => state.hands[third].includes(card)));
  assert.equal(new Set(state.rules.wild).size, 2);
  G.double(state, false);
  G.double(state, true);
  G.double(state, false);
  assert.equal(state.turn, third);
  assert.deepEqual(state.doubled, [1, 2, 1]);

  const redeal = G.start(R.WILD, random(88));
  const before = redeal.hands;
  for (let i = 0; i < 3; i++) G.bid(redeal, false);
  assert.equal(redeal.bidCount, 0);
  assert.equal(redeal.phase, 'bid');
  assert.notDeepEqual(redeal.hands, before);
});

function fixture(mode, hand0, hand1, hand2) {
  return Object.assign(G.start(mode, random(77)), {
    phase: 'play', turn: 0, hands: [hand0, hand1, hand2],
    ...(mode === R.WILD ? { rules: wild, landlord: 0 } : {})
  });
}

test('510K 牌墩结算、争先奖励和余牌罚分不重复', () => {
  const [a, b] = cards(5, 3);
  const [c, d] = cards(10, 4);
  const [e] = cards(13);
  const state = fixture(R.SCORE, [a, b], [c, d], [e]);
  assert.ok(!G.pass(state));
  assert.ok(!G.play(state, [c.id]));
  assert.ok(!G.play(state, [a.id, a.id]));
  assert.ok(G.play(state, [a.id]));
  assert.ok(G.pass(state));
  assert.ok(G.pass(state));
  assert.equal(state.turn, 0);
  assert.equal(G.target(state), null);
  assert.equal(state.pot, 0);
  assert.deepEqual(state.captured, [5, 0, 0]);
  assert.ok(G.play(state, [b.id]));
  assert.equal(state.phase, 'done');
  assert.deepEqual(state.outcome.award, [60, -30, -30]);
  assert.deepEqual(state.outcome.penalty, [40, -20, -20]);
  assert.deepEqual(state.outcome.deltas, [110, -55, -55]);
  assert.ok(!G.play(state, [b.id]));
});

test('510K 非最大单牌送走下家，只包赔另一家的争先分', () => {
  const [low, high, last, other] = cards(3, 15, 8, 5);
  const state = fixture(R.SCORE, [low, high], [last], [other]);
  assert.ok(G.play(state, [low.id]));
  assert.ok(G.play(state, [last.id]));
  assert.equal(state.outcome.liable, 0);
  assert.deepEqual(state.outcome.award, [-60, 60, 0]);
  assert.deepEqual(state.outcome.penalty, [0, 10, -10]);
});

test('爆分因子、春天与反春和个人加倍按接战双方结算', () => {
  const [a, b, c, d, e, f] = cards(4, 4, 4, 4, 3, 6);
  const state = fixture(R.WILD, [a, b, c, d], [e], [f]);
  state.doubled = [2, 1, 2];
  assert.ok(G.play(state, [a.id, b.id, c.id, d.id]));
  assert.equal(state.outcome.spring, '春天');
  assert.equal(state.multiplier, 8);
  assert.deepEqual(state.outcome.deltas, [48, -16, -32]);

  const [g, h, i, j] = cards(3, 5, 4, 6);
  const reverse = fixture(R.WILD, [g, h], [i], [j]);
  assert.ok(G.play(reverse, [g.id]));
  assert.ok(G.play(reverse, [i.id]));
  assert.equal(reverse.outcome.spring, '反春');
  assert.deepEqual(reverse.outcome.deltas, [-4, 2, 2]);
});

test('两个模式各模拟 80 局，提示均可提交且结算守恒', () => {
  for (const mode of [R.WILD, R.SCORE]) {
    for (let seed = 0; seed < 80; seed++) {
      const state = G.start(mode, random(seed));
      if (mode === R.SCORE) {
        assert.deepEqual(state.hands.map((hand) => hand.length), [18, 18, 18]);
        assert.ok(state.hands[state.turn].some(({ id }) => id === 0));
      }
      let step = 0;
      while (state.phase !== 'done' && step++ < 250) {
        if (state.phase === 'play') {
          for (const move of R.ordered(state.hands[state.turn], state.rules, G.target(state))) {
            assert.ok(R.moves(move.cards, state.rules, G.target(state), true)
              .some((option) => option.key === move.key), `无效提示：${mode}, ${seed}, ${move.key}`);
          }
        }
        assert.ok(G.ai(state), `未能出牌：${mode}, ${seed}, ${step}`);
      }
      assert.equal(state.phase, 'done');
      assert.equal(sum(state.outcome.deltas), 0);
      assert.equal(state.hands[state.outcome.winner].length, 0);
      if (mode === R.SCORE) assert.equal(sum(state.captured) + sum(state.outcome.remaining), 100);
    }
  }
});

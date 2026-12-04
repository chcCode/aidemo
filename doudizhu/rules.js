(function () {
  'use strict';

  const WILD = 'wild';
  const SCORE = '510k';
  const SUITS = ['♣', '♦', '♥', '♠'];
  const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2', '小王', '大王'];
  const names = {
    single: '单张', pair: '对子', triple: '三张', tripleOne: '三带一', triplePair: '三带二',
    straight: '顺子', doubleStraight: '连对', plane: '飞机', planeSingle: '飞机带单',
    planePair: '飞机带对', fourSingle: '四带二单', fourPair: '四带两对',
    soft: '软炸', hard: '硬炸', pure: '纯癞子炸', mixed: '天地癞子炸',
    mixed510: '杂花 510K', suited510: '同花 510K', rocket: '王炸'
  };

  function deck() {
    const cards = [];
    for (let rank = 3; rank <= 15; rank++) {
      SUITS.forEach((suit, i) => cards.push({ id: (rank - 3) * 4 + i, rank, suit }));
    }
    return cards.concat({ id: 52, rank: 16, suit: '' }, { id: 53, rank: 17, suit: '' });
  }

  const rankName = (rank) => RANKS[rank - 3];
  const sortCards = (cards) => [...cards].sort((a, b) => b.rank - a.rank || b.id - a.id);
  const isWild = (card, rules) => rules.mode === WILD && rules.wild.includes(card.rank);
  const points = (cards) => cards.reduce((sum, { rank }) =>
    sum + (rank === 5 ? 5 : rank === 10 || rank === 13 ? 10 : 0), 0);

  function arrange(cards, ranks) {
    const remaining = [...cards];
    const assignments = ranks.map((rank) => {
      const i = remaining.findIndex((card) => card.rank === rank);
      return i < 0 ? null : remaining.splice(i, 1)[0];
    });
    return assignments.map((card, i) => ({ card: card || remaining.shift(), rank: ranks[i] }));
  }

  function makePlay(type, rank, cards, mapped = cards.map((card) => card.rank), power = 0, factor = 1) {
    const layout = arrange(cards, mapped);
    return {
      type, rank, cards, layout, power, factor,
      sameRank: layout.every((item) => item.card.rank === item.rank),
      key: `${type}:${rank}:${cards.map((card) => card.id).sort((a, b) => a - b).join(',')}`
    };
  }

  function beats(play, target) {
    if (!target) return true;
    if (play.power || target.power) {
      return play.power > target.power || (play.power === target.power && play.rank > target.rank);
    }
    return play.type === target.type && play.cards.length === target.cards.length && play.rank > target.rank;
  }

  function moves(hand, rules, target = null, exact = false) {
    const result = new Map();
    const pools = Array.from({ length: 18 }, () => []);
    const wilds = [];
    for (const card of hand) {
      (isWild(card, rules) ? wilds : pools[card.rank]).push(card);
    }

    function offer(play) {
      if ((!exact || play.cards.length === hand.length) && beats(play, target)) {
        result.set(play.key, play);
      }
    }

    function shape(type, start, span, width, wingCount = 0, wingWidth = 0, standalone = false) {
      const total = span * width + wingCount * wingWidth;
      const high = start + span - 1;
      if (total > hand.length || (exact && total !== hand.length)) return;
      if (target && (target.power || target.type !== type || target.cards.length !== total || high <= target.rank)) return;

      const body = [];
      const mapped = [];
      let missing = 0;
      for (let rank = start; rank <= high; rank++) {
        const natural = pools[rank].slice(0, width);
        const deficit = width - natural.length;
        if (rank > 15 && deficit) return;
        missing += deficit;
        body.push(...natural);
        mapped.push(...Array(width).fill(rank));
      }
      if (missing > wilds.length) return;
      if (standalone && missing === total) {
        const original = wilds.filter((card) => card.rank === start).slice(0, width);
        if (original.length === width) offer(makePlay(type, high, original, mapped));
        return;
      }

      if (!wingCount) {
        offer(makePlay(type, high, body.concat(wilds.slice(0, missing)), mapped));
        return;
      }

      const eligible = [];
      for (let rank = 3; rank <= (wingWidth === 1 ? 17 : 15); rank++) {
        if (rank < start || rank > high) eligible.push(rank);
        else if (exact && pools[rank].length > width) return;
      }

      if (wingWidth === 1) {
        const wing = eligible.flatMap((rank) => pools[rank].slice(0, 2));
        const naturalCount = eligible.reduce((count, rank) => count + pools[rank].length, 0);
        if (exact && (naturalCount !== wing.length || wing.length > wingCount)) return;
        wing.length = Math.min(wing.length, wingCount);
        const fill = wingCount - wing.length;
        if (missing + fill > wilds.length) return;
        const ranks = wing.map((card) => card.rank);
        for (const card of wilds.slice(missing, missing + fill)) {
          const canUse = (rank) => eligible.includes(rank) && ranks.filter((value) => value === rank).length < 2;
          const rank = canUse(card.rank) ? card.rank : eligible.find((value) => value <= 15 && canUse(value));
          if (rank === undefined) return;
          ranks.push(rank);
        }
        offer(makePlay(type, high, body.concat(wing, wilds.slice(0, missing + fill)), mapped.concat(ranks)));
        return;
      }

      if (exact && (pools[16].length || pools[17].length || eligible.some((rank) => pools[rank].length > 2))) return;
      const required = exact ? eligible.filter((rank) => pools[rank].length > 0) : [];
      const pairRanks = eligible.filter((rank) => !required.includes(rank))
        .sort((a, b) => Math.min(2, pools[b].length) - Math.min(2, pools[a].length) || a - b);
      if (required.length > wingCount) return;
      const wingRanks = required.concat(pairRanks.slice(0, wingCount - required.length));
      if (wingRanks.length !== wingCount) return;
      const wings = wingRanks.flatMap((rank) => pools[rank].slice(0, 2));
      const wildCount = missing + wingCount * 2 - wings.length;
      if (wildCount > wilds.length) return;
      offer(makePlay(type, high, body.concat(wings, wilds.slice(0, wildCount)),
        mapped.concat(wingRanks.flatMap((rank) => [rank, rank]))));
    }

    for (let rank = 3; rank <= 17; rank++) {
      shape('single', rank, 1, 1, 0, 0, true);
      if (rank > 15) continue;
      shape('pair', rank, 1, 2, 0, 0, true);
      shape('triple', rank, 1, 3, 0, 0, true);
      shape('tripleOne', rank, 1, 3, 1, 1);
      shape('triplePair', rank, 1, 3, 1, 2);
      shape('fourSingle', rank, 1, 4, 2, 1);
      shape('fourPair', rank, 1, 4, 2, 2);
      for (let span = 2; span <= Math.min(15 - rank, hand.length); span++) {
        if (span >= 5) shape('straight', rank, span, 1);
        if (span * 2 > hand.length) continue;
        if (span >= 3) shape('doubleStraight', rank, span, 2);
        shape('plane', rank, span, 3);
        shape('planeSingle', rank, span, 3, span, 1);
        shape('planePair', rank, span, 3, span, 2);
      }
    }

    if (pools[16].length && pools[17].length) {
      offer(makePlay('rocket', 0, [pools[16][0], pools[17][0]], undefined, 100, rules.mode === WILD ? 6 : 1));
    }

    for (let rank = 3; rank <= 15; rank++) {
      if (pools[rank].length === 4) {
        offer(makePlay('hard', rank, pools[rank], undefined, 14, rules.mode === WILD ? 4 : 1));
      }
      if (rules.mode !== WILD || !pools[rank].length) continue;
      for (let n = 4; n <= pools[rank].length + wilds.length; n++) {
        const natural = pools[rank].slice(0, Math.min(n - 1, pools[rank].length));
        if (n - natural.length <= wilds.length) {
          offer(makePlay('soft', rank, natural.concat(wilds.slice(0, n - natural.length)),
            Array(n).fill(rank), n === 4 ? 13 : n * 4, n === 4 ? 2 : 6));
        }
      }
    }

    if (rules.mode === WILD) {
      const [sky, earth] = rules.wild.map((rank) => wilds.filter((card) => card.rank === rank));
      for (const group of [sky, earth].filter(Boolean)) {
        if (group.length === 4) offer(makePlay('pure', group[0].rank, group, undefined, 16, 4));
      }
      if (sky && earth) {
        for (let n = 4; n <= wilds.length; n++) {
          const a = Math.min(sky.length, n - 1);
          if (a && n - a <= earth.length) {
            offer(makePlay('mixed', 0, sky.slice(0, a).concat(earth.slice(0, n - a)),
              undefined, n === 4 ? 15 : n * 4 + 1, n === 4 ? 4 : 6));
          }
        }
      }
    } else {
      for (const five of pools[5]) {
        for (const ten of pools[10]) {
          for (const king of pools[13]) {
            const suited = five.suit === ten.suit && ten.suit === king.suit;
            offer(makePlay(suited ? 'suited510' : 'mixed510', 0, [five, ten, king], undefined, suited ? 30 : 10));
          }
        }
      }
    }
    return [...result.values()];
  }

  function ordered(hand, rules, target = null) {
    return moves(hand, rules, target).sort((a, b) => {
      const weight = (play) => {
        const wildCount = play.cards.filter((card) => isWild(card, rules)).length;
        const finishing = play.cards.length === hand.length ? -10000 : 0;
        if (target) return finishing + play.power * 100 + play.rank + wildCount * 1.8;
        const powerCost = play.power ? 42 + play.power : 0;
        return finishing + powerCost - play.cards.length * 5 + play.rank * 0.6 + wildCount * 2;
      };
      return weight(a) - weight(b);
    });
  }

  function label(play) {
    if (play.type === 'soft' || play.type === 'mixed') return `${play.cards.length} 张${names[play.type]}`;
    return names[play.type];
  }

  const api = { WILD, SCORE, deck, rankName, sortCards, isWild, points, moves, ordered, beats, label };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.DdzRules = api;
})();

(function () {
  'use strict';

  const R = typeof module !== 'undefined' && module.exports ? require('./rules') : globalThis.DdzRules;
  const SEATS = [0, 1, 2];
  const SMALL = 5;
  const BIG = 10;
  const BUY_IN = 500;
  const STREETS = ['翻牌前', '翻牌', '转牌', '河牌'];
  const HANDS = ['高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺', '皇家同花顺'];
  const deck = () => R.deck().filter((card) => card.rank < 16)
    .map((card) => ({ ...card, rank: card.rank === 15 ? 2 : card.rank }));

  function compare(a, b) {
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return a[i] - b[i];
    }
    return 0;
  }

  function five(cards) {
    const ranks = cards.map(({ rank }) => rank).sort((a, b) => b - a);
    const counts = new Map();
    for (const rank of ranks) counts.set(rank, (counts.get(rank) || 0) + 1);
    const groups = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    const flush = cards.every(({ suit }) => suit === cards[0].suit);
    const straight = counts.size === 5 && (ranks[0] - ranks[4] === 4 ? ranks[0]
      : ranks[0] === 14 && ranks[1] === 5 ? 5 : 0);
    if (flush && straight) return straight === 14 ? [9] : [8, straight];
    if (groups[0][1] === 4) return [7, groups[0][0], groups[1][0]];
    if (groups[0][1] === 3 && groups[1][1] === 2) return [6, groups[0][0], groups[1][0]];
    if (flush) return [5, ...ranks];
    if (straight) return [4, straight];
    const groupRanks = groups.map(([rank]) => rank);
    if (groups[0][1] === 3) return [3, ...groupRanks];
    if (groups[0][1] === 2) return [groups[1][1] === 2 ? 2 : 1, ...groupRanks];
    return [0, ...ranks];
  }

  function evaluate(cards) {
    let best = null;
    for (let a = 0; a < cards.length - 4; a++) {
      for (let b = a + 1; b < cards.length - 3; b++) {
        for (let c = b + 1; c < cards.length - 2; c++) {
          for (let d = c + 1; d < cards.length - 1; d++) {
            for (let e = d + 1; e < cards.length; e++) {
              const score = five([cards[a], cards[b], cards[c], cards[d], cards[e]]);
              if (!best || compare(score, best) > 0) best = score;
            }
          }
        }
      }
    }
    return best;
  }

  const clockwise = (seat) => [1, 2, 3].map((offset) => (seat + offset) % 3);
  const live = (state) => SEATS.filter((seat) => !state.players[seat].folded);
  const pot = (state) => state.players.reduce((total, player) => total + player.total, 0);

  function commit(player, amount) {
    player.stack -= amount;
    player.street += amount;
    player.total += amount;
  }

  function settle(state, showdown) {
    const contenders = live(state);
    const values = state.players.map((player, seat) =>
      showdown && contenders.includes(seat) ? evaluate(state.board.concat(player.hole)) : null);
    const payouts = [0, 0, 0];
    const refunds = [0, 0, 0];
    const layers = [];
    const levels = [...new Set(state.players.map(({ total }) => total))].sort((a, b) => a - b);
    let previous = 0;
    for (const level of levels) {
      const contributors = SEATS.filter((seat) => state.players[seat].total >= level);
      const amount = (level - previous) * contributors.length;
      previous = level;
      if (!amount) continue;
      if (contributors.length === 1) {
        refunds[contributors[0]] += amount;
        continue;
      }
      const eligible = showdown ? contributors.filter((seat) => contenders.includes(seat)) : contenders;
      const last = layers.at(-1);
      if (last && (!eligible.length || eligible.every((seat) => last.eligible.includes(seat)) &&
          eligible.length === last.eligible.length)) {
        last.amount += amount;
      } else {
        layers.push({ amount, eligible });
      }
    }

    const pots = layers.map(({ amount, eligible }) => {
      let winners = eligible;
      if (showdown) {
        winners = [];
        for (const seat of eligible) {
          const order = winners.length ? compare(values[seat], values[winners[0]]) : 1;
          if (order > 0) winners = [seat];
          else if (order === 0) winners.push(seat);
        }
      }
      const share = Math.floor(amount / winners.length);
      let extra = amount % winners.length;
      for (const seat of clockwise(state.button).filter((id) => winners.includes(id))) {
        payouts[seat] += share + (extra > 0 ? 1 : 0);
        extra--;
      }
      return { amount, winners };
    });
    const deltas = state.players.map((player, seat) => payouts[seat] + refunds[seat] - player.total);
    state.players.forEach((player, seat) => { player.stack += payouts[seat] + refunds[seat]; });
    state.outcome = { showdown, contenders, values, payouts, refunds, pots, deltas };
    state.turn = null;
  }

  function nextTurn(state, after) {
    const contenders = live(state);
    if (contenders.length === 1) return settle(state, false);
    const able = contenders.filter((seat) => state.players[seat].stack > 0);
    if (able.length === 1) {
      const seat = able[0];
      state.bet = Math.max(...contenders.filter((id) => id !== seat).map((id) => state.players[id].street));
      if (state.players[seat].street < state.bet) {
        state.turn = seat;
        return;
      }
    } else if (able.length > 1) {
      const turn = clockwise(after).find((seat) => able.includes(seat) &&
        (state.players[seat].actedAt === null || state.players[seat].street < state.bet));
      if (turn !== undefined) {
        state.turn = turn;
        return;
      }
    }

    if (state.street === 3) return settle(state, true);
    state.street++;
    state.deck.pop(); // Burn one before dealing each community street.
    for (let i = 0; i < (state.street === 1 ? 3 : 1); i++) state.board.push(state.deck.pop());
    state.bet = 0;
    state.minRaise = BIG;
    state.players.forEach((player) => {
      player.street = 0;
      player.actedAt = null;
      player.action = '';
    });
    nextTurn(state, state.button);
  }

  function start(stacks = [BUY_IN, BUY_IN, BUY_IN], previousButton = -1, random = Math.random) {
    const funded = SEATS.filter((seat) => stacks[seat] > 0);
    if (funded.length < 2) return null;
    const cards = deck();
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    const button = clockwise((previousButton + 3) % 3).find((seat) => funded.includes(seat));
    const small = funded.length === 2 ? button : clockwise(button).find((seat) => funded.includes(seat));
    const big = clockwise(small).find((seat) => funded.includes(seat));
    const state = {
      players: stacks.map((stack) => ({ stack, street: 0, total: 0, folded: stack === 0,
        actedAt: null, action: '', hole: [] })),
      button, small, big, deck: cards, board: [], street: 0, bet: BIG, minRaise: BIG, turn: null, outcome: null
    };
    for (let i = 0; i < 2; i++) {
      for (const seat of clockwise(button).filter((id) => funded.includes(id))) state.players[seat].hole.push(cards.pop());
    }
    for (const [seat, blind, label] of [[small, SMALL, '小盲'], [big, BIG, '大盲']]) {
      const player = state.players[seat];
      const paid = Math.min(blind, player.stack);
      commit(player, paid);
      player.action = `${label} ${paid}`;
    }
    nextTurn(state, big);
    return state;
  }

  function nextHand(state, random = Math.random) {
    if (!state.outcome) return null;
    const stacks = state.players.map(({ stack }) => stack);
    const funded = SEATS.filter((seat) => stacks[seat] > 0);
    // At heads-up the next big blind is eligible clockwise from the previous big blind.
    const previous = funded.length === 2 ? clockwise(state.big).find((seat) => funded.includes(seat)) : state.button;
    return start(stacks, previous, random);
  }

  function legal(state) {
    if (state.turn === null) return null;
    const player = state.players[state.turn];
    const call = Math.max(0, state.bet - player.street);
    const max = player.stack + player.street;
    const min = state.bet + state.minRaise;
    const canRaise = max > state.bet && (player.actedAt === null || state.bet - player.actedAt >= state.minRaise) &&
      live(state).some((seat) => seat !== state.turn && state.players[seat].stack > 0);
    return { call: Math.min(call, player.stack), min, max, canRaise, canAllIn: call >= player.stack || canRaise };
  }

  function potRaiseTo(state, percent) {
    const choices = legal(state);
    if (!choices?.canRaise || choices.max < choices.min || !Number.isInteger(percent) || percent <= 0 || percent > 100) {
      return null;
    }
    // Bet the fraction of the pot that would exist after calling, on top of the current bet.
    const target = state.bet + Math.round((pot(state) + choices.call) * percent / 100);
    return Math.min(choices.max, Math.max(choices.min, target));
  }

  function act(state, action, amount) {
    const choices = legal(state);
    if (!choices) return false;
    const seat = state.turn;
    const player = state.players[seat];
    if (action === 'fold' && choices.call) {
      player.folded = true;
      player.action = '弃牌';
    } else if (action === 'match') {
      commit(player, choices.call);
      player.action = choices.call ? (player.stack ? `跟注 ${choices.call}` : `全下跟注 ${choices.call}`) : '过牌';
    } else if (action === 'raise' && choices.canRaise && Number.isInteger(amount) &&
      amount > state.bet && amount <= choices.max && (amount >= choices.min || amount === choices.max)) {
      const raise = amount - state.bet;
      if (raise >= state.minRaise) state.minRaise = raise;
      const opening = !state.bet;
      state.bet = amount;
      commit(player, amount - player.street);
      player.action = `${player.stack ? (opening ? '下注' : '加注到') : '全下到'} ${amount}`;
    } else return false;
    player.actedAt = state.bet;
    nextTurn(state, seat);
    return true;
  }

  function equity(hole, board, opponentCount, random) {
    const known = new Set(hole.concat(board).map(({ id }) => id));
    const pool = deck().filter(({ id }) => !known.has(id));
    let share = 0;
    for (let trial = 0; trial < 32; trial++) {
      const sampled = [...pool];
      const needs = 5 - board.length + opponentCount * 2;
      for (let i = 0; i < needs; i++) {
        const j = i + Math.floor(random() * (sampled.length - i));
        [sampled[i], sampled[j]] = [sampled[j], sampled[i]];
      }
      const publicCards = board.concat(sampled.slice(0, 5 - board.length));
      const mine = evaluate(publicCards.concat(hole));
      let ties = 1;
      for (let i = 5 - board.length; i < needs; i += 2) {
        const order = compare(mine, evaluate(publicCards.concat(sampled[i], sampled[i + 1])));
        if (order < 0) { ties = 0; break; }
        if (order === 0) ties++;
      }
      if (ties) share += 1 / ties;
    }
    return share / 32;
  }

  function ai(state, random = Math.random) {
    const choices = legal(state);
    if (!choices) return false;
    const count = live(state).length;
    const size = pot(state);
    const win = equity(state.players[state.turn].hole, state.board, count - 1, random);
    const odds = choices.call / (size + choices.call);
    if (choices.call && win + 0.045 < odds) return act(state, 'fold');
    const roll = random();
    if (choices.canRaise && ((win > 1 / count + 0.14 && roll < 0.65) || (!choices.call && roll < 0.055))) {
      const target = state.bet + Math.max(state.minRaise, Math.round(size * (win > 0.76 ? 0.7 : 0.44)));
      return act(state, 'raise', Math.min(choices.max, target));
    }
    return act(state, 'match');
  }

  const api = { BUY_IN, SMALL, BIG, STREETS, HANDS, deck, evaluate, compare, pot, start, nextHand, legal, potRaiseTo, act, ai };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.Holdem = api;
})();

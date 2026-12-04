(function () {
  'use strict';

  const R = typeof module !== 'undefined' && module.exports ? require('./rules') : globalThis.DdzRules;
  const next = (seat) => (seat + 1) % 3;
  const seats = [0, 1, 2];

  function start(mode, random = Math.random) {
    const cards = R.deck();
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }

    const wildMode = mode === R.WILD;
    const size = wildMode ? 17 : 18;
    const hands = seats.map((seat) => R.sortCards(cards.slice(seat * size, (seat + 1) * size)));
    const turn = wildMode ? Math.floor(random() * 3) : hands.findIndex((hand) => hand.some(({ id }) => id === 0));
    const sky = 3 + Math.floor(random() * 13);
    return {
      rules: { mode, wild: wildMode ? [sky] : [] }, hands, bottom: wildMode ? cards.slice(51) : [],
      phase: wildMode ? 'bid' : 'play', turn, landlord: null, caller: null,
      bidCount: 0, robCount: 0, dropped: [], doubleCount: 0, doubled: [1, 1, 1], multiplier: 1,
      plays: [null, null, null], lastActs: [null, null, null], playedCount: [0, 0, 0], table: null, passes: 0,
      pot: 0, captured: [0, 0, 0], trickDeltas: [0, 0, 0], lastCapture: null, outcome: null,
      notice: wildMode ? '' : '持有梅花 3 的玩家先出', random
    };
  }

  function pickLandlord(state) {
    const seat = state.landlord;
    const rank = 3 + Math.floor(state.random() * 12);
    state.rules.wild.push(rank >= state.rules.wild[0] ? rank + 1 : rank);
    state.hands[seat] = R.sortCards(state.hands[seat].concat(state.bottom));
    state.phase = 'double';
    state.turn = 0;
  }

  function bid(state, accept) {
    if (state.phase !== 'bid' && state.phase !== 'rob') return false;
    const seat = state.turn;
    state.notice = '';
    if (state.phase === 'bid') {
      state.bidCount++;
      state.lastActs[seat] = accept ? '叫地主' : '不叫';
      if (accept) {
        state.caller = seat;
        state.landlord = seat;
        state.phase = 'rob';
      } else {
        state.dropped.push(seat);
        if (state.bidCount === 3) {
          Object.assign(state, start(R.WILD, state.random));
          state.notice = '三家都不叫，已重新发牌';
          return true;
        }
      }
      state.turn = next(seat);
    } else {
      state.lastActs[seat] = accept ? '抢地主' : '不抢';
      if (accept) {
        state.landlord = seat;
        state.robCount++;
        state.multiplier *= 2;
      }
      if (seat === state.caller) {
        pickLandlord(state);
        return true;
      }
      state.turn = next(seat);
    }

    if (state.phase === 'rob') {
      while (state.dropped.includes(state.turn)) state.turn = next(state.turn);
      if (state.turn === state.caller && state.robCount === 0) pickLandlord(state);
    }
    return true;
  }

  function double(state, accept) {
    if (state.phase !== 'double') return false;
    const seat = state.turn;
    state.doubled[seat] = accept ? 2 : 1;
    state.lastActs[seat] = accept ? '加倍' : '不加倍';
    if (++state.doubleCount === 3) {
      state.phase = 'play';
      state.turn = state.landlord;
      state.lastActs.fill(null);
      state.notice = '地主先出';
    } else {
      state.turn = next(seat);
    }
    return true;
  }

  function collect(state, seat) {
    state.captured[seat] += state.pot;
    seats.forEach((id) => { state.trickDeltas[id] += state.pot * (id === seat ? 2 : -1); });
    state.lastCapture = { seat, points: state.pot };
    state.pot = 0;
  }

  function finish(state, winner, liable) {
    const remaining = state.hands.map(R.points);
    const award = [0, 0, 0];
    const penalty = [0, 0, 0];
    let spring = '';
    let deltas;

    if (state.rules.mode === R.SCORE) {
      collect(state, winner);
      award[winner] = 60;
      for (const seat of seats.filter((id) => id !== winner)) {
        award[liable ?? seat] -= 30;
        penalty[seat] -= 2 * remaining[seat];
        penalty[winner] -= penalty[seat];
      }
      deltas = seats.map((seat) => state.trickDeltas[seat] + award[seat] + penalty[seat]);
    } else {
      const landlordWon = winner === state.landlord;
      const farmers = seats.filter((seat) => seat !== state.landlord);
      if (landlordWon && farmers.every((seat) => !state.playedCount[seat])) spring = '春天';
      if (!landlordWon && state.playedCount[state.landlord] === 1) spring = '反春';
      if (spring) state.multiplier *= 2;
      deltas = [0, 0, 0];
      for (const farmer of farmers) {
        const stake = state.multiplier * state.doubled[state.landlord] * state.doubled[farmer];
        deltas[farmer] = landlordWon ? -stake : stake;
        deltas[state.landlord] -= deltas[farmer];
      }
    }

    state.outcome = { winner, deltas, award, penalty, spring, liable, remaining };
    state.phase = 'done';
  }

  function target(state) {
    return state.table?.play || null;
  }

  function play(state, cards, key) {
    if (state.phase !== 'play' || !cards.length || new Set(cards).size !== cards.length) return false;
    const seat = state.turn;
    const selected = state.hands[seat].filter((card) => cards.includes(card.id));
    if (selected.length !== cards.length) return false;
    const options = R.moves(selected, state.rules, target(state), true);
    const move = key ? options.find((option) => option.key === key) : options[0];
    if (!move) return false;

    const prior = state.table;
    const other = next(seat);
    const liability = state.rules.mode === R.SCORE && prior?.seat === (seat + 2) % 3 && prior.liableTo === seat
      ? prior.seat : null;
    const liableTo = state.rules.mode === R.SCORE && move.type === 'single' && state.hands[other].length === 1
      && state.hands[seat].some((card) => card.rank > move.rank) ? other : null;
    if (!prior) state.plays.fill(null);
    state.table = { seat, play: move, liableTo };
    state.plays[seat] = move;
    state.passes = 0;
    state.playedCount[seat]++;
    state.hands[seat] = state.hands[seat].filter((card) => !cards.includes(card.id));
    state.notice = move.power ? `${R.label(move)}${move.factor > 1 ? ` · ×${move.factor}` : ''}` : '';
    state.lastCapture = null;
    if (state.rules.mode === R.SCORE) state.pot += R.points(move.cards);
    else state.multiplier *= move.factor;
    if (!state.hands[seat].length) finish(state, seat, liability);
    else state.turn = other;
    return true;
  }

  function pass(state) {
    if (state.phase !== 'play' || !state.table) return false;
    state.plays[state.turn] = 'pass';
    state.notice = '';
    if (++state.passes === 2) {
      state.turn = state.table.seat;
      if (state.rules.mode === R.SCORE) collect(state, state.turn);
      state.table = null;
      state.passes = 0;
    } else {
      state.turn = next(state.turn);
    }
    return true;
  }

  function ai(state) {
    const seat = state.turn;
    const hand = state.hands[seat];
    const strength = hand.reduce((sum, card) => sum + (R.isWild(card, state.rules) ? 2 : card.rank >= 15 ? card.rank - 14 : 0), 0);
    if (state.phase === 'bid') return bid(state, strength >= 4);
    if (state.phase === 'rob') return bid(state, strength >= 8);
    if (state.phase === 'double') return double(state, strength >= 9);
    if (state.phase !== 'play') return false;

    const plays = R.ordered(hand, state.rules, target(state));
    const opponent = (id) => state.rules.mode === R.SCORE || seat === state.landlord || id === state.landlord;
    let move = plays[0];
    if (move?.cards.length !== hand.length) {
      if (state.table && !opponent(state.table.seat) && (state.table.play.rank >= 12 || move?.power)) {
        return pass(state);
      }
      const other = next(seat);
      if (opponent(other) && state.hands[other].length === 1) {
        move = plays.find((candidate) => !candidate.power && candidate.type !== 'single') ||
          plays.filter((candidate) => candidate.type === 'single').sort((a, b) => b.rank - a.rank)[0] || move;
      }
      if (state.table && move?.power && hand.length > 6 &&
          seats.filter((id) => id !== seat && opponent(id)).every((id) => state.hands[id].length > 4)
          && state.pot < 15) return pass(state);
    }
    return move ? play(state, move.cards.map(({ id }) => id), move.key) : pass(state);
  }

  const api = { start, bid, double, target, play, pass, ai };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.DdzRound = api;
})();

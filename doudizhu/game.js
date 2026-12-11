(function () {
  'use strict';

  const R = globalThis.DdzRules;
  const G = globalThis.DdzRound;
  const S = globalThis.DdzAudio;
  const poker = globalThis.HoldemUI;
  const $ = (id) => document.getElementById(id);
  const names = ['你', '阿栗', '老茶'];
  const modes = { [R.WILD]: '天地癞子', [R.SCORE]: '510K 抢分' };
  const rulesText = {
    [R.WILD]: `
      <p><strong>叫抢地主：</strong>每人 17 张牌，三张底牌归地主。地主先出，两位农民合作；任意一家出完，其所在阵营获胜。</p>
      <p><strong>两种癞子：</strong>天癞子在叫牌前亮出，地癞子在确定地主后亮出。癞子可变成 3 到 2，不能变成王；单出按原点数，全癞子对子或三张也要同点数。</p>
      <p><strong>怎么压牌：</strong>普通牌须同牌型、同张数；顺子类不含 2 和王。王炸最大，长炸按张数，同张数癞子炸大于软炸；四张依次为纯癞子炸、天地癞子炸、硬炸、软炸。</p>
      <p><strong>怎么结算：</strong>每次抢地主 ×2；四软炸 ×2，其他四张炸弹 ×4，五张及以上炸弹和王炸 ×6；春天或反春 ×2。加倍只影响与你结算的对手。</p>`,
    [R.SCORE]: `
      <p><strong>三人各自为战：</strong>每人 18 张，无底牌、不叫地主，持梅花 3 的玩家先出。最先出完立即结束牌局。</p>
      <p><strong>特殊炸弹：</strong>王炸 ＞ 同花 510K ＞ 四张同点数炸弹 ＞ 杂花 510K ＞ 普通牌型。同级 510K 不互压。</p>
      <p><strong>吃分：</strong>5 计 5 分，10 和 K 各计 10 分。连续两家不出后，这墩的分牌归最后出牌的人，并向另外两家各收同等积分。</p>
      <p><strong>终局：</strong>先出完的玩家收当墩分，另向两家各收 30 分，以及各家手中剩余分牌的两倍。下家只剩一张时，若出非最大单牌让下家走完，需代另一家支付 30 分。</p>`
  };
  const portraits = [
    '<path fill="currentColor" d="M7 25l5-12 8 6 8-7 6 12v7c0 7-6 10-13 10S7 38 7 31z"/><path d="M13 30h2m12 0h2m-11 5q3 3 6 0" fill="none" stroke="#42432e" stroke-width="1.7" stroke-linecap="round"/><path d="M16 12l5-7 6 5-6 7z" fill="#db9958"/>',
    '<path fill="currentColor" d="M8 24 6 10l13 9h6l12-9-2 15v7c0 6-7 10-13 10S8 38 8 32z"/><path d="m8 31 12 4 2 7c-8 0-14-4-14-10m27-1-12 4-1 7c8 0 13-4 13-10" fill="#ffefdb"/><path d="M13 29h3m12 0h3m-11 7h3" stroke="#573727" stroke-width="1.7" stroke-linecap="round"/>',
    '<path fill="currentColor" d="M12 18c-2-8 2-13 5-13 3 0 5 5 5 12 2-7 6-11 8-10 3 2 3 8-1 14 5 2 8 6 8 11 0 6-6 10-15 10-8 0-15-4-15-10 0-6 3-10 8-12z"/><path d="M13 28h7v5h-7zm12 0h7v5h-7zm-5 2h5m-6 7q3 2 6 0" fill="none" stroke="#435640" stroke-width="1.5" stroke-linejoin="round"/>'
  ];
  const media = matchMedia('(max-width: 560px)');
  const selected = new Set();
  let scorebook = {};
  try {
    const stored = JSON.parse(localStorage.getItem('qingque-score'));
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) scorebook = stored;
  } catch {
    // The game remains playable when browser storage is unavailable.
  }
  let state;
  let mode = R.WILD;
  let timeout;
  let auto = false;
  let chosen = '';
  let hintMoves = null;
  let hintIndex = -1;
  let feedback = '';

  const signed = (value) => value > 0 ? `+${value}` : String(value);
  const total = () => Number.isFinite(scorebook[state.rules.mode]) ? scorebook[state.rules.mode] : 0;
  const active = () => mode !== 'holdem' && state.phase !== 'done' && state.turn === 0 && !auto;
  const isScore = () => state.rules.mode === R.SCORE;
  const eligible = () => active() && state.phase === 'play';
  const hasModal = () => $('rules-dialog').open || $('result-dialog').open;
  const nameOf = (id) => id === 0 ? '你' : names[id];

  function face(card, rank = card.rank, button = false) {
    const type = R.isWild(card, state.rules) ? state.rules.wild.indexOf(card.rank) : -1;
    const point = isScore() ? R.points([card]) : 0;
    const joker = rank > 15;
    const red = card.suit === '♥' || card.suit === '♦' || rank === 17;
    const wildName = ['天', '地'][type] || '';
    const caption = rank !== card.rank ? `原 ${R.rankName(card.rank)}` : wildName || (point ? `${point}分` : '');
    const aria = `${card.suit}${R.rankName(rank)}${caption ? `，${caption}` : ''}`;
    const classes = `card${red ? ' red' : ''}${joker ? ' joker' : ''}${type === 0 ? ' wild' : type === 1 ? ' earth' : ''}`;
    const content = `<span class="corner" aria-hidden="true">${R.rankName(rank)}${joker ? '' : `<span>${card.suit}</span>`}</span>
      <span class="pip" aria-hidden="true">${joker ? (rank === 17 ? '✶' : '✦') : card.suit}</span>
      ${caption ? `<span class="card-mark${point ? ' score' : ''}" aria-hidden="true">${caption}</span>` : ''}`;
    return button
      ? `<button type="button" class="${classes} hand-card" data-card="${card.id}" aria-label="${aria}" aria-pressed="${selected.has(card.id)}"${eligible() ? '' : ' disabled'}>${content}</button>`
      : `<div class="${classes}" role="img" aria-label="${aria}">${content}</div>`;
  }

  function drawSeats() {
    for (let id = 0; id < 3; id++) {
      const el = $(`seat-${id}`);
      const landlord = id === state.landlord;
      const role = isScore() || state.landlord === null ? '' : landlord ? '地主' : '农民';
      const count = state.hands[id].length;
      el.classList.toggle('active', state.phase !== 'done' && state.turn === id);
      el.classList.toggle('low', count <= 2);
      const sub = isScore() ? ` · 吃 ${state.captured[id]} 分` : state.doubled[id] > 1 ? ' · 已加倍' : '';
      el.innerHTML = `<span class="portrait" aria-hidden="true"><svg viewBox="0 0 44 44">${portraits[id]}</svg></span>
        <div><div class="seat-name">${names[id]}${id ? ' <b>AI</b>' : ''}${role ? ` <b class="${landlord ? 'landlord' : ''}">${role}</b>` : ''}</div>
        <div class="seat-sub"><span class="card-count">${count}</span> 张${sub}</div></div>`;
    }
  }

  function drawTable() {
    const current = G.target(state);
    $('table-mode').textContent = modes[state.rules.mode];
    $('round-meta').innerHTML = `<span>累计 ${signed(total())}</span><span>${isScore() ? '三人抢分' : `公倍 ×${state.multiplier}`}</span>`;
    if (isScore()) {
      $('table-info').innerHTML = `<div class="info-pair">当墩分<div class="info-value"><strong>${state.pot}</strong></div></div>`;
    } else {
      const [sky, earth] = state.rules.wild;
      const bottom = state.landlord !== null && state.phase !== 'rob'
        ? state.bottom.map((card) => face(card)).join('') : '<span class="card-back" aria-hidden="true"></span>'.repeat(3);
      $('table-info').innerHTML = `
        <div class="info-pair">天癞子<div class="info-value"><span class="rank-chip">${R.rankName(sky)}</span></div></div>
        <div class="info-pair">地癞子<div class="info-value"><span class="rank-chip earth">${earth ? R.rankName(earth) : '？'}</span></div></div>
        <div class="info-pair">底牌<div class="info-value">${bottom}</div></div>`;
    }
    for (let id = 0; id < 3; id++) {
      const move = state.plays[id];
      const act = state.lastActs[id];
      let html = '';
      if (move === 'pass' || act) html = `<span class="pile-label pass">${act || '不出'}</span>`;
      else if (move) {
        html = `<div class="pile-cards" style="--gaps:${Math.max(1, move.cards.length - 1)}">${move.layout.map(({ card, rank }) => face(card, rank)).join('')}</div>
          <span class="pile-label${move.power ? ' bomb' : ''}">${R.label(move)}</span>`;
      }
      $(`play-${id}`).innerHTML = html;
    }
    const capture = state.lastCapture;
    $('notice').textContent = capture?.points ? `${nameOf(capture.seat)}收下 ${capture.points} 分` : state.notice;
    $('table-footer').textContent = state.phase === 'done' ? '本局已结束'
      : current ? `要压过：${nameOf(state.table.seat)} · ${R.label(current)}`
        : state.phase === 'play' ? '新一墩 · 可自由出牌'
          : state.phase === 'double' ? '加倍只影响与自己结算的一方' : '确定地主前，底牌不公开';
  }

  function options() {
    const held = state.hands[0].filter((card) => selected.has(card.id));
    if (!held.length) return [];
    return R.moves(held, state.rules, G.target(state), true)
      .sort((a, b) => Number(b.sameRank) - Number(a.sameRank) || b.power - a.power || a.rank - b.rank);
  }

  function describe(move) {
    return move.rank && move.type !== 'pure' && move.type !== 'single'
      ? `${R.label(move)} · ${R.rankName(move.rank)}` : R.label(move);
  }

  function drawSelection() {
    const all = options();
    if (!all.some((move) => move.key === chosen)) chosen = all[0]?.key || '';
    const label = $('selection');
    if (all.length > 1) {
      label.innerHTML = `<select aria-label="选择癞子变牌牌型">${all.map((move) =>
        `<option value="${move.key}"${move.key === chosen ? ' selected' : ''}>${describe(move)}</option>`).join('')}</select>`;
    } else {
      label.textContent = all.length ? describe(all[0]) : selected.size ? `已选 ${selected.size} 张`
        : `${state.hands[0].length} 张${eligible() ? ' · 可拖选' : '手牌'}`;
    }
    $('feedback').textContent = feedback;
  }

  function drawHand() {
    cancelSweep();
    const focused = document.activeElement?.dataset.card;
    const hand = state.hands[0];
    const rows = media.matches && hand.length > 10 ? [hand.slice(0, Math.ceil(hand.length / 2)), hand.slice(Math.ceil(hand.length / 2))] : [hand];
    $('hand').innerHTML = rows.map((row) =>
      `<div class="hand-row" style="--gaps:${Math.max(1, row.length - 1)}">${row.map((card) => face(card, card.rank, true)).join('')}</div>`).join('');
    if (focused && eligible()) $('hand').querySelector(`[data-card="${focused}"]`)?.focus({ preventScroll: true });
    drawSelection();
  }

  function button(action, text, tone = 'outline', disabled = false) {
    return `<button type="button" class="${tone}" data-action="${action}"${disabled ? ' disabled' : ''}>${text}</button>`;
  }

  function drawActions() {
    const enabled = active();
    const phaseText = { bid: '叫地主', rob: '抢地主', double: '选择加倍', play: '出牌' };
    $('turn-text').textContent = state.phase === 'done' ? '本局已结算'
      : auto && state.turn === 0 ? '托管出牌中'
        : `轮到${nameOf(state.turn)}${phaseText[state.phase]}`;
    $('turn-indicator').classList.toggle('waiting', !enabled);
    $('auto').setAttribute('aria-pressed', auto);
    $('auto').textContent = auto ? '◉ 取消托管' : '◉ 托管';
    $('auto').disabled = state.phase === 'done';
    const actions = $('actions');
    if (state.phase === 'bid' || state.phase === 'rob') {
      actions.innerHTML = button('no', state.phase === 'bid' ? '不叫' : '不抢', 'outline', !enabled)
        + button('yes', phaseText[state.phase], 'primary', !enabled);
    } else if (state.phase === 'double') {
      actions.innerHTML = button('no', '不加倍', 'outline', !enabled) + button('yes', '加倍', 'primary', !enabled);
    } else if (state.phase === 'play') {
      actions.innerHTML = button('pass', '不出', 'outline', !enabled || !G.target(state))
        + button('hint', '提示', 'outline', !enabled) + button('play', '出牌', 'primary', !enabled);
    } else {
      actions.innerHTML = button('result', '查看结算') + button('new', '再来一局', 'primary');
    }
  }

  function render() {
    drawSeats();
    drawTable();
    drawHand();
    drawActions();
  }

  function teamWon() {
    return (state.outcome.winner === state.landlord) === (state.landlord === 0);
  }

  function showResult() {
    const result = state.outcome;
    $('result-title').textContent = !isScore() && teamWon() ? '漂亮，你赢了！' : `${nameOf(result.winner)}先出完了`;
    const liable = result.liable === null ? '' : ` · ${nameOf(result.liable)}包赔`;
    $('result-detail').textContent = isScore() ? `510K · ${nameOf(result.winner)}先出完${liable}`
      : `${result.winner === state.landlord ? '地主' : '农民'}获胜 · 公倍 ×${state.multiplier}${result.spring ? ` · ${result.spring}` : ''}`;
    $('result-scores').innerHTML = result.deltas.map((value, id) => {
      const detail = isScore()
        ? `吃分 ${state.captured[id]}（净 ${signed(state.trickDeltas[id])}） · 争先 ${signed(result.award[id])} · 余牌 ${signed(result.penalty[id])}`
        : `${id === state.landlord ? '地主' : '农民'} · 剩 ${state.hands[id].length} 张${state.doubled[id] > 1 ? ' · 已加倍' : ''}`;
      return `<div class="score-row"><span>${names[id]}<small>${detail}</small></span><strong class="${value < 0 ? 'negative' : ''}">${signed(value)}</strong></div>`;
    }).join('');
    if (!$('result-dialog').open) $('result-dialog').showModal();
  }

  function step(apply) {
    const { phase, turn } = state;
    if (!apply()) return false;
    if (phase === 'play') {
      const move = state.plays[turn];
      S.play(move === 'pass' ? 'pass' : move.type === 'rocket' ? 'rocket' : move.power ? 'bomb' : 'play');
      if (state.outcome) {
        const positive = isScore() ? state.outcome.deltas[0] > 0 : teamWon();
        S.play(positive ? 'win' : 'lose', move.type === 'rocket' ? 0.45 : 0.35);
      } else if (state.lastCapture?.points) {
        S.play('capture', 0.08);
      }
    } else if (phase === 'bid' && state.phase === 'bid' && state.bidCount === 0) {
      S.play('deal');
    } else {
      const action = state.lastActs[turn];
      const accepted = phase === 'double' ? state.doubled[turn] > 1 : action === '叫地主' || action === '抢地主';
      S.play(accepted ? 'bid' : 'pass');
    }
    changed();
    return true;
  }

  function schedule() {
    clearTimeout(timeout);
    if (mode !== 'holdem' && state.phase !== 'done' && !active() && !hasModal()) {
      timeout = setTimeout(() => {
        if (hasModal()) return;
        step(() => G.ai(state));
      }, state.phase === 'play' ? 630 : 510);
    }
  }

  function clearSelection() {
    selected.clear();
    chosen = '';
    feedback = '';
    hintMoves = null;
    hintIndex = -1;
  }

  function changed() {
    clearSelection();
    if (state.outcome) {
      scorebook[state.rules.mode] = total() + state.outcome.deltas[0];
      try { localStorage.setItem('qingque-score', JSON.stringify(scorebook)); } catch {}
    }
    render();
    if (state.outcome) showResult();
    schedule();
  }

  function start(ddzMode) {
    clearTimeout(timeout);
    if ($('result-dialog').open) $('result-dialog').close();
    auto = false;
    state = G.start(ddzMode);
    changed();
    S.play('deal');
  }

  function switchMode(value) {
    if (value === mode) return;
    clearTimeout(timeout);
    cancelSweep();
    mode = value;
    const showPoker = mode === 'holdem';
    $('ddz-game').hidden = showPoker;
    $('holdem-game').hidden = !showPoker;
    $('restart').textContent = showPoker ? '↻ 重置筹码' : '↻ 重新开局';
    document.querySelectorAll('.mode').forEach((el) => el.setAttribute('aria-pressed', el.dataset.mode === mode));
    poker.show(showPoker);
    if (!showPoker) {
      if (state.rules.mode !== mode) start(mode);
      else {
        render();
        schedule();
      }
    }
  }

  function hint() {
    hintMoves ??= R.ordered(state.hands[0], state.rules, G.target(state));
    if (!hintMoves.length) {
      feedback = '没有能压过的牌，可以不出。';
      drawSelection();
      return;
    }
    hintIndex = (hintIndex + 1) % hintMoves.length;
    const move = hintMoves[hintIndex];
    selected.clear();
    move.cards.forEach((card) => selected.add(card.id));
    chosen = move.key;
    feedback = `${R.label(move)} · 再点提示切换`;
    drawHand();
    S.play('select');
  }

  function act(action) {
    if (hasModal()) return;
    if (action === 'new') return start(state.rules.mode);
    if (action === 'result') return showResult();
    if (!active()) return;
    if (action === 'yes' || action === 'no') {
      step(() => (state.phase === 'double' ? G.double : G.bid)(state, action === 'yes'));
      return;
    }
    if (!eligible()) return;
    if (action === 'hint') return hint();
    if (action === 'pass') {
      step(() => G.pass(state));
      return;
    }
    if (action === 'play') {
      if (!chosen || !step(() => G.play(state, [...selected], chosen))) {
        feedback = selected.size ? '这组牌不合规则，或压不过上一手。' : '先选择手牌，或点击提示。';
        drawSelection();
      }
    }
  }

  const cancelSweep = globalThis.DdzSweep.bind($('hand'), () => eligible() && !hasModal(), (cards, select) => {
    for (const card of cards) {
      const id = Number(card.dataset.card);
      if (select) selected.add(id);
      else selected.delete(id);
      card.setAttribute('aria-pressed', select);
    }
    chosen = '';
    feedback = '';
    hintIndex = -1;
    drawSelection();
    S.play(select ? 'select' : 'deselect');
  });

  function drawSound() {
    document.querySelectorAll('[data-sound]').forEach((toggle) => {
      toggle.disabled = !S.available;
      toggle.setAttribute('aria-pressed', S.available && S.isEnabled());
      toggle.textContent = S.available ? (S.isEnabled() ? '♪ 音效开' : '♪ 音效关') : '♪ 无音效';
    });
  }

  for (const type of ['pointerup', 'click', 'keydown']) {
    document.addEventListener(type, (event) => {
      if (event.isTrusted && !event.target.matches?.('[data-sound]')) S.unlock();
    }, { capture: true });
  }
  document.querySelectorAll('[data-sound]').forEach((toggle) => toggle.addEventListener('click', () => {
    S.setEnabled(!S.isEnabled());
    drawSound();
    if (S.isEnabled()) {
      S.unlock();
      S.play('select');
    }
  }));
  $('selection').addEventListener('change', (event) => { chosen = event.target.value; });
  $('actions').addEventListener('click', (event) => act(event.target.closest('[data-action]')?.dataset.action));
  $('auto').addEventListener('click', () => {
    if (state.phase === 'done') return;
    auto = !auto;
    clearSelection();
    render();
    schedule();
  });
  $('restart').addEventListener('click', () => mode === 'holdem' ? poker.restart() : start(mode));
  $('next-game').addEventListener('click', () => start(state.rules.mode));
  document.querySelectorAll('.mode').forEach((el) => el.addEventListener('click', () => switchMode(el.dataset.mode)));
  $('rule-button').addEventListener('click', () => {
    clearTimeout(timeout);
    cancelSweep();
    poker.pause(true);
    $('rules-title').textContent = `${mode === 'holdem' ? '德州扑克' : modes[mode]} · 规则`;
    $('rule-content').innerHTML = mode === 'holdem' ? poker.text : rulesText[mode];
    $('rules-dialog').showModal();
  });
  document.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', () => $(el.dataset.close).close()));
  $('rules-dialog').addEventListener('close', () => {
    poker.pause(false);
    schedule();
  });
  media.addEventListener('change', drawHand);
  document.addEventListener('keydown', (event) => {
    if (hasModal() || !eligible() || event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
    if (event.key === 'Escape') {
      clearSelection();
      drawHand();
    } else if (event.key.toLowerCase() === 'h') act('hint');
    else if (event.key.toLowerCase() === 'p') act('pass');
    else if (event.key === 'Enter' && !event.target.matches('button, a, select')) act('play');
  });

  drawSound();
  start(R.WILD);
})();

(function () {
  'use strict';

  const P = globalThis.Holdem;
  const S = globalThis.DdzAudio;
  const $ = (id) => document.getElementById(id);
  const names = ['你', '阿栗', '老茶'];
  const percentages = [25, 50, 75, 100];
  const text = `
    <p><strong>三人无限注：</strong>每人起始 500 虚拟筹码。庄位每手顺时针轮换，小盲 5、大盲 10。两人对战时，庄位同时是小盲。</p>
    <p><strong>下注流程：</strong>每人先拿两张底牌；翻牌、转牌、河牌依次亮出 3、1、1 张公共牌。无须跟注时可以过牌；有下注时可以跟注、加注或弃牌。加注金额填写本轮加到的总数；不足最低加注只能全下。</p>
    <p><strong>快捷下注：</strong>百分比按跟注后的底池计算，金额不会低于最低加注或超过手头筹码。点百分比只填金额，确认后才下注。</p>
    <p><strong>胜负：</strong>只剩一人未弃牌时直接收池。摊牌时从两张底牌和五张公共牌中任选最佳五张。皇家同花顺 ＞ 同花顺 ＞ 四条 ＞ 葫芦 ＞ 同花 ＞ 顺子 ＞ 三条 ＞ 两对 ＞ 一对 ＞ 高牌。A 可作 A-2-3-4-5 的最小牌。</p>
    <p><strong>全下与平局：</strong>按各人的下注额分主池和边池，只能赢自己参与的底池；无人跟上的筹码退回。同牌力平分，零头按庄位左手起的顺序分配。</p>
    <p><strong>筹码：</strong>筹码继承到下一手。输光玩家离座；点右上角「重置筹码」可以重新开桌。</p>`;

  let state;
  let handNo = 0;
  let timeout;
  let visible = false;
  let paused = false;

  function face(card) {
    const rank = ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' })[card.rank] || card.rank;
    const red = card.suit === '♥' || card.suit === '♦';
    return `<span class="poker-card${red ? ' red' : ''}" role="img" aria-label="${card.suit}${rank}">
      <b aria-hidden="true">${rank}</b><span aria-hidden="true">${card.suit}</span></span>`;
  }

  function drawSeats() {
    state.players.forEach((player, id) => {
      const el = $(`poker-seat-${id}`);
      const hand = state.outcome?.values[id];
      const canShow = id === 0 || Boolean(hand);
      const cards = canShow ? player.hole.map(face).join('')
        : '<span class="poker-card back" aria-hidden="true"></span>'.repeat(player.hole.length);
      const roles = [
        state.button === id ? '庄' : '', state.small === id ? '小盲' : '', state.big === id ? '大盲' : ''
      ].filter(Boolean);
      const status = !player.hole.length ? '离座' : player.folded ? '已弃牌'
        : hand ? P.HANDS[hand[0]] : (!player.stack && !state.outcome ? '已全下' : player.action);
      el.classList.toggle('active', state.turn === id);
      el.classList.toggle('folded', player.folded);
      el.innerHTML = `<div class="poker-player"><strong>${names[id]}</strong>${id ? '<span>AI</span>' : ''}
        ${roles.map((role) => `<span class="poker-role">${role}</span>`).join('')}</div>
        <div class="poker-stack">${player.stack} 筹码</div>
        <div class="poker-cards" aria-label="${names[id]}的底牌">${cards}</div>
        <div class="poker-seat-note">${status || '等待行动'}</div>`;
    });
  }

  function raiseForm(choices) {
    if (!choices.canRaise || choices.max < choices.min) return '';
    const verb = state.bet ? '加注到' : '下注';
    const presets = percentages.map((percent) => {
      const amount = P.potRaiseTo(state, percent);
      return `<button type="button" class="outline" data-pot-percent="${percent}" aria-pressed="false">
        <strong>${percent}%</strong><small>${amount}</small></button>`;
    }).join('');
    return `<form class="poker-raise">
      <div class="poker-presets" role="group" aria-labelledby="poker-presets-label">
        <span id="poker-presets-label">底池比例 <small>按跟注后的底池计算</small></span>
        <div class="poker-preset-buttons">${presets}</div>
      </div>
      <div class="poker-raise-entry">
        <label><span>${verb}</span><input name="amount" type="number" inputmode="numeric" min="${choices.min}" max="${choices.max}" step="1" value="${choices.min}" required></label>
        <button type="submit" class="primary" data-raise-submit>确认${verb} ${choices.min}</button>
      </div>
    </form>`;
  }

  function updateRaiseForm(form, selected) {
    const input = form.elements.amount;
    form.querySelectorAll('[data-pot-percent]').forEach((button) => {
      button.setAttribute('aria-pressed', button === selected);
    });
    const submit = form.querySelector('[data-raise-submit]');
    const verb = state.bet ? '加注到' : '下注';
    submit.textContent = input.validity.valid ? `确认${verb} ${input.valueAsNumber}` : `确认${state.bet ? '加注' : '下注'}`;
  }

  function draw() {
    const outcome = state.outcome;
    const choices = P.legal(state);
    const mine = state.turn === 0;
    $('poker-meta').innerHTML = `<span>第 ${handNo} 手</span><span>盲注 ${P.SMALL}/${P.BIG}</span>`;
    $('poker-pot').innerHTML = `${outcome ? '已结算底池' : '总底池'} <strong>${outcome
      ? outcome.pots.reduce((sum, item) => sum + item.amount, 0) : P.pot(state)}</strong>`;
    $('poker-board').innerHTML = state.board.map(face).join('') +
      '<span class="poker-card empty" aria-hidden="true">·</span>'.repeat(5 - state.board.length);
    drawSeats();

    $('poker-status').innerHTML = `<span class="turn-indicator${mine ? '' : ' waiting'}"></span><strong>${outcome
      ? (outcome.showdown ? '摊牌结算' : '其余玩家弃牌')
      : `${P.STREETS[state.street]} · 轮到${names[state.turn]}${mine && choices.call ? ` · 需跟 ${choices.call}` : ''}`}</strong>`;
    $('poker-feedback').textContent = '';
    const actions = $('poker-actions');
    const result = $('poker-result');
    result.hidden = !outcome;
    if (outcome) {
      const finish = outcome.pots.map(({ amount, winners }, i) => {
        const label = i === 0 ? '主池' : `边池 ${i}`;
        return `<div><span>${label} ${amount}</span><strong>${winners.map((id) => names[id]).join('、')}${winners.length > 1 ? '平分' : '赢得'}</strong></div>`;
      }).join('');
      const refunds = outcome.refunds.map((amount, id) => amount ? `${names[id]}退回 ${amount}` : '').filter(Boolean);
      const delta = outcome.deltas[0];
      result.innerHTML = `${finish}${refunds.length ? `<div><span>未跟注筹码</span><span>${refunds.join(' · ')}</span></div>` : ''}
        <div class="poker-net"><span>你的本手净额</span><strong>${delta > 0 ? '+' : ''}${delta}</strong></div>`;
      const canContinue = state.players.filter((player) => player.stack > 0).length >= 2 && state.players[0].stack > 0;
      actions.innerHTML = `<button type="button" class="primary" data-poker="${canContinue ? 'next' : 'reset'}">${canContinue
        ? '下一手 →' : '重置筹码，重新开桌'}</button>`;
      return;
    }

    if (!mine) {
      actions.innerHTML = '<span class="poker-wait">对手思考中…</span>';
      return;
    }
    actions.innerHTML = `
      <div class="poker-basic-actions">
        <button type="button" class="outline" data-poker="fold"${choices.call ? '' : ' disabled'}>弃牌</button>
        <button type="button" class="primary" data-poker="match">${choices.call ? `跟注 ${choices.call}` : '过牌'}</button>
        ${choices.canAllIn ? '<button type="button" class="outline poker-all-in" data-poker="allin">全下</button>' : ''}
      </div>
      ${raiseForm(choices)}`;
  }

  function schedule() {
    clearTimeout(timeout);
    if (visible && !paused && state?.turn > 0) {
      timeout = setTimeout(() => step(() => P.ai(state), 'play'), 650);
    }
  }

  function begin(hand) {
    if (!hand) return;
    state = hand;
    handNo++;
    draw();
    S.play('deal');
    schedule();
  }

  function restart() {
    handNo = 0;
    begin(P.start());
  }

  function step(apply, cue) {
    const priorStage = state.street;
    if (!apply()) {
      $('poker-feedback').textContent = '下注金额不符合本轮规则。';
      return;
    }
    S.play(cue);
    if (state.outcome) {
      S.play(state.outcome.deltas[0] > 0 ? 'win' : state.outcome.deltas[0] < 0 ? 'lose' : 'capture', 0.18);
    } else if (priorStage !== state.street) S.play('deal', 0.1);
    draw();
    schedule();
  }

  $('poker-actions').addEventListener('click', (event) => {
    if (!visible || paused) return;
    const preset = event.target.closest('[data-pot-percent]');
    if (preset && state.turn === 0) {
      const amount = P.potRaiseTo(state, Number(preset.dataset.potPercent));
      if (amount === null) return;
      preset.form.elements.amount.value = amount;
      updateRaiseForm(preset.form, preset);
      $('poker-feedback').textContent = '';
      S.play('select');
      return;
    }
    const action = event.target.closest('[data-poker]')?.dataset.poker;
    if (!action) return;
    if (action === 'next') return begin(P.nextHand(state));
    if (action === 'reset') return restart();
    if (state.turn !== 0) return;
    const choices = P.legal(state);
    if (action === 'allin') {
      step(() => choices.canRaise ? P.act(state, 'raise', choices.max) : P.act(state, 'match'), 'bid');
    } else step(() => P.act(state, action), action === 'fold' || !choices.call ? 'pass' : 'play');
  });
  $('poker-actions').addEventListener('input', (event) => {
    if (event.target.matches('.poker-raise input[name="amount"]')) updateRaiseForm(event.target.form);
  });
  $('poker-actions').addEventListener('submit', (event) => {
    if (!event.target.matches('.poker-raise')) return;
    event.preventDefault();
    if (!visible || paused || state.turn !== 0) return;
    const amount = event.target.elements.amount.valueAsNumber;
    step(() => P.act(state, 'raise', amount), 'bid');
  });

  function show(value) {
    visible = value;
    if (visible && !state) restart();
    else schedule();
  }

  globalThis.HoldemUI = { show, restart, text, pause(value) { paused = value; schedule(); } };
})();

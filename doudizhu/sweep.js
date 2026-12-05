(function () {
  'use strict';

  function bind(hand, canSelect, update) {
    let gesture = null;
    let suppressClick = false;

    function cardAt(element) {
      const card = element?.closest('.hand-card:not(:disabled)');
      return card && hand.contains(card) ? card : null;
    }

    function mark(card, current) {
      if (!card || current.visited.has(card)) return;
      current.visited.add(card);
      if ((card.getAttribute('aria-pressed') === 'true') !== current.select) {
        card.dataset.sweep = current.select ? 'add' : 'remove';
      }
    }

    function track(event, current) {
      const { clientX: x, clientY: y } = event;
      const dx = x - current.x;
      const dy = y - current.y;
      const distance = Math.hypot(dx, dy);
      if (!current.dragging) {
        if (distance < 7) return;
        current.dragging = true;
        mark(current.origin, current);
      }
      // Sample intermediate coordinates so a fast swipe cannot skip overlapped cards.
      const steps = Math.ceil(distance / 5);
      for (let i = 1; i <= steps; i++) {
        const element = document.elementFromPoint(current.x + dx * i / steps, current.y + dy * i / steps);
        mark(cardAt(element), current);
      }
      current.x = x;
      current.y = y;
    }

    function finish(commit) {
      if (!gesture) return;
      const current = gesture;
      gesture = null;
      if (!current.dragging) return;
      suppressClick = true;
      current.visited.forEach((card) => { delete card.dataset.sweep; });
      if (commit && canSelect()) update([...current.visited], current.select);
    }

    hand.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0 || gesture) return;
      suppressClick = false;
      const card = cardAt(event.target);
      if (!card || !canSelect()) return;
      card.setPointerCapture(event.pointerId);
      gesture = {
        id: event.pointerId, origin: card, x: event.clientX, y: event.clientY,
        select: card.getAttribute('aria-pressed') !== 'true', visited: new Set(), dragging: false
      };
    });

    hand.addEventListener('pointermove', (event) => {
      if (gesture?.id !== event.pointerId) return;
      for (const point of event.getCoalescedEvents?.() || []) track(point, gesture);
      track(event, gesture);
    });
    hand.addEventListener('pointerup', (event) => {
      if (gesture?.id !== event.pointerId) return;
      track(event, gesture);
      finish(true);
    });
    const pointerLost = (event) => {
      if (gesture?.id === event.pointerId) finish(false);
    };
    hand.addEventListener('pointercancel', pointerLost);
    hand.addEventListener('lostpointercapture', pointerLost);
    hand.addEventListener('dragstart', (event) => event.preventDefault());
    hand.addEventListener('click', (event) => {
      if (suppressClick && event.detail > 0) {
        suppressClick = false;
        return;
      }
      const card = cardAt(event.target);
      if (card && canSelect()) update([card], card.getAttribute('aria-pressed') !== 'true');
    });

    return () => {
      if (!gesture) return;
      const { origin, id } = gesture;
      finish(false);
      if (origin.hasPointerCapture(id)) origin.releasePointerCapture(id);
    };
  }

  globalThis.DdzSweep = { bind };
})();

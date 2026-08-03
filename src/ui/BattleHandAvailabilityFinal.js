import { BattleView } from './BattleView.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battleHandAvailabilityFinal');

function applyHandAvailability(view, root) {
  const hand = root?.querySelector?.('#hand');
  const engine = view?.engine;
  if (!hand || !engine) return;

  for (const button of hand.querySelectorAll('[data-hand-idx]')) {
    const handIndex = Number(button.dataset.handIdx);
    const entry = engine.deck?.[handIndex];
    const card = entry?.card;
    if (!card) continue;

    const cooldown = Math.max(0, Number(engine.cooldowns?.[handIndex]) || 0);
    const cost = engine.getDeployCost(card);
    const resourceLow = !engine.trainingMode
      && (engine.sunlight < cost.sun || engine.food < cost.food);
    const cooling = !engine.trainingMode && cooldown > 0;
    const blocked = engine.status !== 'playing' || cooling || resourceLow;

    button.classList.toggle('state-cooling', cooling);
    button.classList.toggle('state-resource-low', !cooling && resourceLow);
    button.classList.toggle('state-ready', !blocked);
    button.classList.toggle('unavailable', blocked);
    button.draggable = String(!blocked);
    button.dataset.handState = cooling ? 'cooldown' : resourceLow ? 'resource-low' : 'ready';

    let badge = button.querySelector('.slot-state-badge');
    if (cooling) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'slot-state-badge';
        button.appendChild(badge);
      }
      badge.textContent = String(Math.ceil(cooldown));
      badge.setAttribute('aria-label', `冷却剩余${Math.ceil(cooldown)}秒`);
      button.title = `${card.name}：冷却剩余 ${Math.ceil(cooldown)} 秒`;
    } else {
      badge?.remove();
      if (resourceLow) {
        const missing = [];
        if (engine.sunlight < cost.sun) missing.push(`阳光${cost.sun}`);
        if (engine.food < cost.food) missing.push(`食物${cost.food}`);
        button.title = `${card.name}：资源不足（需要${missing.join('、')}）`;
      }
    }
  }
}

export function installBattleHandAvailabilityFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousSyncCooldown = BattleView.prototype.syncCooldownOverlay;
  BattleView.prototype.syncCooldownOverlay = function syncCooldownWithDistinctStates(root) {
    const result = previousSyncCooldown.call(this, root);
    applyHandAvailability(this, root);
    return result;
  };

  const previousRenderHand = BattleView.prototype.renderHand;
  BattleView.prototype.renderHand = function renderHandWithDistinctStates(root) {
    const result = previousRenderHand.call(this, root);
    applyHandAvailability(this, root);
    return result;
  };

  window.__verifyBattleHandAvailabilityFinal = () => ({
    enabled: true,
    cooling: document.querySelectorAll('#hand .deck-slot.state-cooling').length,
    resourceLow: document.querySelectorAll('#hand .deck-slot.state-resource-low').length,
    ready: document.querySelectorAll('#hand .deck-slot.state-ready').length,
  });
}

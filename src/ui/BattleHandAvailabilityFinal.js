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
      const seconds = String(Math.ceil(cooldown));
      if (badge.textContent !== seconds) badge.textContent = seconds;
      badge.setAttribute('aria-label', `冷却剩余${seconds}秒`);
      button.title = `${card.name}：冷却剩余 ${seconds} 秒`;
    } else {
      badge?.remove();
      if (resourceLow) {
        const missing = [];
        if (engine.sunlight < cost.sun) missing.push(`阳光${cost.sun}`);
        if (engine.food < cost.food) missing.push(`食物${cost.food}`);
        button.title = `${card.name}：资源不足(需要${missing.join('、')})`;
      }
    }
  }
}

export function installBattleHandAvailabilityFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  /*
   * 手牌 DOM 只能在“结构状态”变化时重建。
   * 旧 getHandKey 把 sunlight / food 放进 key；资源自然回复会导致每 100ms 左右整排
   * hand.innerHTML 被重建，刚由 syncCooldownOverlay 创建的冷却液面随即被销毁再创建，
   * 视觉上就是卡槽冷却不断闪烁，也制造额外布局/图片节点开销。
   *
   * 资源是否够用已经由 applyHandAvailability 在 fast-ui tick 中原地更新 class，
   * 不需要为资源数字变化重建手牌。
   */
  const originalGetHandKey = BattleView.prototype.getHandKey;
  BattleView.prototype.getHandKey = function getStableHandKey() {
    if (!this.engine?.deck) return originalGetHandKey.call(this);
    const cooldownPhase = this.engine.deck
      .map((_, index) => `${index}:${(Number(this.engine.cooldowns?.[index]) || 0) > 0 ? 1 : 0}`)
      .join('|');
    return [
      this.engine.selectedHandIndex ?? -1,
      this.engine.placingActive ? 1 : 0,
      this.engine.status ?? 'playing',
      cooldownPhase,
    ].join('|');
  };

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

  window.__verifyBattleHandAvailabilityFinal = () => {
    const hand = document.querySelector('#hand');
    const first = hand?.querySelector('[data-hand-idx="0"]');
    return {
      enabled: true,
      stableResourceKey: true,
      cooling: document.querySelectorAll('#hand .deck-slot.state-cooling').length,
      resourceLow: document.querySelectorAll('#hand .deck-slot.state-resource-low').length,
      ready: document.querySelectorAll('#hand .deck-slot.state-ready').length,
      firstNode: first ?? null,
    };
  };
}

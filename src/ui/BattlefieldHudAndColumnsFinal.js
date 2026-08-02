import { BattleView } from './BattleView.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battlefieldHudAndColumnsFinal');

function refreshBattleActionState(view, root) {
  const button = root?.querySelector?.('#battle-place');
  if (!(button instanceof HTMLButtonElement)) return;
  const placing = Boolean(view.engine?.placingActive);
  button.textContent = placing ? '取消放置' : '放置';
  button.classList.toggle('active', placing);
  button.setAttribute('aria-pressed', placing ? 'true' : 'false');
}

function refreshPlacementUi(view, root) {
  view.lastHandKey = '';
  view.lastInfoKey = '';
  view.lastSkillKey = '';
  view.renderHand?.(root);
  view.renderCardInfo?.(root);
  view.renderSkillPanel?.(root);
  view.syncPlaceGridOverlay?.(root);
  refreshBattleActionState(view, root);
}

function findPlacementHandIndex(view) {
  const candidates = [
    view.engine?.selectedHandIndex,
    view.__lastPlacementHandIndex,
  ];

  for (const value of candidates) {
    if (Number.isInteger(value) && value >= 0 && view.canDragCard?.(value)) {
      return value;
    }
  }

  const deckLength = view.engine?.deck?.length ?? 0;
  for (let index = 0; index < deckLength; index += 1) {
    if (view.canDragCard?.(index)) return index;
  }
  return -1;
}

function togglePlacement(view, root) {
  if (!view.engine || view.engine.status !== 'playing') return;

  if (view.engine.placingActive) {
    view.engine.cancelPlacing?.();
    view.renderer?.setHover?.(-1, -1);
    refreshPlacementUi(view, root);
    return;
  }

  const handIndex = findPlacementHandIndex(view);
  if (handIndex < 0) {
    view.engine.lastDeployError = '请先选择一张当前可放置的卡牌';
    view.lastInfoKey = '';
    view.renderCardInfo?.(root);
    refreshBattleActionState(view, root);
    return;
  }

  view.__lastPlacementHandIndex = handIndex;
  view.engine.skills?.cancelTargeting?.();
  view.engine.skillTargetError = '';
  view.engine.lastDeployError = '';
  view.engine.selectCard?.(handIndex);
  refreshPlacementUi(view, root);
}

function rememberLastSelectedCard(view, root) {
  const hand = root?.querySelector?.('#hand');
  if (!(hand instanceof HTMLElement) || hand.dataset.finalPlacementMemory === '1') return;

  hand.dataset.finalPlacementMemory = '1';
  hand.addEventListener('pointerdown', (event) => {
    const target = event.target instanceof Element
      ? event.target.closest('[data-hand-idx]')
      : null;
    if (!target || !hand.contains(target)) return;
    const index = Number(target.dataset.handIdx);
    if (Number.isInteger(index) && index >= 0) {
      view.__lastPlacementHandIndex = index;
    }
  }, true);
}

function installBattleActionDock(view, root) {
  const game = root?.querySelector?.('.game-container');
  const dock = root?.querySelector?.('.battle-immersive-dock');
  const actions = root?.querySelector?.('.battle-fab');
  if (!(game instanceof HTMLElement) || !(actions instanceof HTMLElement)) return;

  actions.classList.add('battle-action-dock-final');
  if (actions.parentElement !== game) game.append(actions);
  dock?.classList.add('battle-dock-hidden-final');

  const settingsButton = actions.querySelector('#battle-settings');
  if (settingsButton instanceof HTMLButtonElement) {
    const placeButton = settingsButton.cloneNode(true);
    placeButton.id = 'battle-place';
    placeButton.type = 'button';
    placeButton.title = '进入或取消卡牌放置状态';
    placeButton.textContent = '放置';
    settingsButton.replaceWith(placeButton);
    placeButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      togglePlacement(view, root);
    });
  }

  root.querySelector?.('#settings-panel')?.remove();
  rememberLastSelectedCard(view, root);
  refreshBattleActionState(view, root);
}

export function installBattlefieldHudAndColumnsFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const originalRenderBattle = BattleView.prototype.renderBattle;
  BattleView.prototype.renderBattle = async function renderBattleWithFinalHud(root) {
    const result = await originalRenderBattle.call(this, root);
    installBattleActionDock(this, root);
    requestAnimationFrame(() => installBattleActionDock(this, root));
    return result;
  };

  const originalRenderHand = BattleView.prototype.renderHand;
  BattleView.prototype.renderHand = function renderHandWithPlacementState(root) {
    const result = originalRenderHand.call(this, root);
    rememberLastSelectedCard(this, root);
    refreshBattleActionState(this, root);
    return result;
  };

  const originalSyncGrid = BattleView.prototype.syncPlaceGridOverlay;
  BattleView.prototype.syncPlaceGridOverlay = function syncGridWithPlacementState(root) {
    const result = originalSyncGrid.call(this, root);
    refreshBattleActionState(this, root);
    return result;
  };

  window.__verifyBattlefieldHudAndColumnsFinal = () => {
    const left = document.querySelector('.bg-layer-left-column');
    const right = document.querySelector('.bg-layer-right-column');
    const actions = document.querySelector('.battle-action-dock-final');
    const nav = document.querySelector('.bottom-nav');
    const placeButton = document.querySelector('#battle-place');
    const rect = (node) => node?.getBoundingClientRect?.() ?? null;

    return {
      enabled: Boolean(actions && placeButton),
      leftColumn: rect(left),
      rightColumn: rect(right),
      actions: rect(actions),
      globalNavHiddenInBattle: nav ? getComputedStyle(nav).display === 'none' : true,
      buttons: actions ? [...actions.querySelectorAll('button')].map((button) => button.textContent.trim()) : [],
      placementActive: placeButton?.classList.contains('active') ?? false,
    };
  };
}

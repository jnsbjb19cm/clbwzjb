import { BattleView } from './BattleView.js';
import {
  FIELD_H,
  FIELD_LEFT,
  FIELD_TOP,
  FIELD_W,
  GAME_H,
  GAME_W,
  GRID_BODY_H,
  GRID_BODY_W,
  GRID_GAP,
  GRID_ORIGIN_X,
  GRID_ORIGIN_Y,
} from '../battle/BattleConfig.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battlefieldFullscreenRepair');
const POINTER_DRAG_THRESHOLD = 7;

const NATIVE_DRAG_MASK = document.createElement('canvas');
NATIVE_DRAG_MASK.width = 1;
NATIVE_DRAG_MASK.height = 1;
NATIVE_DRAG_MASK.setAttribute('aria-hidden', 'true');
NATIVE_DRAG_MASK.style.cssText = [
  'position:fixed',
  'left:1px',
  'top:1px',
  'display:block',
  'width:1px',
  'height:1px',
  'opacity:.001',
  'pointer-events:none',
  'z-index:2147483647',
].join(';');
NATIVE_DRAG_MASK.getContext('2d')?.clearRect(0, 0, 1, 1);

function ensureNativeDragMask() {
  if (!NATIVE_DRAG_MASK.isConnected && document.body) {
    document.body.appendChild(NATIVE_DRAG_MASK);
  }
}

function installGeometry(root) {
  const game = root?.querySelector?.('.game-container');
  const wrap = root?.querySelector?.('.battlefield-wrap');
  const overlay = root?.querySelector?.('#place-grid-overlay');
  if (!game || !wrap) return;

  game.classList.add('battlefield-fullscreen-repair', 'battlefield-reference-exact');
  game.style.setProperty('--battle-grid-x', `${GRID_ORIGIN_X}px`);
  game.style.setProperty('--battle-grid-y', `${GRID_ORIGIN_Y}px`);
  game.style.setProperty('--battle-grid-w', `${GRID_BODY_W}px`);
  game.style.setProperty('--battle-grid-h', `${GRID_BODY_H}px`);
  game.style.setProperty('--battle-grid-gap', `${GRID_GAP}px`);

  wrap.dataset.logicalWidth = String(FIELD_W);
  wrap.dataset.logicalHeight = String(FIELD_H);
  overlay?.setAttribute('data-fullscreen-grid-repaired', '1');
}

function updateFullscreenScale(root) {
  const viewport = root?.querySelector?.('.battle-game-wrap');
  const game = root?.querySelector?.('.game-container');
  if (!viewport || !game) return;

  const width = viewport.clientWidth || window.innerWidth || GAME_W;
  const height = viewport.clientHeight || window.innerHeight || GAME_H;
  const scaleX = width / GAME_W;
  const scaleY = height / GAME_H;

  game.style.setProperty('--battle-scale', '1');
  game.style.setProperty('--battle-scale-x', String(scaleX));
  game.style.setProperty('--battle-scale-y', String(scaleY));
  game.dataset.viewportScaleX = scaleX.toFixed(6);
  game.dataset.viewportScaleY = scaleY.toFixed(6);
}

function moveGhostToPointer(event, root = document) {
  if (!document.body.classList.contains('battle-immersive')) return;

  const game = root.querySelector?.('.game-container.battlefield-fullscreen-repair')
    ?? document.querySelector('.game-container.battlefield-fullscreen-repair');
  const ghost = root.querySelector?.('#drag-ghost:not(.hidden)')
    ?? document.querySelector('#drag-ghost:not(.hidden)');
  if (!(game instanceof HTMLElement) || !(ghost instanceof HTMLElement)) return;

  const rect = game.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const logicalX = ((event.clientX - rect.left) / rect.width) * GAME_W;
  const logicalY = ((event.clientY - rect.top) / rect.height) * GAME_H;

  ghost.style.setProperty('left', `${logicalX}px`, 'important');
  ghost.style.setProperty('top', `${logicalY}px`, 'important');
}

function disableNativeHandDrag(root) {
  const hand = root?.querySelector?.('#hand');
  if (!hand) return;
  hand.classList.add('pointer-drag-hand');
  for (const item of hand.querySelectorAll('[data-hand-idx], img')) {
    item.setAttribute('draggable', 'false');
    item.draggable = false;
    item.style.setProperty('-webkit-user-drag', 'none');
  }
}

function getPointerCell(view, event) {
  try {
    return view.pointerToCell?.(event) ?? { lane: -1, col: -1 };
  } catch {
    return { lane: -1, col: -1 };
  }
}

function startPointerDrag(view, root, state, event) {
  const entry = view.engine?.deck?.[state.handIndex];
  const card = entry?.card;
  if (!card) return false;

  state.dragging = true;
  view.dropSucceeded = false;
  view.dragHandIndex = state.handIndex;
  view.engine.skills?.cancelTargeting();
  view.engine.skillTargetError = '';
  view.engine.selectCard(state.handIndex);
  view.engine.lastDeployError = '';

  const ghost = root.querySelector('#drag-ghost');
  const label = root.querySelector('#drag-ghost-label');
  if (label) label.textContent = card.name;
  view.startDragGhostAnim?.(card.spriteRes);
  ghost?.classList.remove('hidden');

  view.lastHandKey = '';
  view.lastInfoKey = '';
  view.lastSkillKey = '';
  view.renderHand?.(root);
  view.renderCardInfo?.(root);
  view.renderSkillPanel?.(root);
  view.syncPlaceGridOverlay?.(root);
  disableNativeHandDrag(root);
  moveGhostToPointer(event, root);
  document.body.classList.add('battle-pointer-dragging');
  return true;
}

function updatePointerDrag(view, root, event) {
  moveGhostToPointer(event, root);
  const { lane, col } = getPointerCell(view, event);
  view.renderer?.setHover(lane, col);
  view.syncPlaceGridOverlay?.(root);
}

async function finishPointerDrag(view, root, state, event, cancelled = false) {
  if (!state.dragging) return;

  if (!cancelled) {
    const { lane, col } = getPointerCell(view, event);
    if (lane >= 0 && col >= 0) {
      view.dropSucceeded = await view.tryDeployAt?.(
        root,
        lane,
        col,
        state.handIndex,
      );
    }
  }

  view.blockCanvasClick?.();
  view.dragHandIndex = null;
  view.stopDragGhostAnim?.();
  root.querySelector('#drag-ghost')?.classList.add('hidden');
  view.renderer?.setHover(-1, -1);
  view.syncPlaceGridOverlay?.(root);
  document.body.classList.remove('battle-pointer-dragging');
}

function installPointerDragging(view, root) {
  const hand = root?.querySelector?.('#hand');
  if (!hand) return;

  view.__fullscreenPointerCleanup?.();
  disableNativeHandDrag(root);

  let state = null;
  let suppressClickUntil = 0;

  const onPointerDown = (event) => {
    if (event.button !== 0) return;
    const button = event.target instanceof Element
      ? event.target.closest('[data-hand-idx]')
      : null;
    if (!button || !hand.contains(button)) return;

    const handIndex = Number(button.dataset.handIdx);
    if (!Number.isInteger(handIndex) || !view.canDragCard?.(handIndex)) return;

    state = {
      pointerId: event.pointerId,
      handIndex,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
    };
    button.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event) => {
    if (!state || event.pointerId !== state.pointerId) return;
    const distance = Math.hypot(
      event.clientX - state.startX,
      event.clientY - state.startY,
    );

    if (!state.dragging && distance >= POINTER_DRAG_THRESHOLD) {
      if (!startPointerDrag(view, root, state, event)) {
        state = null;
        return;
      }
    }

    if (!state.dragging) return;
    event.preventDefault();
    updatePointerDrag(view, root, event);
  };

  const onPointerUp = async (event) => {
    if (!state || event.pointerId !== state.pointerId) return;
    const finished = state;
    state = null;

    if (!finished.dragging) return;
    event.preventDefault();
    suppressClickUntil = performance.now() + 450;
    await finishPointerDrag(view, root, finished, event, false);
  };

  const onPointerCancel = async (event) => {
    if (!state || event.pointerId !== state.pointerId) return;
    const finished = state;
    state = null;
    if (!finished.dragging) return;
    suppressClickUntil = performance.now() + 450;
    await finishPointerDrag(view, root, finished, event, true);
  };

  const onClickCapture = (event) => {
    if (performance.now() >= suppressClickUntil) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  hand.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerUp, { passive: false });
  window.addEventListener('pointercancel', onPointerCancel, { passive: false });
  hand.addEventListener('click', onClickCapture, true);

  view.__fullscreenPointerCleanup = () => {
    hand.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    hand.removeEventListener('click', onClickCapture, true);
  };
}

export function installBattlefieldFullscreenRepair() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;
  ensureNativeDragMask();

  BattleView.prototype.fitBattleScale = function fitBattleExactlyToViewport(root) {
    installGeometry(root);
    updateFullscreenScale(root);
  };

  const originalRenderBattle = BattleView.prototype.renderBattle;
  BattleView.prototype.renderBattle = async function renderBattleWithFullscreenRepair(root) {
    const result = await originalRenderBattle.call(this, root);
    installGeometry(root);
    updateFullscreenScale(root);
    disableNativeHandDrag(root);
    requestAnimationFrame(() => {
      updateFullscreenScale(root);
      disableNativeHandDrag(root);
    });
    return result;
  };

  const originalRenderHand = BattleView.prototype.renderHand;
  BattleView.prototype.renderHand = function renderHandWithoutNativeDrag(root) {
    const result = originalRenderHand.call(this, root);
    disableNativeHandDrag(root);
    return result;
  };

  const originalSyncCooldownOverlay = BattleView.prototype.syncCooldownOverlay;
  BattleView.prototype.syncCooldownOverlay = function syncCooldownWithoutNativeDrag(root) {
    const result = originalSyncCooldownOverlay.call(this, root);
    disableNativeHandDrag(root);
    return result;
  };

  const originalBindEvents = BattleView.prototype.bindEvents;
  BattleView.prototype.bindEvents = function bindEventsWithPointerDrag(root) {
    originalBindEvents.call(this, root);
    installPointerDragging(this, root);
  };

  /* 旧浏览器兜底；正常情况下 pointer drag 已使 native dragstart 不再发生。 */
  window.addEventListener('dragstart', (event) => {
    if (!event.dataTransfer) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target?.closest('#hand [data-hand-idx]')) return;
    ensureNativeDragMask();
    try {
      event.dataTransfer.setDragImage(NATIVE_DRAG_MASK, 0, 0);
      event.dataTransfer.effectAllowed = 'move';
    } catch {
      // ignore
    }
  });

  window.addEventListener('resize', () => {
    const page = document.querySelector('.battle-immersive-page');
    const root = page?.parentElement;
    if (root) updateFullscreenScale(root);
  });

  window.__verifyBattlefieldFullscreenRepair = () => {
    const viewport = document.querySelector('.battle-game-wrap');
    const game = document.querySelector('.game-container.battlefield-fullscreen-repair');
    const field = document.querySelector('.battlefield-wrap');
    const overlay = document.querySelector('#place-grid-overlay');
    const canvas = document.querySelector('#battle-canvas');
    const hand = document.querySelector('#hand');
    const ghost = document.querySelector('#drag-ghost');
    const draggableCards = [...document.querySelectorAll('#hand [data-hand-idx]')]
      .filter((item) => item.draggable || item.getAttribute('draggable') === 'true');

    const rect = (element) => element?.getBoundingClientRect?.() ?? null;
    return {
      viewport: rect(viewport),
      game: rect(game),
      field: rect(field),
      overlay: rect(overlay),
      canvas: rect(canvas),
      hand: rect(hand),
      ghost: rect(ghost),
      logical: {
        game: `${GAME_W}x${GAME_H}`,
        field: `${FIELD_W}x${FIELD_H}`,
        fieldOffset: `${FIELD_LEFT},${FIELD_TOP}`,
        grid: `${GRID_BODY_W.toFixed(2)}x${GRID_BODY_H.toFixed(2)}`,
        gridOffset: `${GRID_ORIGIN_X},${GRID_ORIGIN_Y}`,
      },
      zones: {
        ally: '0-4',
        obstacle: '5-6',
        enemy: '7-11',
      },
      nativeDragDisabled: draggableCards.length === 0,
      nativeDragMaskMounted: NATIVE_DRAG_MASK.isConnected,
      repaired: Boolean(game),
    };
  };
}

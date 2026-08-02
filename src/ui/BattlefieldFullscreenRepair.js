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

/*
 * Chrome/Edge 只有在拖拽图节点已经挂到页面且仍位于可渲染树中时，
 * 才会稳定接受 setDragImage。Canvas 内部仍是 1×1 透明像素。
 */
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
  'opacity:0',
  'pointer-events:none',
  'z-index:2147483647',
].join(';');
NATIVE_DRAG_MASK.getContext('2d')?.clearRect(0, 0, 1, 1);

function ensureNativeDragMask() {
  if (!NATIVE_DRAG_MASK.isConnected && document.body) {
    document.body.appendChild(NATIVE_DRAG_MASK);
  }
}

function isHandCardDrag(event) {
  const target = event.target instanceof Element ? event.target : null;
  return Boolean(target?.closest('#hand [data-hand-idx]'));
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

function moveGhostToPointer(event) {
  if (!document.body.classList.contains('battle-immersive')) return;

  const game = document.querySelector(
    '.game-container.battlefield-fullscreen-repair',
  );
  const ghost = document.querySelector('#drag-ghost:not(.hidden)');
  if (!(game instanceof HTMLElement) || !(ghost instanceof HTMLElement)) return;

  const rect = game.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  /*
   * ghost 是 game-container 的 absolute 子元素，而 game-container 正在缩放。
   * 先把 client 坐标反算成 1248×832 逻辑坐标；禁止再吸附格子中心。
   */
  const logicalX = ((event.clientX - rect.left) / rect.width) * GAME_W;
  const logicalY = ((event.clientY - rect.top) / rect.height) * GAME_H;

  ghost.style.setProperty('left', `${logicalX}px`, 'important');
  ghost.style.setProperty('top', `${logicalY}px`, 'important');
}

function suppressNativeDragImage(event) {
  if (!isHandCardDrag(event) || !event.dataTransfer) return;
  ensureNativeDragMask();
  try {
    event.dataTransfer.setDragImage(NATIVE_DRAG_MASK, 0, 0);
    event.dataTransfer.effectAllowed = 'move';
  } catch {
    // 不支持 setDragImage 时仍保留自定义 drag-ghost。
  }
}

export function installBattlefieldFullscreenRepair() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;
  ensureNativeDragMask();

  /* 全屏铺满，但所有层仍共享同一套 1248×832 逻辑坐标。 */
  BattleView.prototype.fitBattleScale = function fitBattleExactlyToViewport(root) {
    installGeometry(root);
    updateFullscreenScale(root);
  };

  const originalRenderBattle = BattleView.prototype.renderBattle;
  BattleView.prototype.renderBattle = async function renderBattleWithFullscreenRepair(root) {
    const result = await originalRenderBattle.call(this, root);
    installGeometry(root);
    updateFullscreenScale(root);
    requestAnimationFrame(() => updateFullscreenScale(root));
    return result;
  };

  /*
   * 原 BattleView 的 hand dragstart 会把 effectAllowed 改回 copy，
   * 所以必须在原 bindEvents 完成后再给 hand 添加最后一个目标层监听器。
   */
  const originalBindEvents = BattleView.prototype.bindEvents;
  BattleView.prototype.bindEvents = function bindEventsWithFinalDragRepair(root) {
    originalBindEvents.call(this, root);
    const hand = root?.querySelector?.('#hand');
    if (!hand || hand.dataset.fullscreenDragRepair === '1') return;
    hand.dataset.fullscreenDragRepair = '1';

    hand.addEventListener('dragstart', (event) => {
      suppressNativeDragImage(event);
      moveGhostToPointer(event);
    });
  };

  /*
   * window 是冒泡路径的最后一站：它会在 BattleView 注册到 document 的
   * “吸附格子中心”旧监听器之后执行，从而把 ghost 最终放回真实鼠标位置。
   */
  window.addEventListener('dragstart', (event) => {
    suppressNativeDragImage(event);
    moveGhostToPointer(event);
  });

  window.addEventListener('dragover', (event) => {
    if (!document.body.classList.contains('battle-immersive')) return;
    event.preventDefault();
    try {
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    } catch {
      // 拖拽结束瞬间 dataTransfer 可能不可写。
    }
    moveGhostToPointer(event);
  });

  window.addEventListener('drag', (event) => {
    if (event.clientX === 0 && event.clientY === 0) return;
    moveGhostToPointer(event);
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
      nativeDragMaskMounted: NATIVE_DRAG_MASK.isConnected,
      repaired: Boolean(game),
    };
  };
}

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

const NATIVE_DRAG_MASK = document.createElement('canvas');
NATIVE_DRAG_MASK.width = 1;
NATIVE_DRAG_MASK.height = 1;
NATIVE_DRAG_MASK.setAttribute('aria-hidden', 'true');
NATIVE_DRAG_MASK.style.cssText = [
  'position:fixed',
  'left:0',
  'top:0',
  'width:1px',
  'height:1px',
  'opacity:0.001',
  'pointer-events:none',
  'z-index:-1',
].join(';');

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

  game.classList.add('battlefield-fullscreen-repair');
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
  const game = document.querySelector('.game-container.battlefield-fullscreen-repair');
  const ghost = game?.querySelector?.('#drag-ghost:not(.hidden)');
  if (!(game instanceof HTMLElement) || !(ghost instanceof HTMLElement)) return;

  const rect = game.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const logicalX = ((event.clientX - rect.left) / rect.width) * GAME_W;
  const logicalY = ((event.clientY - rect.top) / rect.height) * GAME_H;

  ghost.style.left = `${logicalX}px`;
  ghost.style.top = `${logicalY}px`;
}

export function installBattlefieldFullscreenRepair() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;
  ensureNativeDragMask();

  /*
   * 使用X/Y独立缩放铺满整个浏览器视口。
   * 所有战场元素仍共享1248×832逻辑坐标，因此不会再出现卡牌/格子各自缩放。
   */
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
   * setDragImage必须使用已挂载且位于视口内的透明节点。
   * 放在document冒泡阶段，覆盖手牌自身以及旧补丁设置的原生拖拽图。
   */
  document.addEventListener('dragstart', (event) => {
    if (!isHandCardDrag(event) || !event.dataTransfer) return;
    ensureNativeDragMask();
    try {
      event.dataTransfer.setDragImage(NATIVE_DRAG_MASK, 0, 0);
      event.dataTransfer.effectAllowed = 'move';
    } catch {
      // 不支持setDragImage时仍保留自定义drag-ghost。
    }
  });

  /*
   * drag-ghost在带transform的game-container内部，不能直接写clientX/clientY。
   * 必须先换算回1248×832逻辑坐标，才能与鼠标严格重合。
   */
  document.addEventListener('dragover', (event) => {
    if (!document.body.classList.contains('battle-immersive')) return;
    event.preventDefault();
    try {
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    } catch {
      // 拖拽结束瞬间dataTransfer可能不可写。
    }
    moveGhostToPointer(event);
  });

  window.addEventListener('resize', () => {
    const root = document.querySelector('.battle-immersive-page')?.parentElement;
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
      nativeDragMaskMounted: NATIVE_DRAG_MASK.isConnected,
      repaired: Boolean(game),
    };
  };
}

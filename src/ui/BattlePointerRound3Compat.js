import { ensureBattleWorldCoordinates } from '../battle/BattleWorldCoordinates.js';
import { BattleView } from './BattleView.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battlePointerRound3Compat');

function repositionActiveDragGhost() {
  const view = globalThis.__activeBattleWorldView;
  if (!view || view.dragHandIndex == null) return;
  const root = view.viewRoot;
  const ghost = root?.querySelector?.('#drag-ghost');
  if (!(ghost instanceof HTMLElement) || ghost.classList.contains('hidden')) return;

  const lane = Number(view.renderer?.hoverLane);
  const col = Number(view.renderer?.hoverCol);
  if (!Number.isInteger(lane) || !Number.isInteger(col) || lane < 0 || col < 0) return;

  const world = ensureBattleWorldCoordinates(view, root);
  const center = world?.cellToClientCenter(lane, col);
  if (!center) return;
  ghost.style.left = `${center.x}px`;
  ghost.style.top = `${center.y}px`;
}

export function installBattlePointerRound3Compat() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  /**
   * 所有模式统一走 BattleWorldCoordinates；不再分别使用 canvas rect、fieldScale、
   * FIELD_TOP 或 PVP 百分比重复换算。
   */
  BattleView.prototype.pointerToCell = function pointerToUnifiedBattleCell(event) {
    const world = ensureBattleWorldCoordinates(this, this.viewRoot);
    return world?.clientToCell(event.clientX, event.clientY) ?? { lane: -1, col: -1 };
  };

  // BattleView 的旧 dragover 监听仍会先写一次位置；微任务在本次事件全部监听结束后
  // 以真实 DOM 格中心做最后校正，保证拖拽卡牌与鼠标选中的格子完全一致。
  document.addEventListener('dragover', () => {
    queueMicrotask(repositionActiveDragGhost);
  });

  window.__verifyBattleWorldCoordinates = () => {
    const view = globalThis.__activeBattleWorldView;
    const world = view ? ensureBattleWorldCoordinates(view, view.viewRoot) : null;
    const field = world?.getFieldRect();
    const hoverLane = Number(view?.renderer?.hoverLane);
    const hoverCol = Number(view?.renderer?.hoverCol);
    return {
      enabled: Boolean(world),
      field: field ? {
        left: field.left,
        top: field.top,
        width: field.width,
        height: field.height,
      } : null,
      hover: {
        lane: Number.isInteger(hoverLane) ? hoverLane : -1,
        col: Number.isInteger(hoverCol) ? hoverCol : -1,
      },
      hoverCenter: world?.cellToClientCenter(hoverLane, hoverCol) ?? null,
    };
  };
}

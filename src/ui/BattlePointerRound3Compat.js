import { pointerToCol, pointerToLane } from '../battle/BattleConfig.js';
import { BattleView } from './BattleView.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battlePointerRound3Compat');

export function installBattlePointerRound3Compat() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousPointerToCell = BattleView.prototype.pointerToCell;
  BattleView.prototype.pointerToCell = function pointerToCellRound3Compat(event, canvasArg) {
    if (this.pvp) return previousPointerToCell.call(this, event, canvasArg);
    const canvas = canvasArg ?? this.viewRoot?.querySelector?.('#battle-canvas');
    if (!canvas) return { lane: -1, col: -1 };
    const rect = canvas.getBoundingClientRect();
    const scale = this.renderer?.fieldScale || 1;
    const x = (event.clientX - rect.left) * (canvas.width / Math.max(1, rect.width * scale));
    const y = (event.clientY - rect.top) * (canvas.height / Math.max(1, rect.height * scale));
    return {
      col: pointerToCol(x),
      lane: pointerToLane(y),
    };
  };
}

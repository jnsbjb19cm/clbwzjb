import { BattleEngine } from '../../src/battle/BattleEngine.js';

const PATCH_FLAG = Symbol.for('clbwzzz.pvpSpecialSymmetryFinal');

/**
 * 单机引擎里软泥忍者怪（28）的死亡分身曾只对 player 阵营执行。
 * PVP 服务端以 player=蓝、enemy=红运行，因此必须补齐红方同样的死亡召唤。
 */
export function installPvpSpecialSymmetryFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousOnUnitDeath = BattleEngine.prototype.onUnitDeath;
  BattleEngine.prototype.onUnitDeath = function onUnitDeathWithPvpSymmetry(unit) {
    const shouldSplitForRed = Boolean(
      this.pvp
      && unit?.cardId === 28
      && unit.team === 'enemy'
      && !unit.__pvpRedSplitApplied,
    );
    const result = previousOnUnitDeath.call(this, unit);
    if (shouldSplitForRed && !unit.alive) {
      unit.__pvpRedSplitApplied = true;
      for (let index = 0; index < 2; index += 1) {
        this.spawnSummon(29, unit.lane, unit.col, unit.team);
      }
    }
    return result;
  };
}

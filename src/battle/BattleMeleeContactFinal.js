import { BattleEngine } from './BattleEngine.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battleMeleeContactFinal');
const CONTACT_COL_DISTANCE = 0.62;

function isRangeOneMovingMelee(unit) {
  return Boolean(
    unit?.alive
      && unit.isMovable?.()
      && !unit.isRanged?.()
      && Number(unit.range) <= 1
      && !unit.attackingBase,
  );
}

function hasRealContact(engine, unit) {
  return engine.contactEnemies?.(unit)?.some(
    (target) => Math.abs(Number(target.col) - Number(unit.col)) < CONTACT_COL_DISTANCE,
  ) ?? false;
}

/**
 * 12x5 是寻路/放置逻辑网格，不是近战命中盒。
 * 射程 1 的可移动近战只有真正靠到 fractional-col 接触距离后才能开打；
 * 同时不能因为“下一格里有敌人”就提前停在当前格中心。
 */
export function installBattleMeleeContactFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousTryAttack = BattleEngine.prototype.tryAttack;
  BattleEngine.prototype.tryAttack = function tryAttackAfterRealMeleeContact(unit) {
    if (isRangeOneMovingMelee(unit) && !hasRealContact(this, unit)) return false;
    return previousTryAttack.call(this, unit);
  };

  const previousUpdateUnitMovement = BattleEngine.prototype.updateUnitMovement;
  BattleEngine.prototype.updateUnitMovement = function updateUnitMovementUntilRealContact(dt) {
    const previousHasBlockingEnemyInCell = this.hasBlockingEnemyInCell;
    const engine = this;

    this.hasBlockingEnemyInCell = function hasBlockingEnemyInCellAfterContact(unit, col) {
      if (isRangeOneMovingMelee(unit) && !hasRealContact(engine, unit)) {
        const gridCol = engine.getUnitGridCol(unit);
        const aheadCol = gridCol + engine.getMoveDir(unit);
        if (Number(col) === Number(aheadCol)) return false;
      }
      return previousHasBlockingEnemyInCell.call(engine, unit, col);
    };

    try {
      return previousUpdateUnitMovement.call(this, dt);
    } finally {
      this.hasBlockingEnemyInCell = previousHasBlockingEnemyInCell;
    }
  };
}

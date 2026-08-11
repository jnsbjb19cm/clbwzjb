// PvpBattle 先建立无头浏览器环境并载入 BattleEngine，随后再载入共用战斗补丁。
import './PvpBattle.js';

const { BattleEngine } = await import('../../src/battle/BattleEngine.js');
const { installBattleAttackTimingFix } = await import('../../src/ui/BattleAttackTimingFix.js');
const { installBattleRound3Rules } = await import('../../src/battle/BattleRound3Rules.js');
const { installProjectileImpactAlignmentFinal } = await import('../../src/battle/ProjectileImpactAlignmentFinal.js');
const { CoopBossBattle } = await import('./CoopBossBattle.js');
const { installBattlePlacementRound3 } = await import('./BattlePlacementRound3.js');
const { installPvpProjectileReleaseCalibrationFinal } = await import('./PvpProjectileReleaseCalibrationFinal.js');

const PATCH_FLAG = Symbol.for('clbwzzz.pvpGameplayInstall');
const COMMANDER_PATCH_FLAG = Symbol.for('clbwzzz.bossCommanderOnlyFinal');

function installBossCommanderOnlyRule() {
  if (globalThis[COMMANDER_PATCH_FLAG]) return;
  globalThis[COMMANDER_PATCH_FLAG] = true;

  const previousSpawnBoss = CoopBossBattle.prototype.spawnBoss;
  CoopBossBattle.prototype.spawnBoss = function spawnBossWithCommanderContract(...args) {
    const result = previousSpawnBoss.apply(this, args);
    const unit = this.bossUnit;
    if (unit && this.bossInfo?.commanderOnly === true) {
      unit.bossCommanderOnly = true;
      unit.atk = 0;
      unit.atkSpeed = 0;
      unit.atkTimer = 999;
      unit.attackingBase = false;
      unit._attackAnimUntil = 0;
    }
    return result;
  };

  const previousTryAttack = BattleEngine.prototype.tryAttack;
  BattleEngine.prototype.tryAttack = function tryAttackWithBossCommanderRule(unit, ...args) {
    if (unit?.bossCommanderOnly === true) {
      unit.attackingBase = false;
      unit._attackAnimUntil = 0;
      return false;
    }
    return previousTryAttack.call(this, unit, ...args);
  };
}

/**
 * 服务端权威战斗必须使用和单机/客户端验证相同的攻击出手帧逻辑。
 * scripts/verify-card-specials.mjs 也以该补丁作为全部特殊攻击的基准实现。
 */
export function installPvpGameplayFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;
  installBattleAttackTimingFix();
  installProjectileImpactAlignmentFinal();
  installBossCommanderOnlyRule();
  installPvpProjectileReleaseCalibrationFinal();
  installBattleRound3Rules();
  installBattlePlacementRound3();
}

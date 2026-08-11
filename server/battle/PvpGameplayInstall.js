// PvpBattle 先建立无头浏览器环境并载入 BattleEngine，随后再载入共用战斗补丁。
import './PvpBattle.js';

const { BattleEngine } = await import('../../src/battle/BattleEngine.js');
const { installBattleAttackTimingFix } = await import('../../src/ui/BattleAttackTimingFix.js');
const { installBattleRound3Rules } = await import('../../src/battle/BattleRound3Rules.js');
const { installProjectileImpactAlignmentFinal } = await import('../../src/battle/ProjectileImpactAlignmentFinal.js');
const { installBattlePlacementRound3 } = await import('./BattlePlacementRound3.js');
const { installPvpProjectileReleaseCalibrationFinal } = await import('./PvpProjectileReleaseCalibrationFinal.js');

const PATCH_FLAG = Symbol.for('clbwzzz.pvpGameplayInstall');
const COMMANDER_PATCH_FLAG = Symbol.for('clbwzzz.bossCommanderOnlyFinal');

function installBossCommanderOnlyRule() {
  if (globalThis[COMMANDER_PATCH_FLAG]) return;
  globalThis[COMMANDER_PATCH_FLAG] = true;
  const previousTryAttack = BattleEngine.prototype.tryAttack;
  BattleEngine.prototype.tryAttack = function tryAttackWithBossCommanderRule(unit, ...args) {
    // 痴情的多特(剧毒巫师75)是固定指挥型 BOSS：不移动、不进行卡牌普通攻击，
    // 战斗行为只来自 CoopBossBattle 的召怪计时器与 BOSS 技能计时器。
    if (unit?.isBoss === true && Number(unit?.cardId) === 75) {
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

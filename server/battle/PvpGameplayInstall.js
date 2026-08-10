// PvpBattle 先建立无头浏览器环境并载入 BattleEngine，随后再载入共用战斗补丁。
import './PvpBattle.js';

const { installBattleAttackTimingFix } = await import('../../src/ui/BattleAttackTimingFix.js');
const { installBattleRound3Rules } = await import('../../src/battle/BattleRound3Rules.js');
const { installBattlePlacementRound3 } = await import('./BattlePlacementRound3.js');
const { installPvpProjectileReleaseCalibrationFinal } = await import('./PvpProjectileReleaseCalibrationFinal.js');

const PATCH_FLAG = Symbol.for('clbwzzz.pvpGameplayInstall');

/**
 * 服务端权威战斗必须使用和单机/客户端验证相同的攻击出手帧逻辑。
 * scripts/verify-card-specials.mjs 也以该补丁作为全部特殊攻击的基准实现。
 */
export function installPvpGameplayFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;
  installBattleAttackTimingFix();
  installPvpProjectileReleaseCalibrationFinal();
  installBattleRound3Rules();
  installBattlePlacementRound3();
}

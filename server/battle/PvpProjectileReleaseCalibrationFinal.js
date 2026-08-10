import { BattleEngine } from '../../src/battle/BattleEngine.js';

const PATCH_FLAG = Symbol.for('clbwzzz.pvpProjectileReleaseCalibrationFinal');
const ATTACK_FPS = 24;
const RELEASE_FRAME_BY_RES = new Map([
  [9, 10],
  [17, 9],
  [54, 9],
  [72, 13],
]);

export function installPvpProjectileReleaseCalibrationFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousTryAttack = BattleEngine.prototype.tryAttack;
  BattleEngine.prototype.tryAttack = function tryAttackWithCalibratedThrowRelease(unit) {
    const before = this._pendingAttackReleases?.length ?? 0;
    const startedAt = Number(this.time) || 0;
    const result = previousTryAttack.call(this, unit);
    const frame = RELEASE_FRAME_BY_RES.get(Number(unit?.res));
    if (!result || frame == null) return result;

    const releaseAt = startedAt + frame / ATTACK_FPS;
    const pending = this._pendingAttackReleases ?? [];
    for (let index = before; index < pending.length; index += 1) {
      const action = pending[index];
      if (action?.sourceUid !== unit.uid || !action.ranged || action.trajectory !== 'parabola') continue;
      action.at = releaseAt;
      action.releaseFrame = frame;
      action.releaseSource = 'dragonbones-throw-apex-20260810';
    }
    return result;
  };
}

import { BattleEngine } from '../battle/BattleEngine.js';
import {
  TICK_INTERVAL,
  getAttackCooldown,
  roundBattleAmount,
} from '../battle/BattleConfig.js';
import { unitAnimPlayer } from '../battle/UnitAnimPlayer.js';
import { audio } from '../core/AudioManager.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battleAttackTimingFix');

function queueAttackRelease(engine, action) {
  engine._pendingAttackReleases ??= [];
  engine._pendingAttackReleases.push(action);
  if (engine._pendingAttackReleases.length > 256) {
    engine._pendingAttackReleases.splice(0, engine._pendingAttackReleases.length - 256);
  }
}

function resolveReleasedAttack(engine, action) {
  const unit = engine.units.find((candidate) => candidate.uid === action.sourceUid && candidate.alive);
  if (!unit) return;

  audio.playAttack(unit.cardId, unit);

  if (action.targetBase) {
    if (action.ranged) {
      unit._skipNextAttackAnimation = true;
      engine.fireProjectile(
        unit,
        {
          _isBase: true,
          lane: action.lane,
          col: unit.getBaseFracCol(),
          team: action.targetBase,
        },
        action.damage,
        {
          targetBase: action.targetBase,
          trajectory: action.trajectory,
        },
      );
      return;
    }

    if (engine.hasBaseLaneBlocker(unit)) return;
    const applied = engine.damageBase(action.targetBase, action.damage);
    if (applied > 0) {
      engine.spawnFloat(action.lane, unit.getBaseFracCol(), -applied);
    }
    return;
  }

  const target = engine.units.find(
    (candidate) => candidate.uid === action.targetUid && candidate.alive && candidate.team !== unit.team,
  );

  if (action.ranged) {
    const projectileTarget = target ?? {
      uid: action.targetUid,
      lane: action.targetLane,
      col: action.targetCol,
      team: unit.team === 'player' ? 'enemy' : 'player',
    };
    unit._skipNextAttackAnimation = true;
    engine.fireProjectile(unit, projectileTarget, action.damage, {
      trajectory: action.trajectory,
      targetUid: action.targetUid,
      hitLane: action.targetLane,
      hitCol: action.hitCol,
      resolveCol: action.hitCol,
    });
    return;
  }

  if (!target || target.lane !== unit.lane) return;
  if (Math.abs(target.col - unit.col) > 1.28) return;

  const applied = target.takeDamage(action.damage, engine.time);
  if (applied > 0) engine.spawnFloat(target.lane, target.col, -applied);
  if (!target.alive) {
    engine.onUnitDeath(target);
    engine.pushLog(`${unit.name} 击败 ${target.name}`);
  }
}

export function installBattleAttackTimingFix() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const originalTriggerAttack = unitAnimPlayer.triggerAttack.bind(unitAnimPlayer);
  unitAnimPlayer.triggerAttack = function triggerAttackWithoutReleaseReset(unit, engine, duration) {
    if (unit?._skipNextAttackAnimation) {
      unit._skipNextAttackAnimation = false;
      return;
    }
    return originalTriggerAttack(unit, engine, duration);
  };

  const originalTryAttack = BattleEngine.prototype.tryAttack;
  BattleEngine.prototype.tryAttack = function tryAttackAtAnimationRelease(unit) {
    if (unit.isDefensive() && unit.atk <= 0) return false;
    if (unit.specialEffect === 7) return this.trySuicideBomber(unit);

    /* 三路/多段攻击继续走已有专用实现，避免改变其子弹数量。 */
    if (unit.atkRate === 3 || unit.cardId === 25) {
      return originalTryAttack.call(this, unit);
    }

    unit.atkTimer -= TICK_INTERVAL;
    if (unit.atkTimer > 0) return false;

    const target = this.chooseTarget(unit);
    if (!target) return false;

    unit.atkTimer = getAttackCooldown(unit.atkSpeed);
    const damage = roundBattleAmount(
      Math.max(1, unit.atk + this.getAuraBonus(unit) + (unit.tempAtkBonus ?? 0)),
    );
    const ranged = Boolean(unit.isRanged?.());
    const trajectory = ranged && unit.isParabola?.() ? 'parabola' : 'straight';

    unitAnimPlayer.triggerAttack(unit, this);
    const releaseDelay = Math.max(
      0.035,
      unitAnimPlayer.resolveAttackReleaseDelay(unit),
    );

    const action = {
      at: this.time + releaseDelay,
      sourceUid: unit.uid,
      lane: unit.lane,
      damage,
      ranged,
      trajectory,
      targetUid: target._isBase ? null : target.uid,
      targetLane: target.lane,
      targetCol: target.col,
      targetBase: target._isBase
        ? (unit.team === 'player' ? 'enemy' : 'player')
        : null,
      hitCol: target._isBase
        ? target.col
        : (unit.team === 'player' ? target.col - 0.42 : target.col + 0.42),
    };
    queueAttackRelease(this, action);
    return true;
  };

  const originalTick = BattleEngine.prototype.tick;
  BattleEngine.prototype.tick = function tickWithAnimationReleasedAttacks(dt) {
    const result = originalTick.call(this, dt);
    if (!this._pendingAttackReleases?.length) return result;

    const due = [];
    const waiting = [];
    for (const action of this._pendingAttackReleases) {
      (this.time + 1e-6 >= action.at ? due : waiting).push(action);
    }
    this._pendingAttackReleases = waiting;
    for (const action of due) resolveReleasedAttack(this, action);
    return result;
  };
}

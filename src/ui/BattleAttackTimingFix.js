import { BattleEngine } from '../battle/BattleEngine.js';
import {
  TICK_INTERVAL,
  getAttackCooldown,
  roundBattleAmount,
} from '../battle/BattleConfig.js';
import { unitAnimPlayer } from '../battle/UnitAnimPlayer.js';
import { getCardTraits, isSuicideCard } from '../core/CardTraitRegistry.js';
import { audio } from '../core/AudioManager.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battleAttackTimingFix');
const ATTACK_RECOVERY = 0.18;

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

  if (action.directStrike === 'all') {
    audio.playSfx('sound/effect/fire/b58.mp3', { tier: 'combat' });
    const victims = engine.units.filter((u) => u.alive && u.team !== unit.team && !u.isLowTarget?.());
    for (const vic of victims) {
      engine.applyCardHit(unit, vic, action.damage, { ranged: true });
      engine.spawnImpactFx(vic.lane, vic.col, action.damage, unit.res);
    }
    engine.pushLog(`【${unit.name}】召唤小蘑菇，全屏造成 ${action.damage} 伤害`);
    return;
  }

  if (action.directStrike === 'farthest') {
    audio.playAttack(unit.cardId, unit);
    const enemies = engine.getEnemiesInLane(unit, unit.lane);
    if (enemies.length) {
      const far = [...enemies].sort((a, b) => b.dist - a.dist)[0].unit;
      engine.applyCardHit(unit, far, action.damage, { ranged: true });
      engine.spawnImpactFx(far.lane, far.col, action.damage, unit.res);
      engine.pushLog(`【${unit.name}】雷电击中 ${far.name}`);
    }
    return;
  }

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
    if (applied > 0) engine.spawnFloat(action.lane, unit.getBaseFracCol(), -applied);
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
    if ((getCardTraits(unit.cardId) || {}).shots === 2 && !action._isSecondShot) {
      queueAttackRelease(engine, { ...action, _isSecondShot: true, at: action.at + 0.22 });
    }
    return;
  }

  // 近战命中资格在起手时已经由 chooseTarget/range 判定。
  // 出手帧到来时不能再次用“当前位置距离”取消攻击，否则移动目标会在动画期间
  // 走出 1.28 格，造成西瓜太郎等近战只播动作却永远不结算伤害。
  if (!target) return;
  engine.resolveMeleeImpact(unit, target, action.damage);
  if (!target.alive) engine.pushLog(`${unit.name} 击败 ${target.name}`);
}

function attackInterval(unit, engine) {
  const animationDuration = Math.max(0, unitAnimPlayer.resolveAttackDuration(unit));
  const gameplayCooldown = getAttackCooldown(unit.atkSpeed) * engine.getAtkSpeedMult(unit);
  return Math.max(gameplayCooldown, animationDuration + ATTACK_RECOVERY);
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
    // atk_rate=0 表示该卡没有普通攻击。治疗/光环类不能被 Math.max(1, atk) 强行变成1伤害。
    if (Number(unit.atkRate) <= 0) return false;
    if (unit.isDefensive() && unit.atk <= 0) return false;
    if (isSuicideCard(unit)) return this.trySuicideBomber(unit);

    if (unit.atkRate === 3 || unit.cardId === 25) {
      return originalTryAttack.call(this, unit);
    }

    unit.atkTimer -= TICK_INTERVAL;
    if (unit.atkTimer > 0) return false;

    if (unit.cardId === 58 || unit.cardId === 46) {
      const hasEnemy = unit.cardId === 58
        ? this.units.some((u) => u.alive && u.team !== unit.team && !u.isLowTarget?.())
        : this.getEnemiesInLane(unit, unit.lane).length > 0;
      if (!hasEnemy) return false;

      unit.atkTimer = attackInterval(unit, this);
      const damage = roundBattleAmount(
        Math.max(1, unit.atk + this.getAuraBonus(unit) + (unit.tempAtkBonus ?? 0)),
      );
      unitAnimPlayer.triggerAttack(unit, this);
      if (unit.cardId === 58) {
        audio.playSfx('sound/effect/fire/58.mp3', { tier: 'combat' });
      }
      const releaseDelay = Math.max(0.035, unitAnimPlayer.resolveAttackReleaseDelay(unit));
      queueAttackRelease(this, {
        at: this.time + releaseDelay,
        sourceUid: unit.uid,
        lane: unit.lane,
        damage,
        ranged: false,
        directStrike: unit.cardId === 58 ? 'all' : 'farthest',
        targetLane: unit.lane,
        targetCol: unit.col,
      });
      return true;
    }

    const target = this.chooseTarget(unit);
    if (!target) return false;

    unit.atkTimer = attackInterval(unit, this);
    const damage = roundBattleAmount(
      Math.max(1, unit.atk + this.getAuraBonus(unit) + (unit.tempAtkBonus ?? 0)),
    );
    const ranged = Boolean(unit.isRanged?.());
    const trajectory = ranged && unit.isParabola?.() ? 'parabola' : 'straight';

    unitAnimPlayer.triggerAttack(unit, this);
    const releaseDelay = Math.max(0.035, unitAnimPlayer.resolveAttackReleaseDelay(unit));

    queueAttackRelease(this, {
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
    });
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

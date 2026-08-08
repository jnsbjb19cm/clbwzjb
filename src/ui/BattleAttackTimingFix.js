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
const UNLOADED_ATTACK_RELEASE_FALLBACK = 0.22;
const UNLOADED_MUSHROOM_BUBBLE_FALLBACK = 0.12;
const UNLOADED_MUSHROOM_DAMAGE_FALLBACK = 0.22;

function queueAttackRelease(engine, action) {
  engine._pendingAttackReleases ??= [];
  engine._pendingAttackReleases.push(action);
  if (engine._pendingAttackReleases.length > 256) {
    engine._pendingAttackReleases.splice(0, engine._pendingAttackReleases.length - 256);
  }
}

/**
 * 动画资源尚未 preload 完成时，完整动画时长可以继续用 3.5s 兜底防止动作被截断，
 * 但“伤害出手帧”不能跟着拖到 3.5*0.42≈1.47s。
 * 首击统一使用很短、确定的出手兜底；资源 ready 后仍严格按真实 releaseFrame。
 */
function resolveAttackReleaseDelay(unit) {
  if (!unitAnimPlayer.hasAnim(unit?.res)) return UNLOADED_ATTACK_RELEASE_FALLBACK;
  return Math.max(0.035, unitAnimPlayer.resolveAttackReleaseDelay(unit));
}

function resolveReleasedAttack(engine, action) {
  const unit = engine.units.find((candidate) => candidate.uid === action.sourceUid && candidate.alive);
  if (!unit) return;

  // 直接作用类攻击：出手音已由 tryAttack 播(蘑菇仙人 58.mp3)，此处只播命中音(b58.mp3)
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
    const baseCol = unit.getBaseFracCol();
    const applied = engine.damageBase(action.targetBase, action.damage);
    if (applied > 0) {
      // 基地位于 12x5 网格外；命中特效必须保留真实基地坐标，交给全视口 Canvas 绘制。
      engine.spawnImpactFx(action.lane, baseCol, applied, unit.res);
      engine.spawnFloat(action.lane, baseCol, -applied);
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
    // 小麦/超级小麦：连续吐出2个(仅首发触发，第二发不再触发)
    if ((getCardTraits(unit.cardId) || {}).shots === 2 && !action._isSecondShot) {
      queueAttackRelease(engine, { ...action, _isSecondShot: true, at: action.at + 0.22 });
    }
    return;
  }

  if (!target || target.lane !== unit.lane) return;
  if (Math.abs(target.col - unit.col) > 1.28) return;

  // 统一近战结算(溅射形状、特性、死亡链路)——原 BattleEngine.resolveMeleeImpact
  engine.resolveMeleeImpact(unit, target, action.damage);
  if (!target.alive) engine.pushLog(`${unit.name} 击败 ${target.name}`);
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

  /*
   * 蘑菇仙人有独立的帧20法阵 / 帧34伤害节奏。正常浏览器路径已预载时继续严格按骨骼帧；
   * 但首次资源尚未 ready 时不能把 3.5s“完整动画兜底”误当成出手时长，否则第一次攻击会
   * 比后续攻击慢一秒以上。这里只在 metadata 尚未 ready 的首击把事件收敛到稳定短兜底。
   */
  const originalTryMushroomAttack = BattleEngine.prototype.tryMushroomAttack;
  BattleEngine.prototype.tryMushroomAttack = function tryMushroomAttackWithStablePreloadFallback(unit) {
    const animReady = unitAnimPlayer.hasAnim(unit?.res);
    const pendingBefore = this.pendingDamageEvents?.length ?? 0;
    const fxBefore = this.skillFx?.length ?? 0;
    const result = originalTryMushroomAttack.call(this, unit);
    if (!result || animReady) return result;

    const event = this.pendingDamageEvents?.[pendingBefore];
    if (event?.sourceUid === unit.uid) {
      event.at = Math.min(event.at, this.time + UNLOADED_MUSHROOM_DAMAGE_FALLBACK);
    }
    const fx = this.skillFx?.[fxBefore];
    if (fx?.kind === 'mushroom_bubble' && fx.skillId === 58) {
      fx.startAt = Math.min(fx.startAt ?? Infinity, this.time + UNLOADED_MUSHROOM_BUBBLE_FALLBACK);
    }
    return result;
  };

  /*
   * 自爆卡原来只改 HP / 飘字，没有真正的命中视觉；尤其炸基地时因为基地在网格外，
   * 看起来像“到边界后特效消失”。在结算前记录真实受击点，成功自爆后补同源爆炸特效。
   */
  const originalTrySuicideBomber = BattleEngine.prototype.trySuicideBomber;
  BattleEngine.prototype.trySuicideBomber = function trySuicideBomberWithImpactFx(unit) {
    const victims = this.findSuicideVictims?.(unit)?.map((victim) => ({
      uid: victim.uid,
      lane: victim.lane,
      col: victim.col,
    })) ?? [];
    const hitsBase = Boolean(unit?.attackingBase && !this.hasBaseLaneBlocker(unit));
    const baseCol = hitsBase ? unit.getBaseFracCol() : null;
    const lane = unit?.lane;
    const damage = roundBattleAmount(Math.max(1, Number(unit?.atk) || 1));
    const result = originalTrySuicideBomber.call(this, unit);
    if (!result) return result;

    for (const victim of victims) {
      this.spawnImpactFx(victim.lane, victim.col, damage, unit.res);
    }
    if (hitsBase && baseCol != null) {
      this.spawnImpactFx(lane, baseCol, damage, unit.res);
    }
    return result;
  };

  const originalTryAttack = BattleEngine.prototype.tryAttack;
  BattleEngine.prototype.tryAttack = function tryAttackAtAnimationRelease(unit) {
    if (unit.isDefensive() && unit.atk <= 0) return false;
    if (isSuicideCard(unit)) return this.trySuicideBomber(unit);
    if (unit.cardId === 58) return originalTryAttack.call(this, unit);

    /* 三路/多段攻击继续走已有专用实现，避免改变其子弹数量。 */
    if (unit.atkRate === 3 || unit.cardId === 25) {
      return originalTryAttack.call(this, unit);
    }

    unit.atkTimer -= TICK_INTERVAL;
    if (unit.atkTimer > 0) return false;

    // 蘑菇仙人(全屏)/ 黑暗精灵(同行最远雷击)：直接作用敌方，无弹道
    if (unit.cardId === 46) {
      const hasEnemy = this.getEnemiesInLane(unit, unit.lane).length > 0;
      if (!hasEnemy) return false;
      unit.atkTimer = Math.max(
        getAttackCooldown(unit.atkSpeed) * this.getAtkSpeedMult(unit),
        unitAnimPlayer.resolveAttackDuration(unit),
      );
      const damage = roundBattleAmount(
        Math.max(1, unit.atk + this.getAuraBonus(unit) + (unit.tempAtkBonus ?? 0)),
      );
      unitAnimPlayer.triggerAttack(unit, this);
      const releaseDelay = resolveAttackReleaseDelay(unit);
      queueAttackRelease(this, {
        at: this.time + releaseDelay,
        sourceUid: unit.uid,
        lane: unit.lane,
        damage,
        ranged: false,
        directStrike: 'farthest',
        targetLane: unit.lane,
        targetCol: unit.col,
      });
      return true;
    }

    const target = this.chooseTarget(unit);
    if (!target) return false;

    unit.atkTimer = Math.max(
      getAttackCooldown(unit.atkSpeed) * this.getAtkSpeedMult(unit),
      // 动画长于攻速间隔时(如蘑菇仙人 80帧/8.33s)，间隔取动画完整时长，
      // 否则动画每次攻击被重置，永远播不完("攻击动画不完全")。
      unitAnimPlayer.resolveAttackDuration(unit),
    );
    const damage = roundBattleAmount(
      Math.max(1, unit.atk + this.getAuraBonus(unit) + (unit.tempAtkBonus ?? 0)),
    );
    const ranged = Boolean(unit.isRanged?.());
    const trajectory = ranged && unit.isParabola?.() ? 'parabola' : 'straight';

    unitAnimPlayer.triggerAttack(unit, this);
    const releaseDelay = resolveAttackReleaseDelay(unit);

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

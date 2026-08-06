import { BattleEngine } from './BattleEngine.js';
import {
  PLAYER_MOVABLE_MAX_COL,
  PLAYER_PLACE_MAX,
  PLAYER_PLACE_MIN,
} from './BattleConfig.js';
import { unitAnimPlayer } from './UnitAnimPlayer.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battleRound3Rules');
const ATTACK_DURATION_FACTOR = 1.42;
const PASSIVE_CLOCK_FACTOR = 0.88;
const ATTACK_CLOCK_FACTOR = 0.62;
const SPECIAL_FULL_FRAME_RES = new Set([56, 58]);

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function isAuthorityBattle(engine) {
  return Boolean(engine?.pvp || engine?.coopBoss);
}

function isAttacking(unit, engine) {
  const now = finite(engine?.time);
  return Boolean(
    unit?.attackingBase
    || (unit?._attackAnimUntil && now < unit._attackAnimUntil)
    || unit?._forcedAnimState === 'attacking',
  );
}

function attackCooldownFloor(atkSpeed) {
  const speed = Math.max(0, finite(atkSpeed));
  if (speed <= 0) return 99;
  if (speed <= 1) return 4.0;
  if (speed <= 2) return 3.5;
  if (speed <= 3) return 3.1;
  if (speed <= 4) return 2.8;
  if (speed <= 5) return 2.65;
  return 2.55;
}

function exactPlayerPlacement(engine, lane, col, handIndex, options = {}) {
  const silent = options.silent === true;
  if (!silent) engine.lastDeployError = '';
  if (engine.status !== 'playing') {
    if (!silent) engine.lastDeployError = '战斗已结束';
    return false;
  }

  const entry = engine.deck?.[handIndex];
  const card = entry?.card;
  if (!card) return false;

  const row = Math.floor(Number(lane));
  const column = Math.floor(Number(col));
  if (row < 0 || row > 4) {
    if (!silent) engine.lastDeployError = '行数无效';
    return false;
  }

  const movable = Number(card.moveSpeed) > 0;
  const columnAllowed = movable
    ? column >= PLAYER_PLACE_MIN && column <= PLAYER_MOVABLE_MAX_COL
    : column >= PLAYER_PLACE_MIN && column <= PLAYER_PLACE_MAX;
  if (!columnAllowed) {
    if (!silent) {
      engine.lastDeployError = movable
        ? '可移动单位只能放在靠我方基地前三列'
        : '不可移动卡牌只能放在我方五列';
    }
    return false;
  }

  // 放置只看己方同类型占位：敌方单位永远不影响我方落点。
  // 可移动与不可移动单位可互相叠放；同格只禁止两个己方同类型单位。
  const ownUnits = (engine.getUnitsAt?.(row, column) ?? []).filter(
    (unit) => unit?.alive && unit.team === 'player' && !unit.pvpNeutral,
  );
  const sameTypeOccupied = movable
    ? ownUnits.some((unit) => unit.isMovable?.())
    : ownUnits.some((unit) => !unit.isMovable?.());
  if (sameTypeOccupied) {
    if (!silent) {
      engine.lastDeployError = movable
        ? '该格已有己方可移动单位'
        : '该格已有己方不可移动单位';
    }
    return false;
  }

  if (!engine.trainingMode) {
    const cost = engine.getDeployCost?.(card) ?? { sun: 0, food: 0 };
    if (finite(engine.sunlight) < finite(cost.sun) || finite(engine.food) < finite(cost.food)) {
      if (!silent) engine.lastDeployError = '资源不足';
      return false;
    }
    if (finite(engine.cooldowns?.[handIndex]) > 0) {
      if (!silent) engine.lastDeployError = '卡牌冷却中';
      return false;
    }
  }
  return true;
}

function installAnimationClockSmoothing() {
  if (unitAnimPlayer.__round3AnimationClockInstalled) return;
  unitAnimPlayer.__round3AnimationClockInstalled = true;

  const originalResolveAttackDuration = unitAnimPlayer.resolveAttackDuration;
  const originalResolveAttackReleaseDelay = unitAnimPlayer.resolveAttackReleaseDelay;
  const originalDraw = unitAnimPlayer.draw;
  const lastPerformance = new Map();

  unitAnimPlayer.resolveAttackDuration = function resolveRound3AttackDuration(unit, duration) {
    const raw = originalResolveAttackDuration.call(this, unit, duration);
    return Math.max(0.18, raw * ATTACK_DURATION_FACTOR);
  };

  unitAnimPlayer.resolveAttackReleaseDelay = function resolveRound3AttackReleaseDelay(unit) {
    // 原方法内部会调用 resolveAttackDuration；使用代理恢复原时长，避免倍率叠加两次。
    const proxy = Object.create(this);
    proxy.resolveAttackDuration = (...args) => originalResolveAttackDuration.call(this, ...args);
    const raw = originalResolveAttackReleaseDelay.call(proxy, unit);
    return Math.max(0.06, raw * ATTACK_DURATION_FACTOR);
  };

  unitAnimPlayer.draw = function drawRound3SmoothAnimation(
    ctx,
    unit,
    engine,
    boxX,
    boxY,
    boxW,
    boxH,
    options = {},
  ) {
    const advanceClock = options.advanceClock !== false;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (advanceClock) {
      const previousMs = lastPerformance.get(unit.uid);
      const realDt = previousMs == null
        ? 0
        : Math.max(0, Math.min(0.05, (nowMs - previousMs) / 1000));
      lastPerformance.set(unit.uid, nowMs);
      const clockFactor = isAttacking(unit, engine) ? ATTACK_CLOCK_FACTOR : PASSIVE_CLOCK_FACTOR;
      // draw() 原本用 engine.time 差值推进动画。权威快照会反复校正 engine.time，
      // 这里改成真实逐帧时间，避免每 50ms 回跳造成卡顿，同时降低过快的攻击播放速度。
      this.lastDrawTimes.set(unit.uid, finite(engine?.time) - realDt * clockFactor);
      if (lastPerformance.size > 768) {
        const first = lastPerformance.keys().next().value;
        lastPerformance.delete(first);
      }
    }

    const key = String(unit?.res ?? '');
    const specialAttack = SPECIAL_FULL_FRAME_RES.has(Number(key)) && isAttacking(unit, engine);
    const pack = specialAttack ? this.ready.get(key) : null;
    if (!pack) {
      return originalDraw.call(this, ctx, unit, engine, boxX, boxY, boxW, boxH, options);
    }

    // 火龙与蘑菇仙人的攻击帧包含超出待机裁切框的火焰/法阵。
    // 攻击时临时使用完整帧并扩大绘制窗口，结束后立即恢复元数据。
    const meta = pack.meta;
    const previousUniformBounds = meta.uniformBounds;
    const previousFlying = meta.flying;
    const previousPerFrame = meta.usePerFrameBounds;
    meta.uniformBounds = null;
    meta.flying = true;
    meta.usePerFrameBounds = true;
    const expandedW = boxW * 1.38;
    const expandedH = boxH * 1.22;
    const expandedX = boxX - (expandedW - boxW) / 2;
    const expandedY = boxY - (expandedH - boxH) * 0.55;
    try {
      return originalDraw.call(
        this,
        ctx,
        unit,
        engine,
        expandedX,
        expandedY,
        expandedW,
        expandedH,
        options,
      );
    } finally {
      meta.uniformBounds = previousUniformBounds;
      meta.flying = previousFlying;
      meta.usePerFrameBounds = previousPerFrame;
    }
  };
}

export function installBattleRound3Rules() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  installAnimationClockSmoothing();

  const previousCanDeploy = BattleEngine.prototype.canDeploy;
  BattleEngine.prototype.canDeploy = function canDeployRound3(lane, col, handIndex = this.selectedHandIndex, options = {}) {
    if (!this.pvp && !this.coopBoss) {
      return previousCanDeploy.call(this, lane, col, handIndex, options);
    }
    return exactPlayerPlacement(this, lane, col, handIndex, options);
  };

  const previousTryAttack = BattleEngine.prototype.tryAttack;
  BattleEngine.prototype.tryAttack = function tryAttackRound3Pacing(unit) {
    const attacked = previousTryAttack.call(this, unit);
    if (!attacked || !isAuthorityBattle(this) || !unit) return attacked;
    const animationDuration = unitAnimPlayer.resolveAttackDuration(unit);
    unit.atkTimer = Math.max(
      finite(unit.atkTimer),
      attackCooldownFloor(unit.atkSpeed),
      animationDuration + 0.12,
    );
    return attacked;
  };
}

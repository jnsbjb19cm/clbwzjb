import { BattleEngine } from './BattleEngine.js';
import {
  PLAYER_MOVABLE_MAX_COL,
  PLAYER_PLACE_MIN,
} from './BattleConfig.js';
import { unitAnimPlayer } from './UnitAnimPlayer.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battleRound3Rules');
const ALIEN_SENTINEL_CARD_ID = 38;

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function isAuthorityBattle(engine) {
  return Boolean(engine?.pvp || engine?.coopBoss);
}

/**
 * 权威战斗的攻击节奏只约束“下一次攻击何时允许开始”。
 * 动画播放速度完全交给 UnitAnimPlayer，不再在这里改 draw 时钟、帧率或动画时长。
 */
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
  if (row < 0 || row > 4 || column < 0 || column > 11) {
    if (!silent) engine.lastDeployError = '放置位置无效';
    return false;
  }

  const movable = Number(card.moveSpeed) > 0;
  if (movable && (column < PLAYER_PLACE_MIN || column > PLAYER_MOVABLE_MAX_COL)) {
    if (!silent) engine.lastDeployError = '可移动单位只能放在靠我方基地前三列';
    return false;
  }

  const cellUnits = (engine.getUnitsAt?.(row, column) ?? []).filter(
    (unit) => unit?.alive && !unit.pvpNeutral && unit.bossCommanderOnly !== true,
  );

  if (!movable && Number(card.id) === ALIEN_SENTINEL_CARD_ID) {
    if (!cellUnits.some((unit) => unit.team !== 'player')) {
      if (!silent) engine.lastDeployError = '外星哨兵只能放置在有敌方单位的格子上';
      return false;
    }
  } else if (!movable) {
    // 普通不可移动卡不再受“己方五列”限制；唯一格子占位条件是目标格是否已经
    // 存在不可移动卡。可移动单位、所属阵营都不会额外改变这个判断。
    if (cellUnits.some((unit) => Number.isFinite(Number(unit.cardId)) && !unit.isMovable?.())) {
      if (!silent) engine.lastDeployError = '该格已有不可移动卡牌';
      return false;
    }
  }
  // 可移动卡没有同格占位限制；只保留靠己方三列这一条位置规则。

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

export function installBattleRound3Rules() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousCanDeploy = BattleEngine.prototype.canDeploy;
  BattleEngine.prototype.canDeploy = function canDeployRound3(
    lane,
    col,
    handIndex = this.selectedHandIndex,
    options = {},
  ) {
    if (!this.pvp && !this.coopBoss) {
      return previousCanDeploy.call(this, lane, col, handIndex, options);
    }
    return exactPlayerPlacement(this, lane, col, handIndex, options);
  };

  const previousTryAttack = BattleEngine.prototype.tryAttack;
  BattleEngine.prototype.tryAttack = function tryAttackRound3Pacing(unit) {
    const attacked = previousTryAttack.call(this, unit);
    if (!attacked || !isAuthorityBattle(this) || !unit) return attacked;

    // 下一次攻击必须晚于完整攻击动画，并留出短恢复时间。
    // 攻速只改变攻击间隔，不再改变动画播放速度。
    const animationDuration = Math.max(0, unitAnimPlayer.resolveAttackDuration(unit));
    unit.atkTimer = Math.max(
      finite(unit.atkTimer),
      attackCooldownFloor(unit.atkSpeed),
      animationDuration + 0.24,
    );
    return attacked;
  };
}

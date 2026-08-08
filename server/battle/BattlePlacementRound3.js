import { CoopBossBattle } from './CoopBossBattle.js';
import { PvpBattle } from './PvpBattle.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battlePlacementRound3');

function finiteInt(value) {
  return Math.floor(Number(value));
}

function sameCell(aLane, aCol, bLane, bCol) {
  return finiteInt(aLane) === finiteInt(bLane) && finiteInt(aCol) === finiteInt(bCol);
}

function sameTypeFriendlyOccupants(units, side, movable) {
  return units.filter((unit) => {
    if (!unit?.alive || unit.team !== side || unit.pvpNeutral) return false;
    const unitMovable = Boolean(unit.isMovable?.());
    return movable ? unitMovable : !unitMovable;
  });
}

/**
 * 兼容现有 PvpBattle/CoopBossBattle 的旧“任意单位占格”检查。
 * 领域规则只有两条占位约束：
 * 1. 可移动卡只会被同格己方可移动单位阻止；
 * 2. 不可移动卡只会被同格己方不可移动单位阻止。
 * 两种类型允许同格；敌方单位和中立单位永远不阻止己方部署。
 */
function withPlacementOccupants(battle, payload, side, movable, callback) {
  const engine = battle.engine;
  const lane = finiteInt(payload?.lane);
  const col = finiteInt(payload?.col);
  const previousGetUnitsAt = engine.getUnitsAt;
  const realCellUnits = previousGetUnitsAt.call(engine, lane, col);
  const blockers = sameTypeFriendlyOccupants(realCellUnits, side, movable);

  // 不能只依赖旧 deploy()：PvpBattle 的旧实现只校验 ownFixed，
  // 因此“第二个己方可移动单位”过去会被错误放进同格。
  if (blockers.length > 0) {
    throw new Error(movable
      ? '该格已有己方可移动单位'
      : '该格已有己方不可移动单位');
  }

  engine.getUnitsAt = function getPlacementOccupants(queryLane, queryCol) {
    const units = previousGetUnitsAt.call(this, queryLane, queryCol);
    if (!sameCell(queryLane, queryCol, lane, col)) return units;
    return sameTypeFriendlyOccupants(units, side, movable);
  };

  try {
    return callback();
  } finally {
    engine.getUnitsAt = previousGetUnitsAt;
  }
}

function validatePvpColumns(team, movable, col) {
  if (team === 'blue') {
    if (movable && (col < 0 || col > 2)) throw new Error('可移动卡牌只能放在己方靠基地3列');
    if (!movable && (col < 0 || col > 4)) throw new Error('不可移动卡牌只能放在己方5列');
    return;
  }
  if (movable && (col < 9 || col > 11)) throw new Error('可移动卡牌只能放在己方靠基地3列');
  if (!movable && (col < 7 || col > 11)) throw new Error('不可移动卡牌只能放在己方5列');
}

export function installBattlePlacementRound3() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousPvpDeploy = PvpBattle.prototype.deploy;
  PvpBattle.prototype.deploy = function deployWithExactRound3Rule(userId, payload = {}) {
    const team = this.teamOf(userId);
    if (!team) return previousPvpDeploy.call(this, userId, payload);
    const card = this.db.getById(Number(payload.cardId));
    if (!card) return previousPvpDeploy.call(this, userId, payload);
    const movable = Number(card.moveSpeed) > 0;
    const col = finiteInt(payload.col);
    validatePvpColumns(team, movable, col);
    const side = team === 'red' ? 'enemy' : 'player';
    return withPlacementOccupants(
      this,
      payload,
      side,
      movable,
      () => previousPvpDeploy.call(this, userId, payload),
    );
  };

  const previousBossDeploy = CoopBossBattle.prototype.deploy;
  CoopBossBattle.prototype.deploy = function deployBossWithExactRound3Rule(userId, payload = {}) {
    const card = this.db.getById(Number(payload.cardId));
    if (!card) return previousBossDeploy.call(this, userId, payload);
    const movable = Number(card.moveSpeed) > 0;
    const col = finiteInt(payload.col);
    if (movable && (col < 0 || col > 2)) throw new Error('可移动卡牌只能放在己方靠基地3列');
    if (!movable && (col < 0 || col > 4)) throw new Error('不可移动卡牌只能放在己方5列');
    return withPlacementOccupants(
      this,
      payload,
      'player',
      movable,
      () => previousBossDeploy.call(this, userId, payload),
    );
  };
}

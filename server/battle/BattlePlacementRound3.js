import { CoopBossBattle } from './CoopBossBattle.js';
import { PvpBattle } from './PvpBattle.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battlePlacementRound3');

function finiteInt(value) {
  return Math.floor(Number(value));
}

function sameCell(aLane, aCol, bLane, bCol) {
  return finiteInt(aLane) === finiteInt(bLane) && finiteInt(aCol) === finiteInt(bCol);
}

function withFilteredOccupants(battle, payload, side, movable, callback) {
  const engine = battle.engine;
  const lane = finiteInt(payload?.lane);
  const col = finiteInt(payload?.col);
  const previousGetUnitsAt = engine.getUnitsAt;
  engine.getUnitsAt = function getRound3PlacementUnits(queryLane, queryCol) {
    const units = previousGetUnitsAt.call(this, queryLane, queryCol);
    if (!sameCell(queryLane, queryCol, lane, col)) return units;
    // 原 deploy 仍负责所有资源、冷却、单位创建与广播。
    // 仅把占位检查收窄到“己方同类型”，敌方和己方另一类型都不影响放置。
    return units.filter((unit) =>
      unit?.alive
      && unit.team === side
      && Boolean(unit.isMovable?.()) === movable,
    );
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
    return withFilteredOccupants(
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
    return withFilteredOccupants(
      this,
      payload,
      'player',
      movable,
      () => previousBossDeploy.call(this, userId, payload),
    );
  };
}

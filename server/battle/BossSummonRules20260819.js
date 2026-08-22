import { CoopBossBattle } from './CoopBossBattle.js';

const { BattleUnit } = await import('../../src/battle/BattleUnit.js');

const PATCH_FLAG = Symbol.for('clbwzzz.bossSummonRules20260819');
const ENEMY_DEPLOY_MIN_COL = 7;
const ENEMY_DEPLOY_MAX_COL = 11;
const ALIEN_SENTINEL_CARD_ID = 38;
const ALIEN_SENTINEL_DELAY = 5;

export const BOSS_MINION_CARD_IDS = Object.freeze([70, 27, 28, 21, 38, 35, 8, 20, 18, 31]);
const NORMAL_BOSS_MINION_CARD_IDS = BOSS_MINION_CARD_IDS.filter((id) => id !== ALIEN_SENTINEL_CARD_ID);

const DIFFICULTY_SUMMON_PROFILE = {
  简单: { batchSize: 3, craftQuality: 1, star: 0 },
  普通: { batchSize: 3, craftQuality: 2, star: 1 },
  困难: { batchSize: 5, craftQuality: 3, star: 2 },
};

function profileOf(battle) {
  return DIFFICULTY_SUMMON_PROFILE[battle.difficulty] ?? DIFFICULTY_SUMMON_PROFILE.简单;
}

function normalCardIds(battle) {
  const configured = Array.isArray(battle.bossInfo?.minionCardIds)
    ? battle.bossInfo.minionCardIds
    : [];
  const ids = [...new Set(configured
    .map(Number)
    .filter((id) => BOSS_MINION_CARD_IDS.includes(id) && id !== ALIEN_SENTINEL_CARD_ID))];
  return ids.length ? ids : NORMAL_BOSS_MINION_CARD_IDS;
}

function fixedCards(battle) {
  const ids = [...normalCardIds(battle), ALIEN_SENTINEL_CARD_ID];
  return new Map(ids.map((id) => [id, battle.db?.getById?.(id)]).filter(([, card]) => card));
}

function activeCardCount(battle, cardId) {
  return battle.activeBossMinions().filter((unit) => Number(unit.cardId) === Number(cardId)).length;
}

function chooseNormalCard(battle) {
  const cardIds = normalCardIds(battle);
  const cards = fixedCards(battle);
  let cursor = Math.max(0, Math.floor(Number(battle.bossMinionCardCursor) || 0));
  let probes = 0;
  const maxProbes = cardIds.length;

  while (probes < maxProbes) {
    const id = cardIds[cursor % cardIds.length];
    cursor += 1;
    probes += 1;
    const card = cards.get(id);
    if (!card) continue;
    const movable = Number(card.moveSpeed) > 0;
    if (!movable && activeCardCount(battle, id) > 0) continue;
    battle.bossMinionCardCursor = cursor % cardIds.length;
    return card;
  }

  // 固定单位已有同类型存活时不能重复放置；继续选择卡池里的可移动单位。
  const movable = cardIds
    .map((id) => cards.get(id))
    .find((card) => card && Number(card.moveSpeed) > 0);
  battle.bossMinionCardCursor = cursor % cardIds.length;
  return movable ?? null;
}

function preferredColumns(battle) {
  const configured = Math.round(Number(battle.bossInfo?.minionSpawnCol ?? 10));
  const preferred = Math.max(ENEMY_DEPLOY_MIN_COL, Math.min(ENEMY_DEPLOY_MAX_COL, configured));
  return Array.from(
    { length: ENEMY_DEPLOY_MAX_COL - ENEMY_DEPLOY_MIN_COL + 1 },
    (_, index) => ENEMY_DEPLOY_MIN_COL + index,
  ).sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred) || b - a);
}

function freeLanesInColumn(battle, col) {
  const lanes = [];
  for (let lane = 0; lane < 5; lane += 1) {
    const occupied = (battle.engine.getUnitsAt?.(lane, col) ?? []).some((unit) =>
      unit?.alive && unit.pvpNeutral !== true && unit.bossCommanderOnly !== true);
    if (!occupied) lanes.push(lane);
  }
  return lanes;
}

function chooseBatchColumn(battle, count) {
  for (const col of preferredColumns(battle)) {
    const lanes = freeLanesInColumn(battle, col);
    if (lanes.length >= count) return { col, lanes: lanes.slice(0, count) };
  }
  return null;
}

function effectiveMinionCap(battle) {
  const profile = profileOf(battle);
  const configured = Math.max(1, Math.floor(Number(battle.bossInfo?.minionCap) || 6));
  return Math.max(configured, profile.batchSize * 3 + 4);
}

function spawnUnit(battle, card, lane, col, { sentinel = false } = {}) {
  if (!battle.bossUnit?.alive || !card) return null;
  if (battle.activeBossMinions().length >= effectiveMinionCap(battle)) return null;
  const profile = profileOf(battle);
  const unit = new BattleUnit({
    card,
    lane,
    col,
    team: 'enemy',
    instance: { craftQuality: profile.craftQuality, strengthLv: profile.star, star: profile.star },
  });
  unit.uid = ++battle.uidSeq;
  unit.pvpBossMinion = true;
  unit.pvpOwnerUserId = null;

  const minionMult = 1 + Math.max(0, battle.difficultyMult - 1) * 0.5;
  unit.maxHp = Math.max(1, Math.round(unit.maxHp * minionMult * 100) / 100);
  unit.baseMaxHp = unit.maxHp;
  unit.hp = unit.maxHp;
  if (unit.atk > 0) unit.atk = Math.max(1, Math.round(unit.atk * minionMult * 100) / 100);

  if (sentinel) {
    unit._alienSentinelLane = lane;
    unit._alienSentinelCol = col;
    unit._alienSentinelResolveAt = battle.engine.time + ALIEN_SENTINEL_DELAY;
    unit._alienSentinelResolved = false;
  }

  battle.engine.units.push(unit);
  battle.engine.initUnitSpawnFade?.(unit);
  battle.engine.pushDeployEffect?.(lane, col, Math.max(1, Number(unit.craftQuality) || 1));
  battle.engine.pushLog?.(`【${battle.bossInfo.name}】召唤 ${card.name}`);
  battle.bossMinionCount += 1;
  battle.pushVisualEvent?.({
    kind: 'boss-summon',
    team: 'red',
    skillId: 0,
    effectKind: sentinel ? 'alien-abduct' : 'boss-summon',
    target: { lane, col },
    duration: sentinel ? ALIEN_SENTINEL_DELAY : 0.8,
  });
  return unit;
}

function spawnSentinelExtra(battle) {
  if (activeCardCount(battle, ALIEN_SENTINEL_CARD_ID) > 0) return null;
  const victim = battle.engine.units
    .filter((unit) =>
      unit?.alive
      && unit.team === 'player'
      && unit.pvpNeutral !== true
      && unit.bossCommanderOnly !== true
      && !unit.isMovable?.())
    .sort((a, b) => Number(a.uid) - Number(b.uid))[0];
  if (!victim) return null;
  return spawnUnit(
    battle,
    fixedCards(battle).get(ALIEN_SENTINEL_CARD_ID),
    Math.floor(victim.lane),
    Math.floor(victim.col),
    { sentinel: true },
  );
}

export function installBossSummonRules20260819() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  CoopBossBattle.prototype.getBossMinionInterval = function getBossMinionInterval() {
    return 20;
  };

  CoopBossBattle.prototype.getBossMinionBatchSize = function getBossMinionBatchSize() {
    return profileOf(this).batchSize;
  };

  CoopBossBattle.prototype.spawnBossMinion = function spawnBossMinionLatest() {
    const card = chooseNormalCard(this);
    const column = chooseBatchColumn(this, 1);
    if (!card || !column) return null;
    return spawnUnit(this, card, column.lanes[0], column.col);
  };

  CoopBossBattle.prototype.spawnBossMinionBatch = function spawnBossMinionBatch() {
    if (!this.bossUnit?.alive) return [];
    this.bossMinionWave = Math.max(0, Number(this.bossMinionWave) || 0) + 1;
    const count = this.getBossMinionBatchSize();
    const card = chooseNormalCard(this);
    const column = chooseBatchColumn(this, count);
    if (!card || !column) return [];

    // 每波是同一种卡的 3/5 张，同列展开；同种卡血量一致，不再跨卡种重排。
    const spawned = column.lanes
      .map((lane) => spawnUnit(this, card, lane, column.col))
      .filter(Boolean);
    const sentinel = spawnSentinelExtra(this);
    if (sentinel) spawned.push(sentinel);
    return spawned;
  };

  CoopBossBattle.prototype.tickBossMinions = function tickBossMinionsLatest(dt) {
    if (!this.bossUnit?.alive) return;
    const interval = this.getBossMinionInterval();
    this.bossMinionTimer += Math.max(0, Number(dt) || 0);
    while (this.bossMinionTimer + 1e-9 >= interval) {
      this.bossMinionTimer -= interval;
      this.spawnBossMinionBatch();
    }
  };
}

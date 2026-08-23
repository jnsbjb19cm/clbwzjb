import { CoopBossBattle } from './CoopBossBattle.js';

const { BattleUnit } = await import('../../src/battle/BattleUnit.js');

const PATCH_FLAG = Symbol.for('clbwzzz.bossSummonRules20260819');
const ENEMY_FRONT_SECOND_COL = 8;
const ENEMY_DEPLOY_MIN_COL = 7;
const ENEMY_DEPLOY_MAX_COL = 11;
const ALIEN_SENTINEL_CARD_ID = 38;
const ALIEN_SENTINEL_DELAY = 5;
const DANDELION_CARD_ID = 36;

const FIXED_HIGH_CARD_IDS = Object.freeze([36, 32, 54, 41, 43, 45, 64]);
const RANDOM_HIGH_CARD_IDS = Object.freeze([73, 46, 105, 100, 102]);
const LOW_CARD_IDS = Object.freeze([5, 28, 12, 16, 69, 3, 25, 27, 21]);
const BONUS_CARD_IDS = Object.freeze([35, 39, 51]);
const DEFENSE_CARD_IDS = new Set([5, 21, 27, 35]);
const SINGLE_COPY_CARD_IDS = new Set([39, 51]);

export const BOSS_MINION_CARD_IDS = Object.freeze([
  ...new Set([
    ...FIXED_HIGH_CARD_IDS,
    ...RANDOM_HIGH_CARD_IDS,
    ...LOW_CARD_IDS,
    ...BONUS_CARD_IDS,
    ALIEN_SENTINEL_CARD_ID,
  ]),
]);

const DEFAULT_ROSTER = Object.freeze({
  fixed: FIXED_HIGH_CARD_IDS,
  random: RANDOM_HIGH_CARD_IDS,
  low: LOW_CARD_IDS,
  bonus: BONUS_CARD_IDS,
});

const BOSS_ROSTERS = Object.freeze({
  boss_dot: {
    fixed: [36, 32, 43],
    random: [73, 46],
    low: [5, 28, 3, 25, 21],
    bonus: [35, 39],
  },
  boss_gravo: {
    fixed: [36, 41, 43, 64],
    random: [105, 100, 102],
    low: [27, 5, 12, 16, 69, 21],
    bonus: [35, 39],
  },
  boss_fire: {
    fixed: [36, 32, 45, 64],
    random: [105, 100, 102, 46],
    low: [16, 69, 12, 27, 3],
    bonus: [35, 51],
  },
  boss_forest: {
    fixed: [36, 32, 54, 41, 43],
    random: [73, 46, 100],
    low: [28, 3, 25, 21, 5],
    bonus: [35, 39, 51],
  },
  boss_ice: {
    fixed: [36, 54, 45, 64, 43],
    random: [46, 105, 102, 73],
    low: [28, 12, 69, 27, 21],
    bonus: [35, 51],
  },
});

const DIFFICULTY_SUMMON_PROFILE = Object.freeze({
  简单: { interval: 20, groupTypes: 2, craftQuality: 1, star: 0 },
  普通: { interval: 18, groupTypes: 3, craftQuality: 2, star: 1 },
  困难: { interval: 15, groupTypes: 4, craftQuality: 3, star: 2 },
});

function profileOf(battle) {
  return DIFFICULTY_SUMMON_PROFILE[battle.difficulty] ?? DIFFICULTY_SUMMON_PROFILE.简单;
}

function rosterOf(battle) {
  return BOSS_ROSTERS[battle.bossInfo?.id] ?? DEFAULT_ROSTER;
}

function activeCardCount(battle, cardId) {
  return battle.activeBossMinions().filter((unit) => Number(unit.cardId) === Number(cardId)).length;
}

function groupSizeOf(card) {
  const cardId = Number(card?.id);
  if (SINGLE_COPY_CARD_IDS.has(cardId)) return 1;
  if (cardId === 25 || cardId === 35) return 3;
  return Number(card?.quality) >= 4 ? 3 : 5;
}

function laneOrderFor(card, count) {
  if (Number(card?.id) === 25) return [1, 2, 3];
  if (count >= 5) return [0, 1, 2, 3, 4];
  if (count === 3) return [1, 2, 3];
  return [2];
}

function isDefenseCard(card) {
  return DEFENSE_CARD_IDS.has(Number(card?.id));
}

function preferredColumns(card) {
  if (isDefenseCard(card)) return [ENEMY_FRONT_SECOND_COL];
  // 固定攻击单位只在敌方后排落位，禁止占用靠近中场的第 5 列。
  if (Number(card?.moveSpeed) <= 0) return [10, 11, 9];
  return [9, 10, 11, 8, 7];
}

function freeLanesInColumn(battle, col, allowedLanes) {
  return allowedLanes.filter((lane) => !(battle.engine.getUnitsAt?.(lane, col) ?? []).some((unit) =>
    unit?.alive && unit.pvpNeutral !== true && unit.bossCommanderOnly !== true));
}

function chooseSpawnPlan(battle, pool, startIndex = 0, excludedCardIds = new Set()) {
  if (!Array.isArray(pool) || !pool.length) return null;
  for (let offset = 0; offset < pool.length; offset += 1) {
    const cardId = Number(pool[(startIndex + offset) % pool.length]);
    const card = battle.db?.getById?.(cardId);
    if (!card || cardId === ALIEN_SENTINEL_CARD_ID || excludedCardIds.has(cardId)) continue;
    if (Number(card.moveSpeed) <= 0 && activeCardCount(battle, cardId) > 0) continue;
    const count = groupSizeOf(card);
    const allowedLanes = laneOrderFor(card, count);
    for (const col of preferredColumns(card)) {
      if (col < ENEMY_DEPLOY_MIN_COL || col > ENEMY_DEPLOY_MAX_COL) continue;
      const freeLanes = freeLanesInColumn(battle, col, allowedLanes);
      if (freeLanes.length >= count) return { card, col, lanes: freeLanes.slice(0, count) };
    }
  }
  return null;
}

function effectiveMinionCap(battle) {
  const profile = profileOf(battle);
  const configured = Math.max(1, Math.floor(Number(battle.bossInfo?.minionCap) || 6));
  return Math.max(configured, profile.groupTypes * 10);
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

function spawnPlan(battle, plan) {
  if (!plan) return [];
  return plan.lanes.map((lane) => spawnUnit(battle, plan.card, lane, plan.col)).filter(Boolean);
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
    battle.db?.getById?.(ALIEN_SENTINEL_CARD_ID),
    Math.floor(victim.lane),
    Math.floor(victim.col),
    { sentinel: true },
  );
}

function wavePools(battle, wave) {
  const roster = rosterOf(battle);
  const groupTypes = profileOf(battle).groupTypes;
  const fixedStart = wave === 1 ? roster.fixed.indexOf(DANDELION_CARD_ID) : wave - 1;
  const defensePool = [...roster.low, ...roster.bonus]
    .filter((cardId) => DEFENSE_CARD_IDS.has(Number(cardId)));
  const plans = [
    [defensePool, wave - 1],
    [roster.fixed, Math.max(0, fixedStart)],
  ];
  if (groupTypes >= 3) plans.push([wave % 2 === 1 ? roster.random : roster.low, wave - 1]);
  if (groupTypes >= 4) plans.push([wave % 2 === 1 ? roster.low : roster.bonus, wave - 1]);
  return plans.slice(0, groupTypes);
}

function fallbackPoolOf(battle) {
  const roster = rosterOf(battle);
  return [
    ...roster.low.filter((cardId) => DEFENSE_CARD_IDS.has(Number(cardId))),
    ...roster.bonus.filter((cardId) => DEFENSE_CARD_IDS.has(Number(cardId))),
    ...roster.fixed,
    ...roster.low,
    ...roster.random,
    ...roster.bonus,
    ...BOSS_MINION_CARD_IDS,
  ];
}

export function installBossSummonRules20260819() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  CoopBossBattle.prototype.getBossMinionInterval = function getBossMinionInterval() {
    return profileOf(this).interval;
  };

  CoopBossBattle.prototype.getBossMinionBatchSize = function getBossMinionBatchSize() {
    return profileOf(this).groupTypes;
  };

  CoopBossBattle.prototype.spawnBossMinion = function spawnBossMinionLatest() {
    const roster = rosterOf(this);
    const plan = chooseSpawnPlan(this, roster.low, this.bossMinionCount);
    return plan ? spawnUnit(this, plan.card, plan.lanes[0], plan.col) : null;
  };

  CoopBossBattle.prototype.spawnBossMinionBatch = function spawnBossMinionBatch() {
    if (!this.bossUnit?.alive) return [];
    this.bossMinionWave = Math.max(0, Number(this.bossMinionWave) || 0) + 1;
    const spawned = [];
    const usedCardIds = new Set();
    let spawnedGroups = 0;
    for (const [pool, startIndex] of wavePools(this, this.bossMinionWave)) {
      const plan = chooseSpawnPlan(this, pool, startIndex, usedCardIds);
      const group = spawnPlan(this, plan);
      if (!group.length) continue;
      spawned.push(...group);
      usedCardIds.add(Number(plan.card.id));
      spawnedGroups += 1;
    }

    // A blocked/duplicate planned group must not silently shrink the wave. Keep
    // searching the complete roster until the configured number of card types
    // has spawned, while retaining the same-column and occupancy rules above.
    const targetGroups = this.getBossMinionBatchSize();
    const fallbackPool = fallbackPoolOf(this);
    for (let offset = 0; spawnedGroups < targetGroups && offset < fallbackPool.length; offset += 1) {
      const plan = chooseSpawnPlan(this, fallbackPool, offset, usedCardIds);
      const group = spawnPlan(this, plan);
      if (!group.length) continue;
      spawned.push(...group);
      usedCardIds.add(Number(plan.card.id));
      spawnedGroups += 1;
    }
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

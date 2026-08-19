import { CoopBossBattle } from './CoopBossBattle.js';

const { BattleUnit } = await import('../../src/battle/BattleUnit.js');

const PATCH_FLAG = Symbol.for('clbwzzz.bossSummonRules20260819');
const ENEMY_DEPLOY_MIN_COL = 7;
const ENEMY_DEPLOY_MAX_COL = 11;

const DIFFICULTY_SUMMON_PROFILE = {
  简单: { batchSize: 3, intervalFactor: 1.0, craftQuality: 1, star: 0 },
  普通: { batchSize: 3, intervalFactor: 0.8, craftQuality: 2, star: 1 },
  困难: { batchSize: 5, intervalFactor: 0.65, craftQuality: 3, star: 2 },
};

function profileOf(battle) {
  return DIFFICULTY_SUMMON_PROFILE[battle.difficulty]
    ?? DIFFICULTY_SUMMON_PROFILE.简单;
}

function deployableCards(battle) {
  return (battle.db?.cards ?? [])
    .filter((card) =>
      card
      && Number.isInteger(Number(card.id))
      && Number(card.id) > 0
      && Number(card.id) !== Number(battle.bossInfo?.cardId)
      && !card.isActiveSkill?.()
      && Number(card.type) !== 4)
    .sort((a, b) => Number(a.id) - Number(b.id));
}

function expandedPool(battle, { immobileOnly = false } = {}) {
  const oldIds = Array.isArray(battle.bossInfo?.minionCardIds)
    ? battle.bossInfo.minionCardIds.map(Number).filter((id) => Number.isInteger(id) && id > 0)
    : [];
  const all = deployableCards(battle)
    .filter((card) => !immobileOnly || Number(card.moveSpeed) <= 0);
  const byId = new Map(all.map((card) => [Number(card.id), card]));

  const ordered = [];
  const seen = new Set();
  for (const id of oldIds) {
    const card = byId.get(id);
    if (!card || seen.has(id)) continue;
    seen.add(id);
    ordered.push(card);
  }
  for (const card of all) {
    const id = Number(card.id);
    if (seen.has(id)) continue;
    seen.add(id);
    ordered.push(card);
  }
  return ordered;
}

function effectiveMinionCap(battle) {
  const profile = profileOf(battle);
  const configured = Math.max(1, Math.floor(Number(battle.bossInfo?.minionCap) || 6));
  // 旧 cap=6 是“一次1个”时代的值；批量召唤至少要容纳三个完整批次和里程碑补卡。
  return Math.max(configured, profile.batchSize * 3 + 2);
}

function enemySpawnCells(battle) {
  const configured = Math.round(Number(battle.bossInfo?.minionSpawnCol ?? 10));
  const preferred = Math.max(ENEMY_DEPLOY_MIN_COL, Math.min(ENEMY_DEPLOY_MAX_COL, configured));
  const columns = Array.from(
    { length: ENEMY_DEPLOY_MAX_COL - ENEMY_DEPLOY_MIN_COL + 1 },
    (_, index) => ENEMY_DEPLOY_MIN_COL + index,
  ).sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred) || b - a);

  const cells = [];
  for (const col of columns) {
    for (let lane = 0; lane < 5; lane += 1) cells.push({ lane, col });
  }
  return cells;
}

function cellIsFreeForBossSummon(battle, lane, col) {
  return !(battle.engine.getUnitsAt?.(lane, col) ?? []).some((unit) =>
    unit?.alive && unit.pvpNeutral !== true,
  );
}

function pickBossSpawnCell(battle) {
  const cells = enemySpawnCells(battle);
  if (!cells.length) return null;
  const start = Math.max(0, Math.floor(Number(battle.bossMinionSpawnCursor) || 0)) % cells.length;
  for (let offset = 0; offset < cells.length; offset += 1) {
    const index = (start + offset) % cells.length;
    const cell = cells[index];
    if (!cellIsFreeForBossSummon(battle, cell.lane, cell.col)) continue;
    battle.bossMinionSpawnCursor = (index + 1) % cells.length;
    return cell;
  }
  return null;
}

function spawnOne(battle, { immobileOnly = false } = {}) {
  if (!battle.bossUnit?.alive) return null;
  if (battle.activeBossMinions().length >= effectiveMinionCap(battle)) return null;

  const pool = expandedPool(battle, { immobileOnly });
  if (!pool.length) return null;
  const profile = profileOf(battle);
  const poolOffset = immobileOnly ? (battle.bossMinionWave ?? 0) : battle.bossMinionCount;
  const card = pool[Math.max(0, Number(poolOffset) || 0) % pool.length];
  const spawnCell = pickBossSpawnCell(battle);
  if (!spawnCell) {
    battle.engine.pushLog?.(`【${battle.bossInfo.name}】召唤区域已满，本次不再叠放单位`);
    return null;
  }
  const { lane, col } = spawnCell;
  const unit = new BattleUnit({
    card,
    lane,
    col,
    team: 'enemy',
    instance: {
      craftQuality: profile.craftQuality,
      strengthLv: profile.star,
      star: profile.star,
    },
  });
  unit.uid = ++battle.uidSeq;
  unit.pvpBossMinion = true;
  unit.pvpOwnerUserId = null;

  // 保留原有难度数值倍率，同时让品质/星级也真实参与 BattleUnit 的属性构建。
  const minionMult = 1 + Math.max(0, battle.difficultyMult - 1) * 0.5;
  unit.maxHp = Math.max(1, Math.round(unit.maxHp * minionMult * 100) / 100);
  unit.baseMaxHp = unit.maxHp;
  unit.hp = unit.maxHp;
  if (unit.atk > 0) unit.atk = Math.max(1, Math.round(unit.atk * minionMult * 100) / 100);

  battle.engine.units.push(unit);
  battle.engine.initUnitSpawnFade?.(unit);
  battle.engine.pushDeployEffect?.(lane, col, Math.max(1, Number(unit.craftQuality) || 1));
  battle.engine.pushLog?.(`【${battle.bossInfo.name}】召唤 ${card.name}`);
  battle.bossMinionCount += 1;
  battle.pushVisualEvent?.({
    kind: 'boss-summon',
    team: 'red',
    skillId: 0,
    effectKind: 'boss-summon',
    target: { lane, col },
    duration: 0.8,
  });
  return unit;
}

export function installBossSummonRules20260819() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  CoopBossBattle.prototype.getBossMinionInterval = function getBossMinionInterval() {
    const base = Math.max(3, Number(this.bossInfo?.minionInterval) || 8);
    return Math.max(2.25, base * profileOf(this).intervalFactor);
  };

  CoopBossBattle.prototype.getBossMinionBatchSize = function getBossMinionBatchSize() {
    return profileOf(this).batchSize;
  };

  CoopBossBattle.prototype.spawnBossMinion = function spawnBossMinionLatest(options = {}) {
    return spawnOne(this, options);
  };

  CoopBossBattle.prototype.spawnBossMinionBatch = function spawnBossMinionBatch() {
    if (!this.bossUnit?.alive) return [];
    this.bossMinionWave = Math.max(0, Number(this.bossMinionWave) || 0) + 1;
    const spawned = [];
    const count = this.getBossMinionBatchSize();
    for (let index = 0; index < count; index += 1) {
      const unit = spawnOne(this);
      if (!unit) break;
      spawned.push(unit);
    }

    // 每第三个 BOSS 召唤波次额外补一张不可移动卡，不替代常规3/5个批次。
    if (this.bossMinionWave % 3 === 0) {
      const supplement = spawnOne(this, { immobileOnly: true });
      if (supplement) spawned.push(supplement);
    }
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

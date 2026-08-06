import { BattleUnit } from '../../src/battle/BattleUnit.js';
import { getAttackPattern, getCardTraits } from '../../src/core/CardTraitRegistry.js';
import { getSkillAnimationDuration } from '../../src/battle/SkillAnimationConfig.js';
import { PvpBattle } from './PvpBattle.js';

const PATCH_FLAG = Symbol.for('clbwzzz.pvpCombatPolishFinal');
const LANES = 5;
const COLS = 12;
const NEUTRAL_ICE_CARD_ID = 1000;
const BLUE_STATIC_COLS = new Set([0, 1, 2, 3, 4]);
const BLUE_MOVABLE_COLS = new Set([0, 1, 2]);
const RED_STATIC_COLS = new Set([7, 8, 9, 10, 11]);
const RED_MOVABLE_COLS = new Set([9, 10, 11]);

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function normalizeInstance(payload = {}) {
  const craftQuality = Math.max(1, Math.min(5, Math.round(Number(payload.craftQuality) || 1)));
  const strengthLv = Math.max(0, Math.min(6, Math.round(Number(payload.strengthLv ?? payload.star) || 0)));
  return { craftQuality, strengthLv, star: strengthLv };
}

function swapBattleTeam(team) {
  if (team === 'player') return 'enemy';
  if (team === 'enemy') return 'player';
  return team;
}

function placementColumns(team, movable) {
  if (team === 'red') return movable ? RED_MOVABLE_COLS : RED_STATIC_COLS;
  return movable ? BLUE_MOVABLE_COLS : BLUE_STATIC_COLS;
}

function resolveAnimState(battle, unit) {
  const now = battle.engine.time;
  if (!unit.alive) return 'death';
  if (unit.pvpNeutral) return 'default';
  if (unit._forcedAnimState && now < Number(unit._forcedAnimUntil || 0)) return unit._forcedAnimState;
  if (unit.stunnedUntil && now < unit.stunnedUntil) return 'stun';
  if (unit.frozenUntil && now < unit.frozenUntil) return 'frozen';
  if (unit._burrowTargetCol != null) return 'underMoving';
  if (unit.attackingBase || (unit._attackAnimUntil && now < unit._attackAnimUntil)) return 'attacking';
  if (unit._jumpUntil && now < unit._jumpUntil) return 'jump';
  if (unit.isFlying?.()) return 'flying';
  if (unit.isMovable?.()) {
    const previous = Number(unit._prevRenderX ?? unit.col);
    if (Math.abs(Number(unit.col) - previous) > 0.00001) return 'moving';
  }
  return 'default';
}

function activeAnimUntil(battle, unit, state) {
  const now = battle.engine.time;
  if (state === 'attacking') return Math.max(now, Number(unit._attackAnimUntil || now));
  if (state === 'jump') return Math.max(now, Number(unit._jumpUntil || now));
  if (state === 'stun') return Math.max(now, Number(unit.stunnedUntil || now));
  if (state === 'frozen') return Math.max(now, Number(unit.frozenUntil || now));
  if (unit._forcedAnimState === state) return Math.max(now, Number(unit._forcedAnimUntil || now));
  return now + 0.18;
}

function ensureNeutralIce(battle) {
  if (battle.__pvpNeutralIceReady) return;
  const card = battle.db?.getById?.(NEUTRAL_ICE_CARD_ID);
  if (!card) throw new Error('PVP中立冰山卡牌1000不存在');

  for (let lane = 0; lane < LANES; lane += 1) {
    for (const col of [5, 6]) {
      const existing = battle.engine.units.find(
        (unit) => unit.alive && unit.pvpNeutral && unit.lane === lane && Math.round(unit.col) === col,
      );
      if (existing) continue;
      const unit = new BattleUnit({ card, lane, col, team: 'neutral' });
      unit.uid = ++battle.uidSeq;
      unit.pvpNeutral = true;
      unit.pvpOwnerUserId = null;
      unit.atk = 0;
      unit.moveSpeed = 0;
      unit.atkSpeed = 0;
      unit.atkTimer = 99;
      unit.renderX = col;
      unit.renderY = lane;
      unit._prevRenderX = col;
      battle.engine.units.push(unit);
    }
  }
  battle.__pvpNeutralIceReady = true;
}

function ensureEventState(battle) {
  battle.__pvpVisualEvents ??= [];
  battle.__pvpVisualEventSeq ??= 0;
  battle.__pvpSnapshotTrack ??= new Map();
}

function pushSkillVisualEvent(battle, userId, castResult) {
  ensureEventState(battle);
  const event = {
    id: ++battle.__pvpVisualEventSeq,
    kind: 'skill',
    userId: Number(userId),
    team: castResult.team,
    skillId: Number(castResult.skillId),
    effectKind: castResult.effectKind ?? null,
    target: castResult.target ? { ...castResult.target } : null,
    startedAt: round2(battle.engine.time),
    duration: round2(getSkillAnimationDuration(castResult.skillId, 0.9)),
    direction: castResult.team === 'red' ? -1 : 1,
  };
  battle.__pvpVisualEvents.push(event);
  if (battle.__pvpVisualEvents.length > 48) {
    battle.__pvpVisualEvents.splice(0, battle.__pvpVisualEvents.length - 48);
  }
  return event;
}

function decorateSnapshot(battle, snapshot) {
  ensureEventState(battle);
  const now = Number(battle.engine.time) || 0;
  const previousTrack = battle.__pvpSnapshotTrack;
  const nextTrack = new Map();
  const engineByUid = new Map(battle.engine.units.map((unit) => [Number(unit.uid), unit]));

  for (const data of snapshot.units ?? []) {
    const unit = engineByUid.get(Number(data.uid));
    const previous = previousTrack.get(Number(data.uid));
    const dt = previous ? Math.max(0.001, now - previous.t) : 0;
    data.velocityCol = dt > 0 ? round2((Number(data.col) - previous.col) / dt) : 0;
    data.velocityLane = dt > 0 ? round2((Number(data.lane) - previous.lane) / dt) : 0;
    data.neutral = Boolean(unit?.pvpNeutral || data.team === 'neutral');
    data.animState = unit ? resolveAnimState(battle, unit) : (data.state || 'default');
    data.animUntil = unit ? round2(activeAnimUntil(battle, unit, data.animState)) : now;
    data.attackToken = unit ? Math.round(Number(unit._attackAnimUntil || 0) * 1000) : 0;
    data.jumpToken = unit ? Math.round(Number(unit._jumpUntil || 0) * 1000) : 0;
    data.forcedToken = unit ? Math.round(Number(unit._forcedAnimUntil || 0) * 1000) : 0;
    data.burrowTargetCol = unit?._burrowTargetCol ?? null;
    data.attackPattern = getAttackPattern(data.cardId) ?? null;
    data.traits = getCardTraits(data.cardId);
    nextTrack.set(Number(data.uid), {
      t: now,
      col: Number(data.col),
      lane: Number(data.lane),
    });
  }

  battle.__pvpSnapshotTrack = nextTrack;
  snapshot.players = [
    ...battle.teamBlue.map((member) => ({ ...member, team: 'blue' })),
    ...battle.teamRed.map((member) => ({ ...member, team: 'red' })),
  ].map((member) => ({
    userId: Number(member.userId),
    nickname: member.nickname || '玩家',
    team: member.team,
  }));
  snapshot.neutralIce = { cardId: NEUTRAL_ICE_CARD_ID, columns: [5, 6], lanes: LANES };
  snapshot.visualEvents = battle.__pvpVisualEvents.filter(
    (event) => now - Number(event.startedAt || 0) <= Math.max(5, Number(event.duration || 0) + 1),
  );
  snapshot.specialAuditVersion = 'pvp-specials-v4';
  return snapshot;
}

export function installPvpCombatPolishFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousWithTeamPerspective = PvpBattle.prototype.withTeamPerspective;
  PvpBattle.prototype.withTeamPerspective = function safeTeamPerspective(team, callback) {
    if (team === 'blue') return callback();
    if (team !== 'red') return previousWithTeamPerspective.call(this, team, callback);
    const engine = this.engine;
    for (const unit of engine.units) unit.team = swapBattleTeam(unit.team);

    const blueHp = engine.heroHp;
    const redHp = engine.enemyHeroHp;
    const blueMaxHp = engine.heroMaxHp;
    const redMaxHp = engine.enemyHeroMaxHp;
    engine.heroHp = redHp;
    engine.enemyHeroHp = blueHp;
    engine.heroMaxHp = redMaxHp;
    engine.enemyHeroMaxHp = blueMaxHp;

    try {
      return callback();
    } finally {
      const nextRedHp = engine.heroHp;
      const nextBlueHp = engine.enemyHeroHp;
      const nextRedMaxHp = engine.heroMaxHp;
      const nextBlueMaxHp = engine.enemyHeroMaxHp;
      engine.heroHp = nextBlueHp;
      engine.enemyHeroHp = nextRedHp;
      engine.heroMaxHp = nextBlueMaxHp;
      engine.enemyHeroMaxHp = nextRedMaxHp;
      for (const unit of engine.units) unit.team = swapBattleTeam(unit.team);
    }
  };

  const previousTick = PvpBattle.prototype.tick;
  PvpBattle.prototype.tick = function tickWithNeutralIce(dt) {
    ensureNeutralIce(this);
    return previousTick.call(this, dt);
  };

  const previousSnapshot = PvpBattle.prototype.snapshot;
  PvpBattle.prototype.snapshot = function snapshotWithCombatMetadata() {
    ensureNeutralIce(this);
    return decorateSnapshot(this, previousSnapshot.call(this));
  };

  const previousPublicUnit = PvpBattle.prototype.publicUnit;
  PvpBattle.prototype.publicUnit = function publicUnitWithAnimation(unit) {
    const base = previousPublicUnit.call(this, unit);
    const animState = resolveAnimState(this, unit);
    return {
      ...base,
      team: unit.team,
      neutral: Boolean(unit.pvpNeutral || unit.team === 'neutral'),
      animState,
      animUntil: round2(activeAnimUntil(this, unit, animState)),
      attackToken: Math.round(Number(unit._attackAnimUntil || 0) * 1000),
      jumpToken: Math.round(Number(unit._jumpUntil || 0) * 1000),
      forcedToken: Math.round(Number(unit._forcedAnimUntil || 0) * 1000),
      burrowTargetCol: unit._burrowTargetCol ?? null,
      moveSpeed: Number(unit.moveSpeed) || 0,
      viewType: Number(unit.viewType) || 0,
      atkStyle: Number(unit.atkStyle) || 0,
    };
  };

  PvpBattle.prototype.deploy = function deployWithOriginalPvpRules(userId, payload = {}) {
    ensureNeutralIce(this);
    if (this.status !== 'playing') throw new Error('战斗已结束');
    const team = this.teamOf(userId);
    if (!team) throw new Error('你不是本房间玩家');

    const lane = Math.floor(Number(payload.lane));
    const col = Math.floor(Number(payload.col));
    if (lane < 0 || lane >= LANES || col < 0 || col >= COLS) throw new Error('放置位置无效');

    const card = this.db.getById(Number(payload.cardId));
    if (!card || card.isActiveSkill?.() || Number(card.type) === 4) {
      throw new Error('卡牌不存在或不能直接部署');
    }

    const movable = Number(card.moveSpeed) > 0;
    if (!placementColumns(team, movable).has(col)) {
      throw new Error(movable
        ? '可移动卡牌只能放在己方靠基地3列'
        : '不可移动卡牌只能放在己方5列');
    }

    const side = team === 'red' ? 'enemy' : 'player';
    const occupants = this.engine.getUnitsAt(lane, col).filter((unit) => unit.alive);
    if (occupants.some((unit) => unit.pvpNeutral || unit.team === 'neutral' || unit.team !== side)) {
      throw new Error('该格被中立障碍或敌方单位占用');
    }
    if (movable) {
      if (occupants.some((unit) => unit.isMovable?.())) {
        throw new Error('该格已有可移动单位');
      }
      // 原版规则：可移动单位允许与己方不可移动单位同格。
    } else if (occupants.length > 0) {
      throw new Error('该格已有单位，不可移动卡牌不能叠放');
    }

    const resource = this.resourcesOf(userId);
    const cost = this.deployCost(card);
    if (resource.sun < cost.sun || resource.food < cost.food) {
      const name = cost.food > 0 ? '食物' : '阳光';
      const amount = cost.food > 0 ? cost.food : cost.sun;
      throw new Error(`${name}不足（需要 ${amount}）`);
    }

    resource.sun -= cost.sun;
    resource.food -= cost.food;
    const instance = normalizeInstance(payload);
    const unit = new BattleUnit({ card, lane, col, team: side, instance });
    unit.uid = ++this.uidSeq;
    unit.pvpOwnerUserId = Number(userId);
    this.engine.initUnitSpawnFade(unit);
    this.engine.units.push(unit);
    this.engine.pushDeployEffect?.(lane, col, unit.craftQuality);
    this.engine.pushLog(`【${card.name}】部署 → 第${lane + 1}路 ${col}列（${team}）`);

    return {
      unit: this.publicUnit(unit),
      resources: this.publicResources(userId),
    };
  };

  const previousCastSkill = PvpBattle.prototype.castSkill;
  PvpBattle.prototype.castSkill = function castSkillWithDirectionEvent(userId, payload = {}) {
    const result = previousCastSkill.call(this, userId, payload);
    const pending = this.skillStateOf(userId).pending.at(-1);
    result.effectKind = pending?.effect?.kind ?? null;
    const event = pushSkillVisualEvent(this, userId, result);
    Object.assign(result, {
      id: event.id,
      startedAt: event.startedAt,
      duration: event.duration,
      direction: event.direction,
    });
    return result;
  };
}

import {
  COLS,
  ENEMY_BASE_FRAC,
  ENEMY_MOVABLE_MIN_COL,
  HAND_SLOT_COUNT,
  LANES,
  ENEMY_PLACE_MAX,
  ENEMY_PLACE_MIN,
  MAX_RESOURCE,
  PLAYER_BASE_FRAC,
  PLAYER_MOVABLE_MAX_COL,
  PLAYER_PLACE_MAX,
  PLAYER_PLACE_MIN,
  RESOURCE_REGEN,
  RESOURCE_REGEN_INTERVAL,
  RESOURCE_START,
  STARTER_DECK,
  TICK_INTERVAL,
  TRAINING_ENEMY_BASE_HP,
  TRAINING_PLAYER_BASE_HP,
  TRAINING_RESOURCE,
  calcHeroHp,
  canPlayerPlaceCol,
  canUnitHitBase,
  getAttackCooldown,
  getMoveColPerSec,
  getProjectileHitFrac,

  roundBattleAmount,
  usesFoodCost,
} from './BattleConfig.js';
import { audio } from '../core/AudioManager.js';
import { formatCraftCardName } from '../core/constants.js';
import { BattleSkillSystem } from '../systems/BattleSkillSystem.js';
import {
  HERO_MP_REGEN,
  HERO_MP_REGEN_INTERVAL,
  HERO_MP_START,
} from '../core/SkillRegistry.js';
import { BattleUnit } from './BattleUnit.js';
import { Projectile, resolveProjectileHit } from './Projectile.js';
import { unitAnimPlayer } from './UnitAnimPlayer.js';
import { WaveManager } from './WaveManager.js';

export class BattleEngine {
  constructor(
    db,
    stageId = 1,
    deckSlotIndices = [],
    cardInventory = null,
    { skillLoadout = [], heroMpMax = HERO_MP_START, trainingMode = false } = {},
  ) {
    this.db = db;
    this.cardInventory = cardInventory;
    this.skillLoadout = skillLoadout;
    this.trainingMode = trainingMode;
    this.heroMpMax = heroMpMax;
    this.heroMp = heroMpMax;
    this.mpTimer = 0;
    this.activeFields = [];
    this.skillTargetError = '';
    this.stage = db.stages.find((s) => s.stage_id === stageId) ?? db.stages[0];
    if (trainingMode) {
      this.heroMaxHp = TRAINING_PLAYER_BASE_HP;
      this.heroHp = TRAINING_PLAYER_BASE_HP;
      this.enemyHeroMaxHp = TRAINING_ENEMY_BASE_HP;
      this.enemyHeroHp = TRAINING_ENEMY_BASE_HP;
      this.sunlight = TRAINING_RESOURCE;
      this.food = TRAINING_RESOURCE;
    } else {
      this.heroMaxHp = calcHeroHp(this.stage.hp);
      this.heroHp = this.heroMaxHp;
      this.enemyHeroMaxHp = this.heroMaxHp;
      this.enemyHeroHp = this.enemyHeroMaxHp;
      this.sunlight = RESOURCE_START;
      this.food = RESOURCE_START;
    }
    this.resourceTimer = 0;
    this.tickAcc = 0;
    this.battleTick = 0;
    this.units = [];
    this.projectiles = [];
    this.floats = [];
    this.deployEffects = [];
    this.skillFx = [];
    // 兼容既有动画回归与调试接口；两者始终指向同一特效队列。
    this.skillEffects = this.skillFx;
    this.impactFx = [];
    this.bumpFx = [];
    this.deck = this.buildDeck(deckSlotIndices);
    this.selectedHandIndex = null;
    this.placingActive = false;
    this.cooldowns = this.deck.map(() => 0);
    this.wave = new WaveManager(this.stage, db, { trainingMode });
    this.status = 'playing';
    this.time = 0;
    this.log = [];
    this.waveNumber = 0;
    this.totalWaves = this.wave.totalWaves;
    this.lastDeployError = '';
    this.skills = new BattleSkillSystem(this, db);
    if (trainingMode) {
      this.pushLog('训练场：无限资源 · 无敌军 · 敌方基地极高血量');
      this.pushLog('操作：自由部署测试 · 技能键 Q/W/E/R/T/Y');
    } else {
      this.pushLog(`开始：${this.stage.stage_name}`);
      this.pushLog('操作：选卡放置 · 技能键 Q/W/E/R/T/Y 或点「技能」');
    }
  }

  buildDeck(deckSlotIndices) {
    const bagSlots = this.cardInventory?.getSlots() ?? [];
    const indices =
      Array.isArray(deckSlotIndices) && deckSlotIndices.length
        ? deckSlotIndices
        : STARTER_DECK.map((id) => this.cardInventory?.findFirstInstance(id)?.index).filter(
            (i) => i != null && i >= 0,
          );

    const entries = [];
    const used = new Set();
    for (const bagIndex of indices) {
      if (used.has(bagIndex)) continue;
      const slot = bagSlots[bagIndex];
      if (!slot) continue;
      const card = this.db.getById(slot.cardId);
      if (!card) continue;
      used.add(bagIndex);
      entries.push({ bagIndex, card, instance: slot });
      if (entries.length >= HAND_SLOT_COUNT) break;
    }

    if (!entries.length) {
      for (const id of STARTER_DECK) {
        const card = this.db.getById(id);
        if (card) entries.push({ bagIndex: -1, card, instance: null });
        if (entries.length >= HAND_SLOT_COUNT) break;
      }
    }
    return entries;
  }

  get selectedEntry() {
    return this.selectedHandIndex != null ? (this.deck[this.selectedHandIndex] ?? null) : null;
  }

  get selectedCard() {
    return this.selectedEntry?.card ?? null;
  }

  /** 手牌、场上单位、本关敌军等 — 战斗 Canvas 需预载的立绘 res */
  getBattleSpriteRes() {
    const set = new Set();
    for (const { card } of this.deck) {
      if (card?.spriteRes != null) set.add(String(card.spriteRes));
    }
    for (const unit of this.units) {
      if (unit.res != null) set.add(String(unit.res));
    }
    const boss = this.db.getById(this.stage.enemy_res);
    if (boss?.spriteRes != null) set.add(String(boss.spriteRes));
    return set;
  }

  getUnitsAt(lane, col) {
    const gridCol = Math.max(0, Math.min(COLS - 1, Math.round(col)));
    return this.units.filter(
      (u) => u.alive && u.lane === lane && this.getUnitGridCol(u) === gridCol,
    );
  }

  getUnitGridCol(unit) {
    return Math.max(0, Math.min(COLS - 1, Math.round(unit.col)));
  }

  isValidEnemyTarget(attacker, enemy) {
    if (enemy.team === attacker.team || !enemy.alive) return false;
    if (enemy.isLowTarget()) return false;
    return true;
  }

  getEnemiesInLane(unit, lane) {
    const dir = unit.team === 'player' ? 1 : -1;
    const gridCol = this.getUnitGridCol(unit);
    const found = [];

    const add = (u, dist) => {
      if (!found.some((e) => e.unit.uid === u.uid)) found.push({ unit: u, dist });
    };

    for (const u of this.getUnitsAt(lane, gridCol)) {
      if (this.isValidEnemyTarget(unit, u)) add(u, 0);
    }

    for (let d = 1; d <= unit.range; d++) {
      const tc = gridCol + dir * d;
      if (tc < 0 || tc >= COLS) break;
      for (const u of this.getUnitsAt(lane, tc)) {
        if (this.isValidEnemyTarget(unit, u)) add(u, d);
      }
    }

    return found;
  }

  pickPriorityTarget(attacker, entries) {
    if (!entries.length) return null;
    const sorted = [...entries].sort((a, b) => {
      // 最前方目标优先（dist 最小 = 离攻击者最近的前排）
      if (a.dist !== b.dist) return a.dist - b.dist;
      const aMov = a.unit.isMovable() ? 1 : 0;
      const bMov = b.unit.isMovable() ? 1 : 0;
      if (aMov !== bMov) return aMov - bMov;
      if (b.unit.maxHp !== a.unit.maxHp) return b.unit.maxHp - a.unit.maxHp;
      return a.unit.uid - b.unit.uid;
    });
    return sorted[0].unit;
  }

  /** 地刺/陷阱不挡路；普通敌方单位挡路 */
  blocksMovement(blocker, mover) {
    return blocker.alive && blocker.team !== mover.team && !blocker.isLowTarget();
  }

  hasBlockingEnemyInCell(unit, gridCol) {
    return this.getUnitsAt(unit.lane, gridCol).some((u) => this.blocksMovement(u, unit));
  }

  getMoveDir(unit) {
    return unit.team === 'player' ? 1 : -1;
  }

  /** 基地前沿格：同格仍有敌人时不可前进/进入攻基地态 */
  hasBaseLaneBlocker(unit) {
    const gridCol = this.getUnitGridCol(unit);
    const atEnemyBaseCol = unit.team === 'enemy' && gridCol === 0;
    const atPlayerBaseCol = unit.team === 'player' && gridCol === COLS - 1;
    if (!atEnemyBaseCol && !atPlayerBaseCol) return false;
    return this.hasBlockingEnemyInCell(unit, gridCol);
  }

  getAuraBonus(unit) {
    let bonus = 0;
    for (const u of this.units) {
      if (!u.alive || u.team !== unit.team) continue;
      if (u.cardId === 19) {
        const dr = Math.abs(u.lane - unit.lane);
        const dc = Math.abs(u.col - unit.col);
        if (dr <= 1 && dc <= 1) bonus += 4;
      }
    }
    return bonus;
  }

  canDeploy(lane, col, handIndex = this.selectedHandIndex, { silent = false } = {}) {
    if (!silent) this.lastDeployError = '';
    if (this.status !== 'playing') {
      if (!silent) this.lastDeployError = '战斗已结束';
      return false;
    }
    const entry = this.deck[handIndex];
    const card = entry?.card;
    if (!card) return false;

    const isMovable = card.moveSpeed > 0;
    if (!canPlayerPlaceCol(col, isMovable)) {
      if (!silent) {
        this.lastDeployError = isMovable
          ? '可移动单位只能放在靠我方 3 列'
          : '只能放在我方 1-5 列';
      }
      return false;
    }

    const cellUnits = this.getUnitsAt(lane, col);
    const blocking = cellUnits.filter(
      (u) => u.team === 'player' && u.alive && !u.isMovable?.(),
    );
    if (blocking.length > 0 && !isMovable) {
      if (!silent) this.lastDeployError = '该格已有单位，不可移动卡牌不能叠放';
      return false;
    }

    if (!this.trainingMode) {
      const cost = this.getDeployCost(card);
      if (this.sunlight < cost.sun || this.food < cost.food) {
        if (!silent) this.lastDeployError = '资源不足';
        return false;
      }
      if ((this.cooldowns[handIndex] ?? 0) > 0) {
        if (!silent) this.lastDeployError = '卡牌冷却中';
        return false;
      }
    }
    return true;
  }

  getDeployCost(card) {
    if (usesFoodCost(card)) return { sun: 0, food: card.cost };
    return { sun: card.cost, food: 0 };
  }

  async deploy(lane, col, handIndex = this.selectedHandIndex) {
    if (!this.canDeploy(lane, col, handIndex)) return false;
    const entry = this.deck[handIndex];
    const card = entry.card;
    const instance =
      entry.instance ??
      (entry.bagIndex >= 0 ? this.cardInventory?.getSlots()[entry.bagIndex] : null) ??
      this.cardInventory?.findFirstInstance(card.id)?.slot ??
      null;
    if (!this.trainingMode) {
      const cost = this.getDeployCost(card);
      this.sunlight -= cost.sun;
      this.food -= cost.food;
    }
    const unit = new BattleUnit({ card, lane, col, team: 'player', instance });
    if (!this.trainingMode) {
      // 部署冷却 = 单位实际冷却（card.json 已烘焙砍半值，含星级缩减，下限 6s）
      this.cooldowns[handIndex] = unit.cardCooldown;
    }
    unitAnimPlayer.resetClock(unit);
    this.initUnitSpawnFade(unit);
    this.units.push(unit);
    this.pushDeployEffect(lane, col, unit.craftQuality);
    const label = instance
      ? formatCraftCardName(instance.craftQuality, card.name)
      : card.name;
    this.pushLog(`部署【${label}】→ 第${lane + 1}路 ${col}列`);
    audio.playSummon(card.id);
    return true;
  }

  spawnEnemy(wave) {
    const card = wave.card;
    if (!card) return;
    if (wave.isWaveStart && !wave.isBoss) {
      this.pushLog(`⚠️ 第 ${wave.waveIndex} 波敌军来袭！`);
    }
    const count = wave.count ?? 1;
    for (let i = 0; i < count; i++) {
      const lane = wave.lane != null && count === 1 ? wave.lane : Math.floor(Math.random() * 5);
      this.placeEnemyUnit(card, lane, wave.isBoss);
    }
  }

  placeEnemyUnit(card, lane, isBoss = false) {
    const isMovable = card.moveSpeed > 0;
    for (let c = ENEMY_PLACE_MAX; c >= ENEMY_PLACE_MIN; c--) {
      if (this.getUnitsAt(lane, c).length > 0) continue;
      if (isMovable && c < ENEMY_MOVABLE_MIN_COL) continue;
      const unit = new BattleUnit({ card, lane, col: c, team: 'enemy' });
      this.initUnitSpawnFade(unit);
      this.units.push(unit);
      this.pushDeployEffect(lane, c, 1);
      this.pushLog(`${isBoss ? 'BOSS ' : ''}【${card.name}】→ 第${lane + 1}路`);
      audio.playSummon(card.id);
      return true;
    }
    return false;
  }

  tick(dt) {
    if (this.status !== 'playing') {
      this.updateProjectiles(dt);
      this.updateFloats(dt);
      this.updateDeployEffects(dt);
      this.updateFx(dt);
      return;
    }

    this.time += dt;
    if (this.trainingMode) {
      this.sunlight = TRAINING_RESOURCE;
      this.food = TRAINING_RESOURCE;
      this.heroMp = this.heroMpMax;
    } else {
      this.resourceTimer += dt;
      while (this.resourceTimer >= RESOURCE_REGEN_INTERVAL) {
        this.resourceTimer -= RESOURCE_REGEN_INTERVAL;
        if (this.sunlight < MAX_RESOURCE) this.sunlight = Math.min(MAX_RESOURCE, this.sunlight + RESOURCE_REGEN);
        if (this.food < MAX_RESOURCE) this.food = Math.min(MAX_RESOURCE, this.food + RESOURCE_REGEN);
      }

      this.mpTimer += dt;
      while (this.mpTimer >= HERO_MP_REGEN_INTERVAL) {
        this.mpTimer -= HERO_MP_REGEN_INTERVAL;
        if (this.heroMp < this.heroMpMax) {
          this.heroMp = roundBattleAmount(
            Math.min(this.heroMpMax, this.heroMp + HERO_MP_REGEN),
          );
        }
      }
    }

    this.skills?.tick(dt);

    for (let i = 0; i < this.cooldowns.length; i++) {
      this.cooldowns[i] = Math.max(0, this.cooldowns[i] - dt);
    }

    this.wave.tick(dt, (w) => {
      this.waveNumber = w.waveIndex ?? this.waveNumber + 1;
      this.spawnEnemy(w);
    });

    this.tickAcc += dt;
    while (this.tickAcc >= TICK_INTERVAL) {
      this.tickAcc -= TICK_INTERVAL;
      this.processBattleTick();
    }

    this.updateUnitMovement(dt);
    this.updateProjectiles(dt);
    this.updateFloats(dt);
    this.updateDeployEffects(dt);
    this.updateFx(dt);
    this.units = this.units.filter(
      (u) => u.alive || (u._deathUntil && this.time < u._deathUntil),
    );
    this.checkEnd();
  }

  processBattleTick() {
    this.battleTick++;
    const snapshot = [...this.units];

    for (const unit of snapshot) {
      if (!unit.alive) continue;
      if (unit.isFrozen(this.time)) continue;

      if (unit.cardId === 22) {
        if (this.battleTick - unit.lastHealTick > 32) {
          unit.lastHealTick = this.battleTick;
          this.doAreaHeal(unit.lane, unit.col, unit.team, 10, 1);
        }
      }

      if (this.trySuicideBomber(unit)) continue;

      if (unit.isSpikeTrap()) {
        this.trySpikeTrap(unit);
      } else {
        this.tryAttack(unit);
      }

      unit.renderX = unit.col;
      unit.renderY = unit.lane;
    }

    this.units = this.units.filter(
      (u) => u.alive || (u._deathUntil && this.time < u._deathUntil),
    );
    for (const u of this.units) {
      if (u.lockedTargetUid && !this.units.some((t) => t.uid === u.lockedTargetUid && t.alive)) {
        u.lockedTargetUid = null;
      }
    }
  }

  doAreaHeal(lane, col, team, amount, radius = 1) {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        const tr = lane + dr;
        const tc = col + dc;
        if (tr < 0 || tr >= 5 || tc < 0 || tc >= COLS) continue;
        for (const t of this.getUnitsAt(tr, tc)) {
          if (t.team === team && t.hp < t.maxHp) {
            const healAmt = roundBattleAmount(amount);
            const healed = roundBattleAmount(Math.min(healAmt, t.maxHp - t.hp));
            t.heal(healAmt);
            this.spawnFloat(tr, tc, healed);
          }
        }
      }
    }
  }

  chooseTarget(unit) {
    if (unit.attackingBase) {
      return {
        _isBase: true,
        lane: unit.lane,
        col: unit.getBaseFracCol(),
        team: unit.team === 'player' ? 'enemy' : 'player',
      };
    }

    const best = this.pickPriorityTarget(unit, this.getEnemiesInLane(unit, unit.lane));
    if (best) return best;

    // 可移动卡牌必须抵达敌方最后一格（attackingBase）才能攻击基地；
    // 不可移动卡牌（射手/防御）可依据射程命中基地。
    if (canUnitHitBase(unit) && !unit.isMovable?.()) {
      const baseFrac = unit.getBaseFracCol();
      return {
        _isBase: true,
        lane: unit.lane,
        col: baseFrac,
        team: unit.team === 'player' ? 'enemy' : 'player',
      };
    }
    return null;
  }

  suicideTargetFilter(bomber, target) {
    if (bomber.cardId === 40) return target.isFlying();
    if (bomber.cardId === 65) return !target.isFlying();
    return true;
  }

  /** 同格或 fractional col 接近即视为接触 */
  unitsInSuicideContact(unit) {
    const contactCol = 0.62;
    return this.units.filter((u) => {
      if (!u.alive || u.team === unit.team) return false;
      if (u.lane !== unit.lane) return false;
      if (Math.abs(u.col - unit.col) >= contactCol) return false;
      return this.suicideTargetFilter(unit, u);
    });
  }

  findSuicideVictims(unit) {
    return this.unitsInSuicideContact(unit);
  }

  finishSuicideUnit(unit) {
    unit.alive = false;
    unit._suicideRemoved = true;
    unit._deathUntil = undefined;
    unitAnimPlayer.resetClock(unit);
  }

  /** special_atk_effect=7：遇敌自爆（热血火龙果/飞行水蜜桃等） */
  trySuicideBomber(unit) {
    if (unit.specialEffect !== 7 || !unit.alive || unit._suicideRemoved) return false;

    const victims = this.findSuicideVictims(unit);
    const atHero = unit.attackingBase && !this.hasBaseLaneBlocker(unit);

    if (!victims.length && !atHero) return false;

    const dmg = roundBattleAmount(Math.max(1, unit.atk));
    audio.playAttack(unit.cardId, unit);

    for (const v of victims) {
      v.takeDamage(dmg, this.time);
      this.spawnFloat(v.lane, v.col, -dmg);
      if (!v.alive) {
        this.onUnitDeath(v);
        this.pushLog(`${unit.name} 炸毁 ${v.name}`);
      }
    }

    if (atHero) {
      const side = unit.team === 'player' ? 'enemy' : 'player';
      this.damageBase(side, dmg);
      this.spawnFloat(unit.lane, unit.getBaseFracCol(), -dmg);
      this.pushLog(`${unit.name} 炸击敌方基地`);
    }

    this.finishSuicideUnit(unit);
    if (victims.length) this.pushLog(`${unit.name} 自爆`);
    return true;
  }

  /** 地刺：同格经过的敌方受到伤害，同时反伤自身 */
  trySpikeTrap(spike) {
    if (!spike.alive || spike.atk <= 0) return false;

    spike.atkTimer -= TICK_INTERVAL;
    if (spike.atkTimer > 0) return false;

    const victims = this.units.filter(
      (u) =>
        u.alive &&
        u.team !== spike.team &&
        u.lane === spike.lane &&
        Math.abs(u.col - spike.col) < 0.5 &&
        !u.isFlying(),
    );
    if (!victims.length) return false;

    spike.atkTimer = getAttackCooldown(spike.atkSpeed);
    const dmg = roundBattleAmount(Math.max(1, spike.atk));
    audio.playAttack(spike.cardId, spike);
    unitAnimPlayer.triggerAttack(spike, this);

    for (const v of victims) {
      v.takeDamage(dmg, this.time);
      this.spawnFloat(v.lane, v.col, -dmg);
      if (!v.alive) {
        this.onUnitDeath(v);
        this.pushLog(`${spike.name} 刺破 ${v.name}`);
      }
    }

    spike.takeDamage(dmg, this.time);
    this.spawnFloat(spike.lane, spike.col, -dmg);
    if (!spike.alive) {
      this.onUnitDeath(spike);
      this.pushLog(`${spike.name} 损毁`);
    }
    return true;
  }

  tryAttack(unit) {
    if (unit.isDefensive() && unit.atk <= 0) return false;
    if (unit.specialEffect === 7) return this.trySuicideBomber(unit);
    // 跳跃中不攻击：让跳跃动画完整播放，落地后再正常攻击
    if (unit._jumpUntil && this.time < unit._jumpUntil) return false;
    // 减速：攻速减半（冷却计时器递减减半）
    const slowMult = unit.slowedUntil && this.time < unit.slowedUntil ? 0.5 : 1;
    unit.atkTimer -= TICK_INTERVAL * slowMult;
    if (unit.atkTimer > 0) return false;

    if (unit.atkRate === 3 || unit.cardId === 25) {
      return this.tryTripleAttack(unit);
    }

    const target = this.chooseTarget(unit);
    if (!target) return false;

    unit.atkTimer = getAttackCooldown(unit.atkSpeed);
    const dmg = roundBattleAmount(
      Math.max(1, unit.atk + this.getAuraBonus(unit) + (unit.tempAtkBonus ?? 0)),
    );
    audio.playAttack(unit.cardId, unit);

    if (target._isBase) {
      if (unit.isRanged()) {
        const traj = unit.isParabola() ? 'parabola' : 'straight';
        this.fireProjectile(unit, target, dmg, {
          targetBase: unit.team === 'player' ? 'enemy' : 'player',
          trajectory: traj,
        });
      } else {
        unitAnimPlayer.triggerAttack(unit, this);
        this.damageBase(unit.team === 'player' ? 'enemy' : 'player', dmg);
        this.spawnFloat(unit.lane, target.col, -dmg);
      }
      return true;
    }

    if (unit.isRanged()) {
      const traj = unit.isParabola() ? 'parabola' : 'straight';
      this.fireProjectile(unit, target, dmg, { trajectory: traj, targetUid: target.uid });
    } else {
      unitAnimPlayer.triggerAttack(unit, this);
      // 首次攻击特殊动画并击晕（烘焙了 secondAttackStatus 的单位，如飞鞋怪）
      if (!unit._firstAttackDone && unitAnimPlayer.hasAnimState(unit.res, 'secondAttackStatus')) {
        unit._firstAttackDone = true;
        const dur = unitAnimPlayer.animDurationOf(unit.res, 'secondAttackStatus', 0.85);
        unitAnimPlayer.triggerState(unit, this, 'secondAttackStatus', dur);
        if (target.alive) {
          target.stunnedUntil = Math.max(target.stunnedUntil ?? 0, this.time + 1.5);
          this.pushLog(`【${unit.name}】首次攻击击晕 ${target.name}`);
        }
      }
      target.takeDamage(dmg, this.time);
      this.spawnFloat(target.lane, target.col, -dmg);
      if (!target.alive) {
        this.onUnitDeath(target);
        this.pushLog(`${unit.name} 击败 ${target.name}`);
      }
    }
    return true;
  }

  tryTripleAttack(unit) {
    unit.atkTimer = getAttackCooldown(unit.atkSpeed);
    const dmg = roundBattleAmount(
      Math.max(1, (unit.atk + this.getAuraBonus(unit) + (unit.tempAtkBonus ?? 0)) * 0.5),
    );

    const rows = [unit.lane];
    if (unit.lane > 0) rows.unshift(unit.lane - 1);
    else rows.push(unit.lane);
    if (unit.lane < LANES - 1) rows.push(unit.lane + 1);
    else rows.push(unit.lane);

    let bullets = 0;
    for (const tr of rows) {
      const best = this.pickPriorityTarget(unit, this.getEnemiesInLane(unit, tr));
      let target;
      if (best) {
        target = best;
      } else if (canUnitHitBase(unit) && !unit.isMovable?.()) {
        target = {
          _isBase: true,
          lane: tr,
          col: unit.getBaseFracCol(),
          team: unit.team === 'player' ? 'enemy' : 'player',
        };
      } else {
        continue;
      }

      const hitCol = target._isBase
        ? target.col
        : getProjectileHitFrac(unit.team, target.col);

      this.fireProjectile(unit, target, dmg, {
        trajectory: 'straight',
        targetUid: target._isBase ? null : target.uid,
        targetBase: target._isBase ? (unit.team === 'player' ? 'enemy' : 'player') : null,
        hitLane: target.lane,
        hitCol,
        resolveCol: hitCol,
      });
      bullets++;
    }

    if (bullets > 0) {
      audio.playAttack(unit.cardId, unit);
      this.pushLog(`${unit.name} 3路直线攻击 ${bullets} 发`);
      return true;
    }
    return false;
  }

  fireProjectile(unit, target, damage, opts = {}) {
    unitAnimPlayer.triggerAttack(unit, this);
    const trajectory = opts.trajectory ?? 'straight';
    const targetBase = opts.targetBase ?? null;
    const isBaseShot = target._isBase || targetBase;
    const baseHitCol = unit.team === 'player' ? ENEMY_BASE_FRAC : PLAYER_BASE_FRAC;
    const hitCol = isBaseShot
      ? baseHitCol
      : (opts.hitCol ?? getProjectileHitFrac(unit.team, target.col));
    const resolveCol = isBaseShot ? baseHitCol : (opts.resolveCol ?? hitCol);
    // 子弹在攻击动画的出手帧（releaseFrame）才发射，与动画动作同步
    const releaseDelay = unitAnimPlayer.resolveAttackReleaseDelay(unit);
    this.projectiles.push(
      new Projectile({
        owner: unit.team,
        lane: unit.lane,
        startCol: unit.col,
        hitLane: opts.hitLane ?? target.lane,
        hitCol,
        resolveCol,
        damage,
        trajectory,
        targetUid: isBaseShot ? null : (opts.targetUid ?? target.uid),
        targetBase,
        sourceUid: unit.uid,
        sourceRes: unit.res,
        icon: trajectory === 'parabola' ? '🥥' : '●',
        delay: releaseDelay,
      }),
    );
  }

  updateProjectiles(dt) {
    for (const p of this.projectiles) {
      if (p.done) continue;
      const prevX = p.x;
      p.update(dt);
      if (p.launched) p.flightT = (p.flightT ?? 0) + dt;
      // 即使本帧已经飞到终点，也必须先做整段扫掠碰撞；否则大 dt 会直接越过目标。
      if (p.launched && p.trajectory === 'straight' && !p.visualOnly && !p.targetBase) {
        const dir = p.owner === 'player' ? 1 : -1;
        const lo = Math.min(prevX, p.x);
        const hi = Math.max(prevX, p.x);
        const collision = this.units
          .filter((u) => {
            if (u.team === p.owner || !u.alive || u.isLowTarget?.()) return false;
            if (Math.abs(u.lane - p.lane) > 0.01) return false;
            const front = dir > 0 ? u.col - 0.5 : u.col + 0.5;
            return hi + 1e-6 >= front && lo - 1e-6 <= front && (p.x - prevX) * dir >= 0;
          })
          .map((unit) => ({ unit, front: dir > 0 ? unit.col - 0.5 : unit.col + 0.5 }))
          .sort((a, b) => dir > 0 ? a.front - b.front : b.front - a.front)[0];
        if (collision) {
          p.x = collision.front;
          p.resolveCol = collision.front;
          p.collidedUnit = collision.unit;
          p.done = true;
        }
      }
      if (p.done) resolveProjectileHit(p, this);
    }
    this.projectiles = this.projectiles.filter((p) => !p.done);
  }

  updateUnitMovement(dt) {
    for (const unit of this.units) {
      if (!unit.alive || !unit.isMovable()) continue;

      if (unit.attackingBase) {
        if (this.hasBaseLaneBlocker(unit)) continue;
        unit.renderX = unit.col;
        unit.renderY = unit.lane;
        continue;
      }

      if (unit._attackAnimUntil && this.time < unit._attackAnimUntil) {
        unit.renderX = unit.col;
        unit.renderY = unit.lane;
        continue;
      }

      // 冰冻：不可移动
      if (unit.isFrozen(this.time)) {
        unit.renderX = unit.col;
        unit.renderY = unit.lane;
        continue;
      }

      const dir = this.getMoveDir(unit);
      const gridCol = this.getUnitGridCol(unit);

      // 跳跃大耳怪（special 5）：跳跃中从起点插值越过目标格
      if (unit._jumpUntil && this.time < unit._jumpUntil) {
        const span = Math.max(0.001, unit._jumpUntil - unit._jumpStart);
        const frac = Math.min(1, (this.time - unit._jumpStart) / span);
        unit.col = unit._jumpFromCol + (unit._jumpToCol - unit._jumpFromCol) * frac;
        unit.renderX = unit.col;
        unit.renderY = unit.lane;
        continue;
      }

      // 跳跃大耳怪（special 5）：前方一格有阻挡敌人 → 跳过一格越过首个单位（仅一次）；
      // 若落点超出战场（后面是基地），直接跳到最后一格（COLS-1）打基地
      if (unit.specialEffect === 5 && !unit._jumpedOnce) {
        const aheadCol = gridCol + dir;
        if (aheadCol >= 0 && aheadCol < COLS && this.hasBlockingEnemyInCell(unit, aheadCol)) {
          const jumpCol = Math.max(0, Math.min(COLS - 1, aheadCol + dir));
          if (jumpCol !== gridCol) {
            unit._jumpedOnce = true;
            unit._jumpFromCol = unit.col;
            unit._jumpToCol = jumpCol;
            unit._jumpStart = this.time;
            unit._jumpUntil = this.time + 0.9;
            unit.renderX = unit.col;
            unit.renderY = unit.lane;
            continue;
          }
        }
      }

      // 攻击范围内有敌方目标 → 禁止移动，原地攻击（贴脸打）
      if (this.getEnemiesInLane(unit, unit.lane).length > 0) {
        unit.renderX = unit.col;
        unit.renderY = unit.lane;
        continue;
      }

      if (this.hasBlockingEnemyInCell(unit, gridCol)) {
        // 撞到阻挡敌人：接触点爆闪（bump 特效），节流避免连续闪烁
        if (!unit._lastBumpAt || this.time - unit._lastBumpAt > 0.6) {
          unit._lastBumpAt = this.time;
          this.spawnBumpFx(unit.lane, unit.col);
        }
        if (unit.specialEffect === 7 && this.trySuicideBomber(unit)) {
          unit.renderX = unit.col;
          unit.renderY = unit.lane;
        }
        continue;
      }

      let slowFactor = 1;
      if (unit.slowedUntil && this.time < unit.slowedUntil) slowFactor = 0.45;

      const speed = getMoveColPerSec(unit.moveSpeed) * slowFactor;
      if (speed <= 0) continue;

      let nextCol = unit.col + dir * speed * dt;

      const baseThreshold = 0.5;
      if (dir < 0 && nextCol < baseThreshold) {
        if (this.hasBlockingEnemyInCell(unit, 0)) {
          nextCol = Math.max(nextCol, baseThreshold + 0.01);
        } else {
          unit.col = 0;
          unit.attackingBase = true;
          this.pushLog(`【${unit.name}】开始攻击基地`);
          unit.renderX = unit.col;
          unit.renderY = unit.lane;
          continue;
        }
      } else if (dir > 0 && nextCol > COLS - 1 - baseThreshold) {
        const lastCol = COLS - 1;
        if (this.hasBlockingEnemyInCell(unit, lastCol)) {
          nextCol = Math.min(nextCol, lastCol - baseThreshold - 0.01);
        } else {
          unit.col = lastCol;
          unit.attackingBase = true;
          this.pushLog(`【${unit.name}】开始攻击基地`);
          unit.renderX = unit.col;
          unit.renderY = unit.lane;
          continue;
        }
      }

      const nextGridCol = Math.max(0, Math.min(COLS - 1, Math.round(nextCol)));
      if (nextGridCol !== gridCol && this.hasBlockingEnemyInCell(unit, nextGridCol)) {
        if (unit.specialEffect === 7 && this.trySuicideBomber(unit)) {
          unit.renderX = unit.col;
          unit.renderY = unit.lane;
          continue;
        }
        if (!unit.isFlying()) {
          const boundary = (gridCol + nextGridCol) / 2;
          nextCol = dir > 0 ? Math.min(nextCol, boundary - 0.01) : Math.max(nextCol, boundary + 0.01);
        }
      }

      if (unit.specialEffect === 7 && this.unitsInSuicideContact(unit).length) {
        if (this.trySuicideBomber(unit)) {
          unit.renderX = unit.col;
          unit.renderY = unit.lane;
          continue;
        }
      }

      if (Math.abs(nextCol - unit.col) < 1e-6) continue;

      unit.col = nextCol;
      unit.renderX = unit.col;
      unit.renderY = unit.lane;
    }
  }

  damageBase(side, amount) {
    const dmg = roundBattleAmount(amount);
    if (side === 'enemy') {
      this.enemyHeroHp = roundBattleAmount(Math.max(0, this.enemyHeroHp - dmg));
      if (!this.trainingMode) this.pushLog(`敌方基地 -${dmg} HP`);
    } else if (!this.trainingMode) {
      this.heroHp = roundBattleAmount(Math.max(0, this.heroHp - dmg));
      this.pushLog(`己方基地 -${dmg} HP`);
    }
  }

  onUnitDeath(unit) {
    unitAnimPlayer.markDeath(unit, this);
    audio.playDeath(unit.cardId);
    if (unit.specialEffect === 1 && unit.team === 'player') {
      // 自爆类预留
    }
  }

  /** 技能释放特效（由 BattleSkillSystem.showEffect 调用，渲染器用 skillAnimPlayer 绘制） */
  pushSkillEffect(kind, target, radius, skillId, duration, loop = false) {
    const fullScreen = !target || target.lane == null || target.col == null;
    this.skillFx.push({
      kind,
      lane: fullScreen ? Math.floor(LANES / 2) : target.lane,
      col: fullScreen ? Math.floor(COLS / 2) : target.col,
      radius: Number(radius) || 0,
      skillId,
      fullScreen,
      loop: loop === true,
      t: 0,
      duration: Math.max(0.2, Number(duration) || 0.9),
    });
  }

  /** 子弹命中特效（命中点 baoza 爆炸；寿命放宽以容纳长动画，渲染端播完淡出） */
  spawnImpactFx(lane, col, amount, res = null) {
    this.impactFx.push({
      lane,
      col,
      amount: Number(amount) || 0,
      res: res != null ? String(res) : null,
      t: 0,
      life: 2,
    });
  }

  /** 碰撞特效（bump）：移动单位撞到阻挡敌人时爆闪 */
  spawnBumpFx(lane, col) {
    this.bumpFx.push({ lane, col, t: 0, life: 0.55 });
  }

  updateFx(dt) {
    for (const fx of this.skillFx) fx.t += dt;
    this.skillFx = this.skillFx.filter((fx) => fx.t < fx.duration);
    this.skillEffects = this.skillFx;
    for (const fx of this.impactFx) fx.t += dt;
    this.impactFx = this.impactFx.filter((fx) => fx.t < fx.life);
    for (const fx of this.bumpFx) fx.t += dt;
    this.bumpFx = this.bumpFx.filter((fx) => fx.t < fx.life);
  }

  spawnFloat(lane, col, amount) {
    const amt = roundBattleAmount(amount);
    const existing = this.floats.find(
      (f) =>
        f.lane === lane &&
        f.col === col &&
        f.life > 0.85 &&
        Math.sign(f.amount) === Math.sign(amt),
    );
    if (existing) {
      existing.amount = roundBattleAmount(existing.amount + amt);
      existing.life = 1.2;
      return;
    }
    this.floats.push({ lane, col, amount: amt, life: 1.2, y: 0 });
  }

  updateFloats(dt) {
    for (const f of this.floats) {
      f.life -= dt;
      f.y -= dt * 0.8;
    }
    this.floats = this.floats.filter((f) => f.life > 0);
  }

  initUnitSpawnFade(unit) {
    unit._spawnFadeDur = 0.28;
    unit._spawnFadeStart = null;
    if (unit.res == null) {
      unit._spawnFadeStart = this.time;
      return;
    }
    const resKey = String(unit.res);
    unitAnimPlayer.ensureLoaded([resKey]);
    if (unitAnimPlayer.hasAnim(resKey)) {
      unit._spawnFadeStart = this.time;
    } else {
      const engine = this;
      void unitAnimPlayer.awaitReady(resKey).then((ok) => {
        if (!unit.alive) return;
        if (ok) {
          unit._spawnFadeStart = engine.time;
        } else {
          unit._spawnFadeDur = 0;
        }
      });
    }
  }

  pushDeployEffect(lane, col, craftQuality = 1) {
    this.deployEffects.push({
      lane,
      col,
      craftQuality,
      life: 0.55,
      maxLife: 0.55,
    });
  }

  updateDeployEffects(dt) {
    for (const fx of this.deployEffects) {
      fx.life -= dt;
    }
    this.deployEffects = this.deployEffects.filter((fx) => fx.life > 0);
  }

  checkEnd() {
    if (this.trainingMode) return;
    if (this.heroHp <= 0) {
      this.status = 'lose';
      this.pushLog('己方基地被攻破，战斗失败');
      return;
    }
    if (this.enemyHeroHp <= 0) {
      this.status = 'win';
      this.pushLog(`胜利！击破敌方基地 · ${this.stage.stage_name}`);
      return;
    }
    const enemies = this.units.filter((u) => u.team === 'enemy');
    if (this.wave.done && enemies.length === 0) {
      this.status = 'win';
      this.pushLog(`通关：${this.stage.stage_name}`);
    }
  }

  pushLog(msg) {
    this.log.unshift({ t: this.time.toFixed(1), msg });
    if (this.log.length > 10) this.log.length = 10;
  }

  selectCard(handIndex) {
    if (
      !Number.isInteger(handIndex) ||
      handIndex < 0 ||
      handIndex >= this.deck.length
    ) {
      return;
    }
    this.selectedHandIndex = handIndex;
    this.placingActive = true;
  }

  cancelPlacing() {
    this.placingActive = false;
    this.selectedHandIndex = null;
    this.lastDeployError = '';
  }
}
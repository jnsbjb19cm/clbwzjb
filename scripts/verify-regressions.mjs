import assert from 'node:assert/strict';
import fs from 'node:fs';

class MemoryStorage {
  constructor() {
    this.data = new Map();
  }

  getItem(key) {
    return this.data.has(key) ? this.data.get(key) : null;
  }

  setItem(key, value) {
    this.data.set(key, String(value));
  }

  removeItem(key) {
    this.data.delete(key);
  }

  clear() {
    this.data.clear();
  }
}

class FakeAudio {
  constructor(src = '') {
    this.src = src;
    this.paused = true;
    this.volume = 1;
    this.loop = false;
    this.currentTime = 0;
  }

  play() {
    this.paused = false;
    return Promise.resolve();
  }

  pause() {
    this.paused = true;
  }

  addEventListener() {}

  cloneNode() {
    return new FakeAudio(this.src);
  }
}

globalThis.localStorage = new MemoryStorage();
globalThis.Audio = FakeAudio;
globalThis.requestAnimationFrame = (callback) => {
  callback(performance.now());
  return 1;
};
globalThis.cancelAnimationFrame = () => {};

const { AudioManager } = await import('../src/core/AudioManager.js');
const { HeroSkillStore } = await import('../src/core/HeroSkillStore.js');
const { CraftStateStore, CRAFT_STATE_STORAGE_KEY } = await import('../src/core/CraftStateStore.js');
const { CardInventoryStore, CARD_INVENTORY_STORAGE_KEY } = await import('../src/core/CardInventoryStore.js');
const { BattleUnit } = await import('../src/battle/BattleUnit.js');
const { BattleEngine } = await import('../src/battle/BattleEngine.js');
const { unitAnimPlayer } = await import('../src/battle/UnitAnimPlayer.js');
const { Projectile, PROJECTILE_SPEED } = await import('../src/battle/Projectile.js');
const { BattleSkillSystem } = await import('../src/systems/BattleSkillSystem.js');
const {
  ENEMY_GRID_EDGE_FRAC,
  getAttackCooldown,
  getMoveColPerSec,
  scaleBattleAtk,
  scaleBattleHp,
} = await import('../src/battle/BattleConfig.js');
const { getInstanceStatMultiplier } = await import('../src/core/constants.js');
const { isDeferredTopLayerUnit } = await import('../src/battle/unitDisplayTuning.js');
const { QuestView } = await import('../src/ui/QuestView.js');

function makeCard(overrides = {}) {
  return {
    id: 3,
    name: '测试单位',
    spriteRes: 3,
    hp: 100,
    atk: 10,
    atkSpeed: 2,
    moveSpeed: 5,
    atkStyle: 7,
    viewType: 2,
    quality: 1,
    type: 1,
    atk_rate: 1,
    special_atk_effect: 0,
    ...overrides,
  };
}

function makeUnit(overrides = {}) {
  return new BattleUnit({
    card: makeCard({ type: 2, ...(overrides.card ?? {}) }),
    lane: overrides.lane ?? 2,
    col: overrides.col ?? 5,
    team: overrides.team ?? 'enemy',
    instance: null,
  });
}

{
  assert.equal(getInstanceStatMultiplier(1, 0), 0.8);
  assert.ok(Math.abs(getInstanceStatMultiplier(1, 3) - 1.04) < 1e-12);
  assert.equal(getInstanceStatMultiplier(2, 0), 1);

  const anchors = [
    [1, 30, 400, 2, 1, 0, 30],
    [7, 180, 600, 7, 1, 3, 180],
    [20, 120, 500, 3, 1, 0, 120],
    [27, 300, 1400, 7, 2, 5, 300],
    [28, 250, 1400, 7, 2, 5, 250],
    [54, 100, 600, 2, 1, 0, 100],
  ];
  for (const [id, atk, hp, atkStyle, viewType, moveSpeed, expected] of anchors) {
    const card = makeCard({ id, atk, hp, atkStyle, viewType, moveSpeed });
    const unit = new BattleUnit({ card, lane: 0, col: 0, team: 'player', instance: null });
    assert.equal(unit.atk, expected, 'instance-less unit must preserve its card attack value for card ' + id);
  }

  const ninjaCard = makeCard({
    id: 28, atk: 250, hp: 1400, atkStyle: 7, viewType: 2, moveSpeed: 5,
  });
  const ninjaThreeStar = new BattleUnit({
    card: ninjaCard,
    lane: 0,
    col: 0,
    team: 'player',
    instance: { craftQuality: 1, strengthLv: 3 },
  });
  assert.equal(ninjaThreeStar.atk, 310);

  const ranged = makeCard({ id: 82, hp: 9999, atkStyle: 2, viewType: 1, moveSpeed: 0 });
  assert.equal(scaleBattleHp(ranged.hp, ranged), 7499);
  assert.equal(scaleBattleHp(9999, makeCard({
    id: 88, hp: 9999, type: 2, atkStyle: 2, viewType: 1, moveSpeed: 0,
  })), 7499);
  assert.equal(scaleBattleAtk(100, makeCard({ id: 83 })), 75);
  assert.equal(scaleBattleAtk(100, makeCard({ id: 40 })), 75);
  assert.equal(scaleBattleHp(1000, makeCard({ id: 19, type: 2 })), 750);
  assert.equal(getMoveColPerSec(5), 0.85);
  assert.equal(getAttackCooldown(4), 2.1);
}

function makeSkillHarness(units = []) {
  const engine = {
    status: 'playing',
    trainingMode: false,
    heroMp: 100,
    heroMpMax: 100,
    heroHp: 100,
    heroMaxHp: 100,
    enemyHeroHp: 100,
    time: 0,
    units,
    floats: [],
    activeFields: [],
    gridMetrics: { enemyBaseFrac: 12 },
    getUnitGridCol: (unit) => Math.max(0, Math.min(11, Math.round(unit.col))),
    getOpponentBaseEdgeCol: (team) => (team === 'player' ? 12 : -1),
    spawnFloat(lane, col, amount) {
      this.floats.push({ lane, col, amount });
    },
    onUnitDeath() {},
    pushLog() {},
    cancelPlacing() {},
    damageBase(side, amount) {
      const key = side === 'enemy' ? 'enemyHeroHp' : 'heroHp';
      const before = this[key];
      this[key] = Math.max(0, before - amount);
      return before - this[key];
    },
  };
  return { engine, skills: new BattleSkillSystem(engine, { getById: () => null }) };
}

{
  const audio = new AudioManager();
  audio.playBgm('city');
  assert.equal(audio.getBgmKey(), 'city');
  audio.toggleMute();
  audio.playBgm('battle');
  assert.equal(audio.getBgmKey(), null);
  audio.toggleMute();
  assert.equal(audio.getBgmKey(), 'battle', '取消静音后应恢复当前页面请求的 BGM');
}

{
  localStorage.clear();
  localStorage.setItem('clbwz_hero_skills_v1', JSON.stringify({ loadout: [500, null, 502] }));
  const store = new HeroSkillStore({ cards: [] });
  assert.deepEqual(store.getLoadout(), [503, 504, 505, null, null, null]);
  assert.equal(store.setSlot(1.5, 503), false);
}

{
  localStorage.clear();
  localStorage.setItem(CRAFT_STATE_STORAGE_KEY, JSON.stringify({ pity: [] }));
  const store = new CraftStateStore();
  assert.equal(store.hasPity(3), false);
  store.setPity(3);
  assert.equal(store.hasPity(3), true);
}

{
  localStorage.clear();
  localStorage.setItem(
    CARD_INVENTORY_STORAGE_KEY,
    JSON.stringify({ slotCount: 300, slots: [{ cardId: 3 }] }),
  );
  const cardDb = {
    getById: () => ({ isCollectible: () => true, quality: 1, id: 3 }),
    getCollectibleCards: () => [],
  };
  const store = new CardInventoryStore(cardDb);
  assert.equal(store.getSlotCount(), 300);
  assert.equal(store.getSlots().length, 300, '坏存档中的容量应补齐为空槽');
}

{
  const unit = makeUnit();
  const hp = unit.hp;
  assert.equal(unit.takeDamage(-10), 0);
  assert.equal(unit.hp, hp, '负伤害不能治疗单位');
  unit.invulnUntil = 10;
  assert.equal(unit.takeDamage(10, 0), 0);
  assert.equal(unit.hp, hp);
}

{
  const unit = makeUnit({ col: 5.5 });
  const { skills } = makeSkillHarness([unit]);
  const before = unit.hp;
  skills.damageInRadius(2, 5, 1, 10);
  assert.equal(before - unit.hp, 10, '半格位置的单位不应被范围技能重复命中');
}

{
  const neutral = makeUnit({ team: 'neutral', col: 5 });
  const { skills } = makeSkillHarness([neutral]);
  const before = neutral.hp;
  skills.damageInRadius(2, 5, 0, 10);
  assert.equal(before - neutral.hp, 10, '中立柱子必须能受到敌对伤害技能');
}

{
  const unit = makeUnit();
  const { engine, skills } = makeSkillHarness([unit]);
  const before = unit.hp;
  for (let i = 0; i < 60; i++) skills.applyContinuousDamage(unit, 4 / 60);
  assert.equal(Number((before - unit.hp).toFixed(1)), 4, '持续伤害不应依赖帧率');

  const invulnerable = makeUnit();
  invulnerable.invulnUntil = 10;
  engine.units = [invulnerable];
  engine.floats.length = 0;
  skills.hitUnit(invulnerable, 20);
  assert.equal(engine.floats.length, 0, '无敌单位不应显示虚假伤害飘字');
}

{
  const unit = makeUnit({ team: 'player' });
  const { engine, skills } = makeSkillHarness([unit]);
  const baseMaxHp = unit.maxHp;
  skills.applyEffect(505, { kind: 'buff_max_hp', amount: 10, duration: 15 }, null, { name: '测试' });
  assert.equal(unit.maxHp, baseMaxHp + 10);
  engine.time = 15;
  skills.tickBuffs();
  assert.equal(unit.maxHp, baseMaxHp, '限时生命上限增益到期后应撤销');
}

{
  const db = {
    stages: [{ stage_id: 1, stage_name: '测试', hp: 100, enemy_res: 3 }],
    getById: () => null,
  };
  const engine = new BattleEngine(db, 1, [], null, { trainingMode: true });
  const mover = makeUnit({ team: 'player', col: 1 });
  mover.frozenUntil = 10;
  engine.units = [mover];
  engine.time = 0;
  engine.updateUnitMovement(1);
  assert.equal(mover.col, 1, '冻结单位不能继续移动');

  const attacker = makeUnit({ team: 'player', col: ENEMY_GRID_EDGE_FRAC });
  attacker.attackingBase = true;
  const blocker = makeUnit({ team: 'enemy', col: 11 });
  engine.units = [attacker, blocker];
  assert.equal(engine.chooseTarget(attacker), blocker, '基地前出现阻挡者时应切回攻击单位');
  assert.equal(attacker.attackingBase, false);

  const triple = makeUnit({ team: 'player', col: 1, card: { atkStyle: 2, viewType: 1, atk_rate: 3 } });
  triple.atkTimer = 0;
  engine.units = [triple];
  engine.canUnitHitBase = () => false;
  assert.equal(engine.tryTripleAttack(triple), false);
  const left = makeUnit({ team: 'player', col: 2 });
  const right = makeUnit({ team: 'enemy', col: 5 });
  engine.units = [left, right];
  for (let tick = 0; tick < 200; tick += 1) engine.updateUnitMovement(0.05);
  assert.ok(
    right.col - left.col >= 0.619,
    'normally approaching movable opponents must not overlap',
  );

  const engaged = makeUnit({ team: 'player', col: 3 });
  const engagedEnemy = makeUnit({ team: 'enemy', col: 4 });
  engine.units = [engaged, engagedEnemy];
  engine.updateUnitMovement(1);
  assert.equal(engaged.col, 3, 'an engaged unit must not move during its attack cycle');
  engaged._attackLockCol = 3;
  engaged._attackLockUntil = 5;
  engaged._attackAnimUntil = 5;
  engaged.col = 3.4;
  engine.time = 1;
  engine.updateUnitMovement(0.5);
  assert.equal(engaged.col, 3, 'an attacking movable unit must be restored to its locked column');
  assert.equal(isDeferredTopLayerUnit(engaged), true, 'movable units render on the top unit layer');

  engine.deck = [{ card: makeCard({ id: 6, moveSpeed: 4 }) }];
  engine.units = [makeUnit({ team: 'enemy', lane: 2, col: 1 })];
  assert.equal(
    engine.canDeploy(2, 1, 0, { silent: true }),
    true,
    'deployment may overlap an enemy already standing in a player placement cell',
  );
  assert.equal(triple.atkTimer, 0, '没有目标时不应空耗三连击冷却');
}

{
  const db = {
    stages: [{ stage_id: 1, stage_name: 'test', hp: 100, enemy_res: 3 }],
    getById: () => null,
  };
  const engine = new BattleEngine(db, 1, [], null, { trainingMode: true });
  const mushroom = makeUnit({
    team: 'player', lane: 2, col: 3,
    card: { id: 58, spriteRes: 58, name: 'Mushroom Hermit', atk: 10, atkStyle: 2, viewType: 1, moveSpeed: 0, atkSpeed: 6 },
  });
  const target = makeUnit({
    team: 'enemy', lane: 4, col: 9,
    card: { id: 3, moveSpeed: 0 },
  });
  mushroom.atkTimer = 999;
  target.atkTimer = 999;
  engine.units = [mushroom, target];
  engine.pendingDamageEvents = [{
    at: 0.05,
    sourceUid: mushroom.uid,
    targetUids: [target.uid],
    damage: 5,
  }];
  const hpBefore = target.hp;
  engine.tick(0.05);
  assert.equal(hpBefore - target.hp, 5, 'due Mushroom Hermit bubble events must damage enemies');
  assert.equal(engine.pendingDamageEvents.length, 0, 'due delayed damage events must be consumed');
}

{
  const db = {
    stages: [{ stage_id: 1, stage_name: 'test', hp: 100, enemy_res: 3 }],
    getById: () => null,
  };
  const engine = new BattleEngine(db, 1, [], null, { trainingMode: true });
  const mushroomMeta = JSON.parse(fs.readFileSync('assets/sprites/unit_anim/58.json', 'utf8'));
  unitAnimPlayer.ready.set('58', { meta: mushroomMeta, sheet: {} });
  const mushroom = makeUnit({
    team: 'player', lane: 2, col: 3,
    card: { id: 58, spriteRes: 58, name: 'Mushroom Hermit', atk: 10, atkStyle: 2, viewType: 1, moveSpeed: 0, atkSpeed: 6 },
  });
  const offLaneEnemy = makeUnit({
    team: 'enemy', lane: 4, col: 9,
    card: { id: 3, moveSpeed: 0 },
  });
  mushroom.atkTimer = 0;
  offLaneEnemy.atkTimer = 999;
  engine.units = [mushroom, offLaneEnemy];
  engine.chooseTarget = () => {
    throw new Error('all-target attacks must not use lane or base targeting');
  };
  const hpBefore = offLaneEnemy.hp;
  const baseBefore = engine.enemyHeroHp;
  assert.equal(engine.tryAttack(mushroom), true, 'Mushroom Hermit must attack an enemy in another lane');
  const expectedAttackDuration = 80 / 24;
  const expectedBubbleStart = 20 / 24;
  const expectedStaffStrike = 34 / 24;
  assert.ok(
    Math.abs(mushroom.atkTimer - expectedAttackDuration) < 1e-9,
    `Mushroom Hermit must wait for the full staff-return animation: ${mushroom.atkTimer}`,
  );
  assert.ok(Math.abs(engine.skillEffects[0].startAt - expectedBubbleStart) < 1e-9, 'bubble must appear before the staff strike');
  assert.ok(Math.abs(engine.pendingDamageEvents[0].at - expectedStaffStrike) < 1e-9, 'damage must resolve on the staff-strike frame');
  assert.ok(engine.skillEffects[0].startAt < engine.pendingDamageEvents[0].at);
  const bubbleLife = engine.skillEffects[0].life;
  engine.tick(1);
  assert.ok(engine.skillEffects[0].life > 0, 'bubble must not expire before it appears');
  assert.ok(
    Math.abs(engine.skillEffects[0].life - (bubbleLife - (engine.time - expectedBubbleStart))) < 1e-9,
    'bubble lifetime must only advance for the portion of the tick after its startAt time',
  );
  assert.deepEqual(engine.pendingDamageEvents[0].targetUids, [offLaneEnemy.uid]);
  assert.equal(engine.enemyHeroHp, baseBefore, 'Mushroom Hermit must not attack the base');
  engine.tick(engine.pendingDamageEvents[0].at - engine.time);
  assert.ok(offLaneEnemy.hp < hpBefore, 'the off-lane target must take bubble damage');

  mushroom.atkTimer = 0;
  engine.units = [mushroom];
  assert.equal(engine.tryAttack(mushroom), false, 'Mushroom Hermit must not attack the base when no units exist');
  assert.equal(engine.enemyHeroHp, baseBefore, 'no-target all attacks must leave the base untouched');
}
{
  const makeProjectile = (hitCol) => new Projectile({
    owner: 'player', lane: 2, startCol: 1, hitLane: 2, hitCol, damage: 1, sourceUid: 1,
  });
  const near = makeProjectile(3);
  const far = makeProjectile(9);
  near.update(0.1);
  far.update(0.1);
  const nearDistance = near.x - near.startCol;
  const farDistance = far.x - far.startCol;
  assert.ok(Math.abs(nearDistance - farDistance) < 0.001, 'projectiles must keep the same grid speed');
  assert.ok(Math.abs(nearDistance - PROJECTILE_SPEED * 0.1) < 0.001, 'projectile speed must be distance-independent');

  const timeToHit = (projectile) => {
    let elapsed = 0;
    while (!projectile.done && elapsed < 5) {
      projectile.update(0.01);
      elapsed += 0.01;
    }
    return elapsed;
  };
  assert.ok(timeToHit(makeProjectile(3)) < timeToHit(makeProjectile(9)), 'near projectiles must arrive before far projectiles');
}
{
  const db = {
    stages: [{ stage_id: 1, stage_name: 'test', hp: 100, enemy_res: 3 }],
    getById: () => null,
  };
  const engine = new BattleEngine(db, 1, [], null, { trainingMode: true });
  const bomber = makeUnit({
    team: 'player',
    card: { id: 40, moveSpeed: 0 },
  });
  engine.units = [bomber];
  engine.finishSuicideUnit(bomber);
  assert.equal(bomber.alive, false);
  assert.equal(bomber._suicideRemoved, true);
  assert.equal(bomber._deathFrozen, false);
  assert.ok(bomber._deathUntil > engine.time, 'a non-frozen suicide unit must keep its death animation');
  engine.tick(0.01);
  assert.equal(engine.units.includes(bomber), true, 'a suicide unit must remain until its death animation ends');

  const frozenBomber = makeUnit({
    team: 'player',
    card: { id: 40, moveSpeed: 0 },
  });
  frozenBomber.frozenUntil = engine.time + 1;
  engine.finishSuicideUnit(frozenBomber);
  assert.equal(frozenBomber._deathFrozen, true, 'frozen suicide deaths must keep the frozen-death path');
  assert.ok(frozenBomber._deathUntil > engine.time);
}
{
  localStorage.clear();
  QuestView.dispatch('card_craft', { count: 1 });
  let questState = JSON.parse(localStorage.getItem('clbwz_quest_v5'));
  assert.equal(questState.sideProgress.s16, 1, 'crafting a card must progress the craft side quest');
  assert.equal(questState.dailyProgress.d4, 1, 'crafting a card must progress the daily card task');
  QuestView.dispatch('card_strengthen', { count: 1 });
  questState = JSON.parse(localStorage.getItem('clbwz_quest_v5'));
  assert.equal(questState.dailyProgress.d14, 1, 'strengthening a card must progress the daily strengthen task');
}
{
  const db = {
    stages: [{ stage_id: 1, stage_name: 'test', hp: 100, enemy_res: 3 }],
    getById: () => null,
  };
  const engine = new BattleEngine(db, 1, [], null, { trainingMode: true });
  const attacker = makeUnit({ team: 'player', col: 2, card: { atkStyle: 2, viewType: 1 } });
  for (const [id, atkStyle] of [[34, 4], [53, 7], [62, 17]]) {
    const target = makeUnit({ team: 'enemy', col: 5, card: { id, atkStyle, viewType: 5 } });
    assert.equal(engine.isValidEnemyTarget(attacker, target), true, `card ${id} must remain targetable`);
  }
}console.log('regression checks passed');

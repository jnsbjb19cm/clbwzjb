import assert from 'node:assert/strict';
import '../src/battle/BattleEngineBaseEdgeCompat.js';
import { getPvpCardDb } from '../server/battle/PvpCardDb.js';
import { PvpBattle } from '../server/battle/PvpBattle.js';
import { usesFoodCost } from '../src/battle/BattleConfig.js';

const db = getPvpCardDb();
const cards = db.cards.filter((card) => !card.isActiveSkill?.() && Number(card.type) !== 4);
const sunCard = cards.find((card) => !usesFoodCost(card) && Number(card.cost) > 0 && Number(card.cost) <= 10);
const foodCard = cards.find((card) => usesFoodCost(card) && Number(card.cost) > 0 && Number(card.cost) <= 10);

assert.ok(sunCard, '需要至少一张10费以内的阳光卡');
assert.ok(foodCard, '需要至少一张10费以内的食物卡');

const battle = new PvpBattle({
  roomId: 999,
  teamBlue: [
    { userId: 1, nickname: 'blue-a' },
    { userId: 3, nickname: 'blue-b' },
  ],
  teamRed: [{ userId: 2, nickname: 'red-a' }],
  db,
});

assert.deepEqual(battle.publicResources(1), { sun: 10, food: 10 });
assert.deepEqual(battle.publicResources(3), { sun: 10, food: 10 });
assert.deepEqual(battle.publicResources(2), { sun: 10, food: 10 });

const sunResult = battle.deploy(1, {
  cardId: sunCard.id,
  lane: 0,
  col: 0,
  craftQuality: 4,
  strengthLv: 3,
});
assert.equal(sunResult.unit.team, 'player');
assert.equal(sunResult.unit.craftQuality, 4);
assert.equal(sunResult.unit.strengthLv, 3);
assert.equal(sunResult.resources.sun, 10 - Number(sunCard.cost));
assert.equal(sunResult.resources.food, 10);
assert.deepEqual(battle.publicResources(3), { sun: 10, food: 10 }, '同队玩家资源不得共用');

const foodResult = battle.deploy(2, {
  cardId: foodCard.id,
  lane: 4,
  col: 11,
  craftQuality: 2,
  strengthLv: 1,
});
assert.equal(foodResult.unit.team, 'enemy');
assert.equal(foodResult.resources.sun, 10);
assert.equal(foodResult.resources.food, 10 - Number(foodCard.cost));

const tickBefore = battle.engine.battleTick;
battle.tick(1.6);
assert.ok(battle.engine.battleTick > tickBefore, '服务端必须独立推进战斗，不依赖浏览器 requestAnimationFrame');
assert.equal(
  battle.publicResources(1).sun,
  Math.min(20, 11 - Number(sunCard.cost)),
  '阳光应按服务端时间恢复',
);
assert.equal(
  battle.publicResources(2).food,
  Math.min(20, 11 - Number(foodCard.cost)),
  '食物应按服务端时间恢复',
);

// 蓝方装备并释放基地治疗：技能、MP和冷却均由服务端结算。
battle.engine.projectiles.length = 0;
for (const unit of battle.engine.units) {
  unit.atk = 0;
  unit.atkSpeed = 0;
  unit.atkTimer = 999;
}

battle.setSkillLoadout(1, [504, 503, 505, null, null, null], 120);
battle.engine.heroHp = 2700;
const blueHealCast = battle.castSkill(1, { skillId: 504 });
assert.equal(blueHealCast.team, 'blue');
assert.ok(blueHealCast.skill.mp < 120);
battle.tick(2);
assert.equal(battle.engine.heroHp, 2900, '蓝方基地治疗必须作用于蓝方基地');
assert.ok(battle.publicSkillState(1).cooldowns[504] > 0);

// 红方同一技能必须在镜像视角中治疗红方基地，不能误治蓝方。
battle.setSkillLoadout(2, [504, 503, null, null, null, null], 100);
battle.engine.enemyHeroHp = 2600;
const redHealCast = battle.castSkill(2, { skillId: 504 });
assert.equal(redHealCast.team, 'red');
battle.tick(2);
assert.equal(battle.engine.enemyHeroHp, 2800, '红方基地治疗必须作用于红方基地');
assert.equal(battle.engine.heroHp, 2900, '红方技能不得修改蓝方基地');

// 红方冻结技能应冻结蓝方单位，不能冻结己方单位。
const blueUnit = battle.engine.units.find((unit) => unit.team === 'player');
const redUnit = battle.engine.units.find((unit) => unit.team === 'enemy');
assert.ok(blueUnit && redUnit);
battle.castSkill(2, { skillId: 503 });
battle.tick(2);
assert.ok(blueUnit.frozenUntil > battle.engine.time, '红方冻结技能应命中蓝方单位');
assert.ok(!redUnit.frozenUntil || redUnit.frozenUntil <= battle.engine.time, '红方单位不应被冻结');

battle.setSkillLoadout(3, [null, null, null, null, null, null], 100);
assert.throws(
  () => battle.castSkill(3, { skillId: 504 }),
  /未装备/,
  '服务端必须拒绝未装备技能',
);

const snapshot = battle.snapshot();
assert.equal(snapshot.status, 'playing');
assert.ok(snapshot.resourcesByUser['1']);
assert.ok(snapshot.resourcesByUser['2']);
assert.ok(snapshot.resourcesByUser['3']);
assert.ok(snapshot.skillsByUser['1']);
assert.ok(snapshot.skillsByUser['2']);
assert.equal(snapshot.units.length, 2);
assert.notDeepEqual(snapshot.resourcesByUser['1'], snapshot.resourcesByUser['3']);

assert.throws(
  () => battle.deploy(1, { cardId: sunCard.id, lane: 0, col: 11 }),
  /己方半场/,
  '蓝方不能部署到红方半场',
);
assert.throws(
  () => battle.deploy(2, { cardId: foodCard.id, lane: 0, col: 0 }),
  /己方半场/,
  '红方不能部署到蓝方半场',
);

console.log('PVP authority verification passed:', {
  sunCard: sunCard.name,
  foodCard: foodCard.name,
  units: snapshot.units.length,
  time: snapshot.t,
  blueMp: snapshot.skillsByUser['1'].mp,
  redMp: snapshot.skillsByUser['2'].mp,
});

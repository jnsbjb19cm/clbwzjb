import assert from 'node:assert/strict';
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

const snapshot = battle.snapshot();
assert.equal(snapshot.status, 'playing');
assert.ok(snapshot.resourcesByUser['1']);
assert.ok(snapshot.resourcesByUser['2']);
assert.ok(snapshot.resourcesByUser['3']);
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
});

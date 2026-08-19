import assert from 'node:assert/strict';
import { getPvpCardDb } from '../server/battle/PvpCardDb.js';
import { PvpBattle } from '../server/battle/PvpBattle.js';
import { installPvpGameplayFinal } from '../server/battle/PvpGameplayInstall.js';
import { installPvpCombatPolishFinal } from '../server/battle/PvpCombatPolishFinal.js';
import { installPvpSpecialSymmetryFinal } from '../server/battle/PvpSpecialSymmetryFinal.js';
import { installPvpBaseDamageSymmetryFinal } from '../server/battle/PvpBaseDamageSymmetryFinal.js';
import { BattleUnit } from '../src/battle/BattleUnit.js';

installPvpGameplayFinal();
installPvpCombatPolishFinal();
installPvpSpecialSymmetryFinal();
installPvpBaseDamageSymmetryFinal();
const db = getPvpCardDb();
const battle = new PvpBattle({
  roomId: 401,
  teamBlue: [
    { userId: 1, nickname: 'blue-a' },
    { userId: 3, nickname: 'blue-b' },
  ],
  teamRed: [{ userId: 2, nickname: 'red-a' }],
  db,
});

battle.tick(0.05);
const neutral = battle.engine.units.filter((unit) => unit.pvpNeutral);
assert.equal(neutral.length, 10, '中间两列 × 五行应生成10个中立冰山');
assert.deepEqual([...new Set(neutral.map((unit) => Math.round(unit.col)))], [5, 6]);
assert.ok(neutral.every((unit) => unit.cardId === 1000 && unit.team === 'neutral'));

for (const [team, column] of [['blue', 5], ['red', 6]]) {
  const pillar = neutral.find((unit) => unit.lane === 0 && Math.round(unit.col) === column);
  const hpBefore = pillar.hp;
  battle.withTeamPerspective(team, () => {
    battle.engine.skills.damageInRadius(0, column, 0, 10);
  });
  assert.ok(pillar.hp < hpBefore, `${team} damage skills must affect neutral pillars`);
}

const blueHpBefore = battle.engine.heroHp;
const redHpBefore = battle.engine.enemyHeroHp;
assert.equal(battle.engine.damageBase('player', 25), 25);
assert.equal(battle.engine.damageBase('enemy', 30), 30);
assert.equal(battle.engine.heroHp, blueHpBefore - 25, '红方必须能伤害蓝方基地');
assert.equal(battle.engine.enemyHeroHp, redHpBefore - 30, '蓝方必须能伤害红方基地');
battle.engine.heroHp = blueHpBefore;
battle.engine.enemyHeroHp = redHpBefore;

const timingAttacker = new BattleUnit({
  card: db.getById(1),
  lane: 0,
  col: 2,
  team: 'player',
});
timingAttacker.atkTimer = 0;
battle.engine.units.push(timingAttacker);
battle.engine.tryAttack(timingAttacker);
assert.ok(
  battle.engine._pendingAttackReleases?.some((entry) => entry.sourceUid === timingAttacker.uid),
  'PVP权威服务器必须在攻击动画出手帧结算，而不是立即结算',
);
battle.engine._pendingAttackReleases = [];
battle.engine.units = battle.engine.units.filter((unit) => unit.uid !== timingAttacker.uid);

// 独立固定期望：所有高抛卡在无头 PVP 服务器也必须和 DragonBones 源出手帧一致，
// 不能因为服务器不加载 PNG/动画 JSON 就退回统一 0.22s。
const calibratedThrowFrames = new Map([
  [9, 10],
  [17, 9],
  [20, 8],
  [54, 9],
  [70, 15],
  [72, 13],
  [82, 11],
]);
for (const [res, expectedFrame] of calibratedThrowFrames) {
  const throwCard = db.cards.find((card) => Number(card.res) === res);
  assert.ok(throwCard, `必须找到高抛卡 res=${res}`);
  const thrower = new BattleUnit({
    card: throwCard,
    lane: 1,
    col: 2,
    team: 'player',
  });
  const throwTarget = new BattleUnit({
    card: db.getById(2),
    lane: 1,
    col: 4,
    team: 'enemy',
  });
  thrower.atkTimer = 0;
  battle.engine.units.push(thrower, throwTarget);
  const throwStartedAt = battle.engine.time;
  assert.equal(battle.engine.tryAttack(thrower), true, `res=${res} 必须开始高抛攻击`);
  const throwRelease = battle.engine._pendingAttackReleases?.find((entry) => entry.sourceUid === thrower.uid);
  assert.ok(throwRelease, `res=${res} 必须排队权威出手事件`);
  assert.equal(throwRelease.trajectory, 'parabola', `res=${res} 必须使用抛物线轨迹`);
  assert.equal(throwRelease.releaseFrame, expectedFrame, `res=${res} 权威 releaseFrame`);
  assert.equal(throwRelease.releaseSource, 'dragonbones-throw-apex-20260810', `res=${res} releaseSource`);
  assert.ok(
    Math.abs(throwRelease.at - (throwStartedAt + expectedFrame / 24)) < 1e-9,
    `res=${res} 权威出手时间错误: ${throwRelease.at - throwStartedAt}s`,
  );
  battle.engine._pendingAttackReleases = (battle.engine._pendingAttackReleases ?? []).filter(
    (entry) => entry.sourceUid !== thrower.uid,
  );
  battle.engine.units = battle.engine.units.filter((unit) => unit !== thrower && unit !== throwTarget);
}

const cards = db.cards.filter((card) => !card.isActiveSkill?.() && Number(card.type) !== 4);
const staticCard = cards.find((card) => Number(card.moveSpeed) === 0 && Number(card.cost) > 0 && Number(card.cost) <= 10);
const movableCard = cards.find((card) => Number(card.moveSpeed) > 0 && Number(card.cost) > 0 && Number(card.cost) <= 10);
assert.ok(staticCard, '需要一张10费以内不可移动卡牌');
assert.ok(movableCard, '需要一张10费以内可移动卡牌');

for (const userId of [1, 2, 3]) {
  const resource = battle.resourcesOf(userId);
  resource.sun = 99;
  resource.food = 99;
}

battle.deploy(1, { cardId: staticCard.id, lane: 0, col: 0 });
const stacked = battle.deploy(1, { cardId: movableCard.id, lane: 0, col: 0 });
assert.equal(stacked.unit.team, 'player', '可移动单位应能叠在己方不可移动单位格子上');
const stackedMovable = battle.deploy(1, { cardId: movableCard.id, lane: 0, col: 0 });
assert.equal(stackedMovable.unit.team, 'player', '可移动单位也应能叠在己方可移动单位格子上');

const movableOnly = battle.deploy(1, { cardId: movableCard.id, lane: 1, col: 1 });
assert.equal(movableOnly.unit.team, 'player');
const staticOverMovable = battle.deploy(1, { cardId: staticCard.id, lane: 1, col: 1 });
assert.equal(staticOverMovable.unit.team, 'player', '同格没有己方不可移动单位时，不可移动卡牌应能放在可移动单位上');
assert.throws(
  () => battle.deploy(1, { cardId: staticCard.id, lane: 1, col: 1 }),
  /已有.*不可移动|已有单位/,
  '同格已有己方不可移动单位时才应阻止再次放置不可移动卡牌',
);

battle.deploy(1, { cardId: staticCard.id, lane: 1, col: 4 });
assert.throws(
  () => battle.deploy(1, { cardId: movableCard.id, lane: 2, col: 4 }),
  /靠基地3列/,
  '蓝方可移动卡牌不能放第5列',
);
assert.throws(
  () => battle.deploy(1, { cardId: staticCard.id, lane: 2, col: 5 }),
  /己方5列|己方半场|5列/,
  '蓝方不可移动卡牌只能放己方0-4列的5x5区域',
);

battle.deploy(2, { cardId: staticCard.id, lane: 3, col: 7 });
battle.deploy(2, { cardId: movableCard.id, lane: 4, col: 9 });
assert.throws(
  () => battle.deploy(2, { cardId: movableCard.id, lane: 4, col: 7 }),
  /靠基地3列/,
  '红方可移动卡牌只能放9-11列',
);
assert.throws(
  () => battle.deploy(2, { cardId: staticCard.id, lane: 2, col: 6 }),
  /己方5列|己方半场|5列/,
  '红方不可移动卡牌只能放己方7-11列的5x5区域',
);

for (const cardId of [7, 30]) {
  const attacker = new BattleUnit({
    card: db.getById(cardId),
    lane: 2,
    col: 2,
    team: 'player',
  });
  const victim = new BattleUnit({
    card: db.getById(2),
    lane: 2,
    col: 3,
    team: 'enemy',
  });
  attacker.atkTimer = 0;
  battle.engine.units.push(attacker, victim);
  const hpBefore = victim.hp;
  assert.equal(battle.engine.tryAttack(attacker), true, `card ${cardId} must start a melee attack`);
  for (let step = 0; step < 80 && victim.hp === hpBefore; step += 1) {
    battle.engine.tick(0.05);
  }
  assert.ok(victim.hp < hpBefore, `card ${cardId} must deal damage at its release frame`);
  battle.engine.units = battle.engine.units.filter((unit) => unit !== attacker && unit !== victim);
  battle.engine._pendingAttackReleases = (battle.engine._pendingAttackReleases ?? []).filter(
    (action) => action.sourceUid !== attacker.uid,
  );
}

battle.setSkillLoadout(2, [503, 504, 505, null, null, null], 100);
const cast = battle.castSkill(2, { skillId: 503 });
assert.equal(cast.team, 'red');
battle.tick(1);
assert.ok(
  battle.engine.units.filter((unit) => unit.pvpNeutral).every((unit) => unit.team === 'neutral'),
  '红方技能切换视角后不得把中立冰山改成敌我阵营',
);

const redNinja = new BattleUnit({
  card: db.getById(28),
  lane: 2,
  col: 8,
  team: 'enemy',
});
redNinja.alive = false;
battle.engine.units.push(redNinja);
const redSlimeBefore = battle.engine.units.filter((unit) => unit.cardId === 29 && unit.team === 'enemy').length;
battle.engine.onUnitDeath(redNinja);
const redSlimeAfter = battle.engine.units.filter((unit) => unit.cardId === 29 && unit.team === 'enemy').length;
assert.equal(redSlimeAfter - redSlimeBefore, 2, '红方软泥忍者死亡也必须生成2只红方小软泥');

const snapshot = battle.snapshot();
assert.equal(snapshot.players.length, 3, '快照应带双方玩家站柱数据');
assert.equal(snapshot.neutralIce.cardId, 1000);
assert.equal(snapshot.specialAuditVersion, 'pvp-specials-v4');
assert.ok(snapshot.visualEvents.some((event) => event.kind === 'skill' && event.team === 'red'));
assert.ok(snapshot.units.some((unit) => unit.neutral && unit.animState === 'default'));
assert.ok(snapshot.units.every((unit) => 'velocityCol' in unit && 'animState' in unit));

console.log('PVP combat polish verification passed:', {
  neutralIce: neutral.length,
  symmetricBaseDamage: true,
  staticCard: staticCard.name,
  movableCard: movableCard.name,
  attackReleaseQueued: true,
  calibratedThrowReleases: Object.fromEntries(calibratedThrowFrames),
  redDeathSummons: redSlimeAfter - redSlimeBefore,
  players: snapshot.players.length,
  visualEvents: snapshot.visualEvents.length,
});
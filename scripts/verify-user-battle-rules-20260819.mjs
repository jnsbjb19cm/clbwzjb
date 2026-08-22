import assert from 'node:assert/strict';
import { installPvpGameplayFinal } from '../server/battle/PvpGameplayInstall.js';
import { PvpBattle } from '../server/battle/PvpBattle.js';
import { CoopBossBattle } from '../server/battle/CoopBossBattle.js';
import { getPvpCardDb } from '../server/battle/PvpCardDb.js';
import { BattleUnit } from '../src/battle/BattleUnit.js';

installPvpGameplayFinal();

const db = getPvpCardDb();
const failures = [];

async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`FAIL ${name}: ${error?.message ?? error}`);
  }
}

function grantResources(battle, userId) {
  const resource = battle.resourcesOf(userId);
  resource.sun = 999;
  resource.food = 999;
}

function makeUnit(cardId, lane, col, team, instance = undefined) {
  return new BattleUnit({ card: db.getById(cardId), lane, col, team, instance });
}

await check('BOSS commander is invisible to ordinary targeting and movement', () => {
  const battle = new CoopBossBattle({
    roomId: 801,
    members: [{ userId: 1, nickname: '测试玩家' }],
    db,
    bossId: 'boss_dot',
    difficulty: '简单',
  });
  const attacker = makeUnit(1, 3, 2, 'player');
  attacker.uid = 880001;
  battle.engine.units.push(attacker);
  assert.equal(battle.bossUnit.bossCommanderOnly, true, 'precondition: 痴情的多特应为 commander-only');
  assert.equal(
    battle.engine.isValidEnemyTarget(attacker, battle.bossUnit),
    false,
    '普通攻击索敌不得把痴情的多特当成敌方单位',
  );
  assert.equal(
    battle.engine.blocksMovement(battle.bossUnit, attacker),
    false,
    '痴情的多特不得阻挡普通单位移动',
  );

  attacker.atkTimer = 0;
  assert.equal(battle.engine.tryAttack(attacker), true, '同行没有普通敌军时应按基地攻击逻辑发起攻击');
  const release = battle.engine._pendingAttackReleases?.find((item) => item.sourceUid === attacker.uid);
  assert.equal(release?.targetBase, 'enemy', '普通远程攻击应保持 enemy-base 目标协议');
  battle.engine.time = Number(release.at);
  battle.engine.tick(0);
  const projectile = battle.engine.projectiles.find((item) => Number(item.sourceUid) === attacker.uid);
  assert.ok(projectile, '基地攻击应产生子弹');
  assert.equal(projectile.targetBase, 'enemy', '子弹必须继续飞向敌方基地入口');
  assert.equal(projectile.targetUid, null, '基地子弹不得被改写成追踪 BOSS commander');
  assert.equal(Number(projectile.hitLane), attacker.lane, '基地子弹必须保持攻击者所在行');
});

await check('Flying Shoe first natural contact stuns exactly one Giant and both resume combat', () => {
  const battle = new PvpBattle({
    roomId: 802,
    teamBlue: [{ userId: 1, nickname: '蓝方', team: 'blue' }],
    teamRed: [{ userId: 2, nickname: '红方', team: 'red' }],
    db,
  });
  const shoe = makeUnit(23, 2, 2.0, 'player');
  const giant = makeUnit(5, 2, 3.0, 'enemy');
  const second = makeUnit(6, 2, 3.05, 'enemy');
  shoe.uid = 881001;
  giant.uid = 881002;
  second.uid = 881003;
  shoe.atkTimer = 0;
  giant.atkTimer = 0;
  second.atkTimer = 0;
  battle.engine.units = [shoe, giant, second];

  for (let i = 0; i < 80 && !shoe._firstContactStun; i += 1) battle.tick(0.05);
  assert.equal(shoe._firstContactStun, true, '必须通过真实 tick/移动首次相遇触发首碰特殊');
  const stunned = [giant, second].filter((unit) => Number(unit.stunnedUntil) > battle.engine.time);
  assert.equal(stunned.length, 1, '每只飞鞋怪一生只应击晕第一次遇到的一个单位');
  assert.equal(stunned[0].uid, giant.uid, '同一接触窗口应确定性选择最先遇到的巨头怪');
  const firstStunUntil = giant.stunnedUntil;

  second.alive = false;
  const shoeHpBefore = shoe.hp;
  const giantHpBefore = giant.hp;
  for (let i = 0; i < 140; i += 1) battle.tick(0.05);
  assert.equal(shoe._firstContactStun, true, '后续战斗不得重置首碰一次性标记');
  assert.equal(giant.stunnedUntil, firstStunUntil, '后续普通攻击不得再次刷新首碰眩晕');
  assert.ok(
    shoe.hp < shoeHpBefore || giant.hp < giantHpBefore,
    '首碰特殊结束后飞鞋怪与巨头怪必须恢复正常攻击循环',
  );
});

await check('Multiplayer placement keeps original movable rules and own 5x5 for immobile cards', () => {
  const battle = new PvpBattle({
    roomId: 803,
    teamBlue: [{ userId: 1, nickname: '蓝方', team: 'blue' }],
    teamRed: [{ userId: 2, nickname: '红方', team: 'red' }],
    db,
  });
  grantResources(battle, 1);
  grantResources(battle, 2);

  const firstMovable = battle.deploy(1, { cardId: 3, lane: 0, col: 1 });
  assert.equal(firstMovable.unit.cardId, 3);
  assert.throws(
    () => battle.deploy(1, { cardId: 5, lane: 0, col: 1 }),
    /已有己方可移动|已有.*可移动/,
    '可移动卡沿用原规则：同格已有己方可移动单位时不能再放第二张',
  );
  assert.throws(
    () => battle.deploy(1, { cardId: 3, lane: 1, col: 3 }),
    /靠基地3列|前三列/,
    '蓝方可移动卡仍必须限制在 0..2',
  );
  assert.throws(
    () => battle.deploy(2, { cardId: 3, lane: 1, col: 8 }),
    /靠基地3列|前三列/,
    '红方可移动卡仍必须限制在 9..11',
  );

  const blueFixed = battle.deploy(1, { cardId: 1, lane: 2, col: 4 });
  const redFixed = battle.deploy(2, { cardId: 1, lane: 2, col: 7 });
  assert.equal(blueFixed.unit.cardId, 1, '蓝方不可移动卡应允许己方5x5最外列 col=4');
  assert.equal(redFixed.unit.cardId, 1, '红方不可移动卡应允许己方5x5最外列 col=7');
  assert.throws(
    () => battle.deploy(1, { cardId: 1, lane: 3, col: 5 }),
    /己方5列|己方半场|5列/,
    '蓝方不可移动卡不得越出己方 0..4 的5x5区域',
  );
  assert.throws(
    () => battle.deploy(2, { cardId: 1, lane: 3, col: 6 }),
    /己方5列|己方半场|5列/,
    '红方不可移动卡不得越出己方 7..11 的5x5区域',
  );

  const ownFixedForMovable = battle.deploy(1, { cardId: 1, lane: 4, col: 2 });
  const movableOnOwnFixed = battle.deploy(1, { cardId: 3, lane: 4, col: 2 });
  assert.ok(ownFixedForMovable.unit && movableOnOwnFixed.unit, '己方不可移动卡不应阻止可移动卡按原规则放置');
  assert.throws(
    () => battle.deploy(1, { cardId: 5, lane: 4, col: 2 }),
    /已有己方可移动|已有.*可移动/,
    '同格已经有己方可移动单位后必须阻止第二张可移动卡',
  );

  const movableForFixed = battle.deploy(1, { cardId: 3, lane: 4, col: 0 });
  const fixedOnMovable = battle.deploy(1, { cardId: 2, lane: 4, col: 0 });
  assert.ok(movableForFixed.unit && fixedOnMovable.unit, '可移动单位不得占用不可移动卡的放置资格');

  const enemyFixed = makeUnit(1, 1, 3, 'enemy');
  enemyFixed.uid = 883100;
  battle.engine.units.push(enemyFixed);
  assert.throws(
    () => battle.deploy(1, { cardId: 2, lane: 1, col: 3 }),
    /不可移动|已有/,
    '己方5x5内目标格已有任何不可移动卡牌时，普通不可移动卡不得叠放',
  );
});

await check('Alien Sentinel deploys onto an enemy cell, abducts it, then disappears', () => {
  const battle = new PvpBattle({
    roomId: 804,
    teamBlue: [{ userId: 1, nickname: '蓝方', team: 'blue' }],
    teamRed: [{ userId: 2, nickname: '红方', team: 'red' }],
    db,
  });
  grantResources(battle, 1);
  const victim = makeUnit(21, 3, 7, 'enemy');
  victim.uid = 884001;
  victim.hp = 2400;
  victim.maxHp = 2400;
  battle.engine.units.push(victim);

  const deployed = battle.deploy(1, { cardId: 38, lane: 3, col: 7 });
  assert.equal(deployed.unit.cardId, 38, '外星哨兵保留特殊例外：必须允许部署到有敌方单位的格子');
  const hp0 = victim.hp;
  for (let i = 0; i < 99; i += 1) battle.tick(0.05);
  assert.equal(victim.hp, hp0, 'T<5s 不得提前结算吸取伤害');
  for (let i = 0; i < 3; i += 1) battle.tick(0.05);
  assert.equal(victim.alive, false, 'T>=5s 必须由服务器权威吸走同格敌方不可移动目标');
  assert.equal(
    battle.engine.units.some((unit) => Number(unit.uid) === Number(deployed.unit.uid) && unit.alive),
    false,
    '吸取完成后外星哨兵必须消失',
  );
});

await check('BOSS minion batches scale 3/5 and place one card type in one free column', () => {
  const create = (difficulty, roomId) => new CoopBossBattle({
    roomId,
    members: [{ userId: roomId, nickname: '合作玩家' }],
    db,
    bossId: 'boss_dot',
    difficulty,
  });
  const spawnNextBatch = (battle) => {
    const before = new Set(battle.activeBossMinions().map((unit) => unit.uid));
    const interval = typeof battle.getBossMinionInterval === 'function'
      ? battle.getBossMinionInterval()
      : Number(battle.bossInfo.minionInterval) || 8;
    battle.bossMinionTimer = Math.max(0, interval - 0.025);
    battle.tick(0.05);
    return battle.activeBossMinions().filter((unit) => !before.has(unit.uid));
  };

  const easy = create('简单', 805);
  const easyBatch = spawnNextBatch(easy);
  assert.equal(easyBatch.length, 3, '简单难度一个普通召唤批次应出3个单位');

  const hard = create('困难', 806);
  const hardBatch = spawnNextBatch(hard);
  assert.equal(hardBatch.length, 5, '困难难度一个普通召唤批次应出5个单位');
  assert.ok(
    hardBatch.every((unit) => unit.craftQuality >= easyBatch[0].craftQuality && unit.star >= easyBatch[0].star),
    '更高难度召唤物的品质/星级不得低于简单难度',
  );
  assert.equal(easy.getBossMinionInterval(), 20, '简单难度每波固定间隔20秒');
  assert.equal(hard.getBossMinionInterval(), 20, '困难难度每波固定间隔20秒');

  const spread = create('简单', 807);
  const spreadFirst = spread.spawnBossMinionBatch();
  const spreadSecond = spread.spawnBossMinionBatch();
  assert.equal(spreadFirst.length, 3, '铺位回归前置：第一批应为3张');
  assert.equal(spreadSecond.length, 3, '铺位回归前置：第二批仍应为3张');
  const activeCells = spread.activeBossMinions().map((unit) => `${Math.floor(unit.lane)}:${Math.floor(unit.col)}`);
  assert.equal(
    new Set(activeCells).size,
    activeCells.length,
    `BOSS召唤物不得堆叠到同一格，当前格子=${activeCells.join(',')}`,
  );
  for (const [label, batch] of [['第一批', spreadFirst], ['第二批', spreadSecond]]) {
    assert.equal(new Set(batch.map((unit) => Number(unit.cardId))).size, 1, `${label}必须是同一种卡牌`);
    assert.equal(new Set(batch.map((unit) => Math.round(unit.col))).size, 1, `${label}必须在同一列`);
  }
  const firstType = spreadFirst[0];
  const secondType = spreadSecond[0];
  if (!firstType.isMovable() && !secondType.isMovable()) {
    assert.notEqual(
      Number(firstType.cardId),
      Number(secondType.cardId),
      '场上已有同类型不可移动卡牌时，下一波不得重复放置该类型',
    );
  }
});

if (failures.length) {
  console.error(`\n${failures.length} regression group(s) failed:`);
  for (const failure of failures) {
    console.error(`- ${failure.name}: ${failure.error?.stack ?? failure.error}`);
  }
  process.exitCode = 1;
} else {
  console.log('\nLatest multiplayer/BOSS battle rules verification passed.');
}

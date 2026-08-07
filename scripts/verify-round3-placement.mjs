import assert from 'node:assert/strict';
import { installPvpGameplayFinal } from '../server/battle/PvpGameplayInstall.js';
import { PvpBattle } from '../server/battle/PvpBattle.js';
import { CoopBossBattle } from '../server/battle/CoopBossBattle.js';
import { getPvpCardDb } from '../server/battle/PvpCardDb.js';

installPvpGameplayFinal();
const { BattleUnit } = await import('../src/battle/BattleUnit.js');

const db = getPvpCardDb();
const blue = [{ userId: 1, nickname: '蓝方', team: 'blue' }];
const red = [{ userId: 2, nickname: '红方', team: 'red' }];

function addEnemyAt(engine, lane, col) {
  const enemy = new BattleUnit({ card: db.getById(5), lane, col, team: 'enemy' });
  enemy.uid = 990001 + engine.units.length;
  engine.units.push(enemy);
  return enemy;
}

function grantResources(battle, userId) {
  const resource = battle.resourcesOf(userId);
  resource.sun = 100;
  resource.food = 100;
}

const battle = new PvpBattle({ roomId: 301, teamBlue: blue, teamRed: red, db });
grantResources(battle, 1);
addEnemyAt(battle.engine, 0, 0);

// 领域规则：敌方单位永远不影响己方部署；移动卡前三列可在所有位置重复部署；
// 不可移动卡只会被己方不可移动卡占位。
const movable = battle.deploy(1, { cardId: 3, lane: 0, col: 0 });
assert.equal(movable.unit.cardId, 3, '敌方单位所在格仍应允许己方可移动单位放置');
const fixed = battle.deploy(1, { cardId: 1, lane: 0, col: 0 });
assert.equal(fixed.unit.cardId, 1, '己方不可移动单位应允许与己方可移动单位同格');
const secondMovable = battle.deploy(1, { cardId: 3, lane: 0, col: 0 });
assert.equal(secondMovable.unit.cardId, 3, '前三列内已有单位也不能阻止己方可移动卡部署');
assert.throws(
  () => battle.deploy(1, { cardId: 1, lane: 0, col: 0 }),
  /不可移动|已有单位/,
  '同格第二个己方不可移动单位应被阻止',
);
assert.throws(
  () => battle.deploy(1, { cardId: 3, lane: 1, col: 3 }),
  /靠基地3列/,
  '蓝方可移动单位不能放到第4列',
);

const redBattle = new PvpBattle({ roomId: 302, teamBlue: blue, teamRed: red, db });
grantResources(redBattle, 2);
assert.throws(
  () => redBattle.deploy(2, { cardId: 3, lane: 1, col: 8 }),
  /靠基地3列/,
  '红方可移动单位只能使用靠红方基地的9-11列',
);
redBattle.deploy(2, { cardId: 3, lane: 1, col: 9 });
redBattle.deploy(2, { cardId: 3, lane: 1, col: 9 });
redBattle.deploy(2, { cardId: 1, lane: 1, col: 9 });

const boss = new CoopBossBattle({
  roomId: 303,
  members: [{ userId: 3, nickname: '合作玩家', team: 'blue' }],
  db,
  bossId: 'boss_dot',
  difficulty: '简单',
});
grantResources(boss, 3);
addEnemyAt(boss.engine, 4, 1);
boss.deploy(3, { cardId: 3, lane: 4, col: 1 });
boss.deploy(3, { cardId: 3, lane: 4, col: 1 });
boss.deploy(3, { cardId: 1, lane: 4, col: 1 });
assert.throws(
  () => boss.deploy(3, { cardId: 3, lane: 4, col: 4 }),
  /靠基地3列/,
  '多人BOSS同样执行移动卡前三列规则',
);

// 权威战斗攻击间隔必须至少覆盖完整攻击动画，避免动画不断被重置。
const attacker = battle.engine.units.find((unit) => unit.cardId === 3 && unit.team === 'player');
const target = battle.engine.units.find((unit) => unit.team === 'enemy');
attacker.col = 0;
target.col = 1;
attacker.atkTimer = 0;
const attacked = battle.engine.tryAttack(attacker);
assert.equal(attacked, true, '测试单位应能发起攻击');
assert.ok(attacker.atkTimer >= 2.55, '权威模式攻击冷却不得快于动画安全下限');

console.log('Round-three placement and attack pacing verification passed.');

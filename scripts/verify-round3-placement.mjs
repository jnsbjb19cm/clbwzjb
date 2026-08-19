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

function addEnemyAt(engine, lane, col, cardId = 5) {
  const enemy = new BattleUnit({ card: db.getById(cardId), lane, col, team: 'enemy' });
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

const movable = battle.deploy(1, { cardId: 3, lane: 0, col: 0 });
assert.equal(movable.unit.cardId, 3, '敌方单位所在格仍应允许己方可移动单位放置');
const fixed = battle.deploy(1, { cardId: 1, lane: 0, col: 0 });
assert.equal(fixed.unit.cardId, 1, '不可移动单位应允许与可移动单位同格');
const secondMovable = battle.deploy(1, { cardId: 5, lane: 0, col: 0 });
assert.equal(secondMovable.unit.cardId, 5, '可移动卡唯一位置限制是靠己方三列，同格可继续放置');
assert.throws(
  () => battle.deploy(1, { cardId: 2, lane: 0, col: 0 }),
  /不可移动|已有/,
  '目标格已有不可移动卡时，第二张普通不可移动卡必须被阻止',
);
assert.throws(
  () => battle.deploy(1, { cardId: 3, lane: 1, col: 3 }),
  /靠基地3列/,
  '蓝方可移动单位不能放到第4列',
);
const blueFixedEdge = battle.deploy(1, { cardId: 1, lane: 3, col: 4 });
assert.equal(blueFixedEdge.unit.cardId, 1, '蓝方不可移动卡应允许己方5x5边缘 col=4');
assert.throws(
  () => battle.deploy(1, { cardId: 1, lane: 3, col: 5 }),
  /己方5列|己方半场|5列/,
  '蓝方不可移动卡只能放在己方0-4列',
);

const redBattle = new PvpBattle({ roomId: 302, teamBlue: blue, teamRed: red, db });
grantResources(redBattle, 2);
assert.throws(
  () => redBattle.deploy(2, { cardId: 3, lane: 1, col: 8 }),
  /靠基地3列/,
  '红方可移动单位只能使用靠红方基地的9-11列',
);
const redMovable = redBattle.deploy(2, { cardId: 3, lane: 1, col: 9 });
assert.equal(redMovable.unit.team, 'enemy', '红方单位必须映射到 enemy 阵营');
const redSecondMovable = redBattle.deploy(2, { cardId: 5, lane: 1, col: 9 });
assert.equal(redSecondMovable.unit.cardId, 5, '红方同格第二个可移动单位也应允许');
const redFixed = redBattle.deploy(2, { cardId: 1, lane: 1, col: 9 });
assert.equal(redFixed.unit.cardId, 1, '红方不可移动单位仍可与可移动单位同格');
const redFixedEdge = redBattle.deploy(2, { cardId: 1, lane: 2, col: 7 });
assert.equal(redFixedEdge.unit.cardId, 1, '红方不可移动卡应允许己方5x5边缘 col=7');
assert.throws(
  () => redBattle.deploy(2, { cardId: 1, lane: 2, col: 6 }),
  /己方5列|己方半场|5列/,
  '红方不可移动卡只能放在己方7-11列',
);

const boss = new CoopBossBattle({
  roomId: 303,
  members: [{ userId: 3, nickname: '合作玩家', team: 'blue' }],
  db,
  bossId: 'boss_dot',
  difficulty: '简单',
});
grantResources(boss, 3);
addEnemyAt(boss.engine, 4, 1);
const bossMovable = boss.deploy(3, { cardId: 3, lane: 4, col: 1 });
assert.equal(bossMovable.unit.cardId, 3, 'BOSS 模式敌方单位不能阻止己方可移动单位放置');
const bossSecondMovable = boss.deploy(3, { cardId: 5, lane: 4, col: 1 });
assert.equal(bossSecondMovable.unit.cardId, 5, 'BOSS 模式同格第二个可移动单位也应允许');
const bossFixed = boss.deploy(3, { cardId: 1, lane: 4, col: 1 });
assert.equal(bossFixed.unit.cardId, 1, 'BOSS 模式不可移动单位仍可与可移动单位同格');
assert.throws(
  () => boss.deploy(3, { cardId: 3, lane: 4, col: 4 }),
  /靠基地3列/,
  '多人BOSS同样执行移动卡前三列规则',
);
const bossFixedEdge = boss.deploy(3, { cardId: 1, lane: 3, col: 4 });
assert.equal(bossFixedEdge.unit.cardId, 1, '多人BOSS不可移动卡应允许己方5x5边缘');
assert.throws(
  () => boss.deploy(3, { cardId: 1, lane: 3, col: 5 }),
  /己方5列|5列/,
  '多人BOSS不可移动卡也必须限制在己方5x5',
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

// 蒲公英医生原始 atk=0 / atk_rate=0：高品质、高星和属性洗练也不能凭空获得1点攻击。
const doctor = new BattleUnit({
  card: db.getById(22),
  lane: 2,
  col: 1,
  team: 'player',
  instance: {
    craftQuality: 5,
    strengthLv: 14,
    attributeRoll: { atk: 20, hp: 20, cd: 20 },
  },
});
assert.equal(doctor.atk, 0, '蒲公英医生在任何强化状态下都必须保持0攻击');
assert.equal(Number(doctor.atkRate), 0, '蒲公英医生 atk_rate 必须保持0');
doctor.atkTimer = 0;
battle.engine.units.push(doctor);
assert.equal(battle.engine.tryAttack(doctor), false, 'atk_rate=0的治疗卡不能进入普通攻击链');

// 西瓜太郎等移动近战：起手时目标合法，则动画出手帧必须结算伤害；
// 目标在动画期间轻微移动不能把已成立攻击取消。
const meleeBattle = new PvpBattle({ roomId: 304, teamBlue: blue, teamRed: red, db });
const watermelon = new BattleUnit({ card: db.getById(7), lane: 2, col: 2, team: 'player' });
const meleeTarget = new BattleUnit({ card: db.getById(5), lane: 2, col: 3, team: 'enemy' });
watermelon.uid = 880001;
meleeTarget.uid = 880002;
watermelon.atkTimer = 0;
watermelon.moveSpeed = 0;
meleeTarget.moveSpeed = 0;
meleeBattle.engine.units.push(watermelon, meleeTarget);
const hpBefore = meleeTarget.hp;
assert.equal(meleeBattle.engine.tryAttack(watermelon), true, '西瓜太郎应成功进入攻击起手');
meleeTarget.col = 4.5;
for (let i = 0; i < 40 && meleeTarget.hp === hpBefore; i += 1) meleeBattle.engine.tick(0.05);
assert.ok(meleeTarget.hp < hpBefore, '西瓜太郎的近战伤害必须在动画出手帧结算');

console.log('Round-three placement, healer, melee and attack pacing verification passed.');
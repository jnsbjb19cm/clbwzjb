import assert from 'node:assert/strict';
import { CoopBossBattle } from '../server/battle/CoopBossBattle.js';
import { installCoopBossOwnerResourceFinal } from '../server/battle/CoopBossOwnerResourceFinal.js';
import { getPvpCardDb } from '../server/battle/PvpCardDb.js';
import { installPvpGameplayFinal } from '../server/battle/PvpGameplayInstall.js';
import { installPvpRound2Gameplay } from '../server/battle/PvpRound2Gameplay.js';
import { installRoomBossRound2Fix } from '../server/rooms/RoomBossRound2Fix.js';
import { RoomManager } from '../server/rooms/RoomManager.js';
import { BattleUnit } from '../src/battle/BattleUnit.js';

installPvpGameplayFinal();
installPvpRound2Gameplay();
installCoopBossOwnerResourceFinal();
installRoomBossRound2Fix();

const rooms = new RoomManager();
const created = rooms.createRoom({
  user: { id: 1, nickname: '房主', level: 20 },
  mode: 'boss',
  bossId: 'boss_dot',
  difficulty: '简单',
  size: '3v3',
});
assert.equal(created.name, '痴情的多特：简单', 'BOSS房间标题格式应为“名称：难度”');
const joined = rooms.joinRoom({
  roomId: created.id,
  user: { id: 2, nickname: '队友', level: 18 },
  preferredTeam: 'red',
});
assert.ok(joined.members.every((member) => member.team === 'blue'), '多人BOSS所有玩家应在同一合作阵营');

const db = getPvpCardDb();
const battle = new CoopBossBattle({
  roomId: created.id,
  members: joined.members,
  db,
  bossId: 'boss_dot',
  difficulty: '简单',
});
assert.equal(battle.mode, 'boss');
assert.equal(battle.teamOf(1), 'blue');
assert.equal(battle.teamOf(2), 'blue');
assert.equal(battle.snapshot().title, '痴情的多特：简单');
assert.equal(battle.bossUnit.maxHp, 5000, '简单难度BOSS生命应使用配置值');
assert.equal(battle.engine.wave.done, true, 'BOSS挑战不应混入普通无限波次');

// 痴情的多特是敌方后排指挥者：敌方自己的“第一列”映射到全局 col=11。
assert.equal(battle.bossUnit.cardId, 75, '痴情的多特必须使用剧毒巫师，不得再引用花生神射手18');
assert.equal(Number(battle.bossUnit.res), 75, '痴情的多特战场资源必须是剧毒巫师75');
assert.equal(battle.bossUnit.lane, 3, '痴情的多特必须在第四行');
assert.equal(battle.bossUnit.col, 11, '痴情的多特必须在敌方第一列（全局第12列）');
assert.equal(battle.bossUnit.isMovable(), false, '痴情的多特必须固定不移动');
assert.equal(battle.bossUnit.bossCommanderOnly, true, '痴情的多特只能指挥/放技能/出怪，不能普通攻击');
assert.ok(Number(battle.bossUnit.bossScale) >= 2, '痴情的多特必须使用显著放大的BOSS体型');

// 即便有玩家单位贴到脸上，指挥型 BOSS 也不能进入普通 attack/projectile 路径。
const commanderProbe = new BattleUnit({ card: db.getById(5), lane: battle.bossUnit.lane, col: battle.bossUnit.col, team: 'player' });
commanderProbe.uid = 919999;
battle.engine.units.push(commanderProbe);
battle.bossUnit.atkTimer = 0;
const projectileCountBeforeCommanderProbe = battle.engine.projectiles.length;
assert.equal(battle.engine.tryAttack(battle.bossUnit), false, '痴情的多特不得执行普通攻击');
assert.equal(battle.engine.projectiles.length, projectileCountBeforeCommanderProbe, '痴情的多特不得发射普通攻击子弹');
battle.engine.units = battle.engine.units.filter((unit) => unit.uid !== commanderProbe.uid);

const beforeP1 = battle.publicResources(1);
const beforeP2 = battle.publicResources(2);
battle.deploy(1, { cardId: 1, lane: 1, col: 4 });
assert.ok(battle.publicResources(1).sun < beforeP1.sun, '玩家1部署应只扣玩家1资源');
assert.deepEqual(battle.publicResources(2), beforeP2, '玩家2资源应保持独立');
assert.throws(
  () => battle.deploy(2, { cardId: 3, lane: 2, col: 4 }),
  /靠基地3列/,
  '可移动卡牌不能放在第4/5列',
);
battle.deploy(2, { cardId: 3, lane: 2, col: 2 });

const p2Resource = battle.resourcesOf(2);
p2Resource.sun = 6;
p2Resource.food = 4;
const fireDragon = new BattleUnit({ card: db.getById(56), lane: 2, col: 3, team: 'player' });
fireDragon.uid = 910001;
fireDragon.pvpOwnerUserId = 2;
const bossHpBeforeDragon = battle.bossUnit.hp;
battle.engine.units.push(fireDragon);
battle.engine.applyCardHit(fireDragon, battle.bossUnit, 10, { ranged: false });
assert.equal(bossHpBeforeDragon - battle.bossUnit.hp, 20, '多人BOSS中的火龙应叠加拥有者6+4点资源');

const baseRouteBefore = battle.bossUnit.hp;
const hiddenBaseBefore = battle.engine.enemyHeroHp;
const routed = battle.engine.damageBase('enemy', 37);
assert.equal(routed, 37, 'BOSS damage route must return actual dealt damage');
assert.equal(baseRouteBefore - battle.bossUnit.hp, 37, 'base-target damage must reduce BOSS hp');
assert.notEqual(battle.engine.enemyHeroHp, hiddenBaseBefore - 37, 'hidden pillar/base hp must not absorb BOSS damage');

// 跨行远程单位即使先得到“敌方基地”协议，也必须把子弹真实终点改为 BOSS 本体。
const ranged = new BattleUnit({ card: db.getById(1), lane: 0, col: 4, team: 'player' });
ranged.uid = 910002;
ranged.atkTimer = 0;
battle.engine.units.push(ranged);
assert.equal(battle.engine.tryAttack(ranged), true, 'cross-lane ranged card should schedule a BOSS/base attack');
const bossShotAction = battle.engine._pendingAttackReleases?.find((item) => item.sourceUid === ranged.uid);
assert.ok(bossShotAction?.targetBase === 'enemy', 'test precondition: initial target protocol should still be enemy base');
battle.engine.time = Number(bossShotAction.at);
battle.engine.tick(0);
const bossShot = battle.engine.projectiles.find((projectile) => Number(projectile.sourceUid) === ranged.uid);
assert.ok(bossShot, 'BOSS-routed ranged attack must create a projectile');
assert.equal(Number(bossShot.targetUid), Number(battle.bossUnit.uid), 'projectile must target visible BOSS uid, not hidden base');
assert.equal(Number(bossShot.hitLane), Number(battle.bossUnit.lane), 'projectile endpoint lane must be BOSS lane');
assert.equal(Number(bossShot.hitCol), Number(battle.bossUnit.col), 'projectile endpoint col must be BOSS col');
assert.equal(bossShot.targetBase, null, 'BOSS-routed projectile must not keep pillar/base target');

battle.setSkillLoadout(1, [503, null, null, null, null, null], 100);
const cast = battle.castSkill(1, { skillId: 503 });
assert.equal(cast.team, 'blue');
for (let i = 0; i < 30; i += 1) battle.tick(0.05);
assert.ok(battle.bossUnit.frozenUntil > 0, '合作玩家的全屏冻结技能应作用于共享BOSS');

const minionsBefore = battle.activeBossMinions().length;
const spawnInterval = Number(battle.bossInfo.minionInterval) || 8;
for (let t = 0; t < spawnInterval + 0.2; t += 0.1) battle.tick(0.1);
const minionsAfter = battle.activeBossMinions();
assert.ok(minionsAfter.length > minionsBefore, 'BOSS minion timer must summon at least one enemy unit');
assert.ok(minionsAfter.every((unit) => unit.team === 'enemy' && unit.pvpBossMinion), 'spawned BOSS minions must be authoritative enemy units');
assert.equal(battle.engine.wave.done, true, 'BOSS minion system must stay independent from normal PVE waves');

const bossSnapshot = battle.snapshot();
assert.equal(bossSnapshot.mode, 'boss');
assert.equal(bossSnapshot.players.length, 2);
assert.equal(bossSnapshot.boss.name, '痴情的多特');
assert.equal(bossSnapshot.boss.cardId, 75);
assert.equal(bossSnapshot.boss.lane, 3);
assert.equal(bossSnapshot.boss.col, 11);
assert.equal(bossSnapshot.boss.commanderOnly, true);
assert.ok(bossSnapshot.boss.displayScale >= 2);
assert.equal(bossSnapshot.heroHp.red, battle.bossUnit.hp, '红侧HUD应显示共享BOSS生命');
assert.ok(bossSnapshot.units.some((unit) => unit.bossMinion), 'snapshot must publish spawned BOSS minions');

battle.bossUnit.takeDamage(battle.bossUnit.hp, battle.engine.time);
battle.engine.onUnitDeath(battle.bossUnit);
battle.tick(0.05);
assert.equal(battle.status, 'finished');
assert.equal(battle.winner, 'blue', '击败共享BOSS后所有合作玩家获胜');

const losingBattle = new CoopBossBattle({
  roomId: 999,
  members: [{ userId: 3, nickname: '测试玩家' }],
  db,
  bossId: 'boss_gravo',
  difficulty: '普通',
});
assert.equal(losingBattle.bossUnit.maxHp, 7500, '普通难度应应用1.5倍生命倍率');
losingBattle.engine.heroHp = 0;
losingBattle.tick(0.05);
assert.equal(losingBattle.winner, 'red', '共享基地被击破时合作方失败');

console.log('Cooperative boss authority verification passed.');

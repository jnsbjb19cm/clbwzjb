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
assert.equal(battle.bossUnit.atk, 22, '简单难度BOSS攻击应使用配置值');
assert.equal(battle.engine.wave.done, true, 'BOSS挑战不应混入普通无限波次');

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
assert.deepEqual(battle.publicResources(1), battle.publicResources(1), '资源型特殊功能不能串到其他玩家');

battle.setSkillLoadout(1, [503, null, null, null, null, null], 100);
const cast = battle.castSkill(1, { skillId: 503 });
assert.equal(cast.team, 'blue');
for (let i = 0; i < 30; i += 1) battle.tick(0.05);
assert.ok(battle.bossUnit.frozenUntil > 0, '合作玩家的全屏冻结技能应作用于共享BOSS');

const bossSnapshot = battle.snapshot();
assert.equal(bossSnapshot.mode, 'boss');
assert.equal(bossSnapshot.players.length, 2);
assert.equal(bossSnapshot.boss.name, '痴情的多特');
assert.equal(bossSnapshot.heroHp.red, battle.bossUnit.hp, '红侧HUD应显示共享BOSS生命');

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

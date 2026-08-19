import assert from 'node:assert/strict';
import { CoopBossBattle } from '../server/battle/CoopBossBattle.js';
import { getPvpCardDb } from '../server/battle/PvpCardDb.js';
import { installPvpGameplayFinal } from '../server/battle/PvpGameplayInstall.js';
import { BattleUnit } from '../src/battle/BattleUnit.js';

installPvpGameplayFinal();

const db = getPvpCardDb();
const battle = new CoopBossBattle({
  roomId: 20260819,
  members: [{ userId: 1, nickname: 'targeting-regression' }],
  db,
  bossId: 'boss_dot',
  difficulty: '简单',
});

const boss = battle.bossUnit;
assert.equal(boss.lane, 3, 'precondition: 痴情的多特 stays on lane=3');
assert.equal(boss.col, 11, 'precondition: 痴情的多特 stays on col=11');
assert.equal(boss.bossCommanderOnly, true, 'precondition: 痴情的多特 is commander-only');

const shooter = new BattleUnit({ card: db.getById(1), lane: 3, col: 9.25, team: 'player' });
shooter.uid = 990001;
shooter.range = 99;
shooter.atkTimer = 0;
battle.engine.units.push(shooter);

assert.equal(
  battle.engine.isValidEnemyTarget(shooter, boss),
  false,
  'commander-only BOSS must never be a normal attack target',
);
assert.equal(
  battle.engine.blocksMovement(boss, shooter),
  false,
  'commander-only BOSS must never block normal unit movement',
);

const noMinionTarget = battle.engine.chooseTarget(shooter);
assert.equal(noMinionTarget?._isBase, true, 'without a normal enemy in lane, normal attack must fall through to enemy base');

const normalEnemy = new BattleUnit({ card: db.getById(5), lane: 3, col: 10.1, team: 'enemy' });
normalEnemy.uid = 990002;
normalEnemy.moveSpeed = 0;
battle.engine.units.push(normalEnemy);
assert.equal(
  battle.engine.chooseTarget(shooter)?.uid,
  normalEnemy.uid,
  'a normal same-lane enemy must be targeted instead of the commander model',
);

normalEnemy.alive = false;
shooter.atkTimer = 0;
assert.equal(battle.engine.tryAttack(shooter), true, 'base-bound ranged attack must still be scheduled');
const release = battle.engine._pendingAttackReleases?.find((item) => item.sourceUid === shooter.uid);
assert.equal(release?.targetBase, 'enemy', 'attack protocol must remain enemy-base targeting');
assert.equal(release?.targetUid, null, 'base attack must not be rewritten to commander uid before release');

battle.engine.time = Number(release.at);
battle.engine.tick(0);
const projectile = battle.engine.projectiles.find((item) => Number(item.sourceUid) === shooter.uid);
assert.ok(projectile, 'released ranged base attack must create a projectile');
assert.equal(projectile.targetBase, 'enemy', 'released projectile must keep the normal enemy-base target');
assert.equal(projectile.targetUid, null, 'released projectile must not target 痴情的多特');
assert.notEqual(Number(projectile.hitLane), Number(boss.lane), 'base projectile must not be forcibly rerouted to the commander lane');

const bossHpBefore = boss.hp;
const dealt = battle.engine.damageBase('enemy', 37);
assert.equal(dealt, 37, 'BOSS mode keeps the existing server-authoritative base damage route');
assert.equal(bossHpBefore - boss.hp, 37, 'enemy-base damage route must still reduce BOSS HP');

console.log('BOSS commander targeting regression: PASS');

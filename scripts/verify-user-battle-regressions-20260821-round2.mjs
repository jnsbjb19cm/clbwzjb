import assert from 'node:assert/strict';
import { CoopBossBattle } from '../server/battle/CoopBossBattle.js';
import { PvpBattle } from '../server/battle/PvpBattle.js';
import { getPvpCardDb } from '../server/battle/PvpCardDb.js';
import { installPvpGameplayFinal } from '../server/battle/PvpGameplayInstall.js';
import { installPvpCombatPolishFinal } from '../server/battle/PvpCombatPolishFinal.js';
import { BOSS_LIST } from '../src/data/bossList.js';
import { BattleUnit } from '../src/battle/BattleUnit.js';
import { Projectile } from '../src/battle/Projectile.js';
import {
  ENEMY_GRID_EDGE_FRAC,
  PLAYER_GRID_EDGE_FRAC,
} from '../src/battle/BattleConfig.js';

installPvpGameplayFinal();
installPvpCombatPolishFinal();

const db = getPvpCardDb();
const allowedBossCards = new Set([70, 27, 28, 21, 38, 35, 8, 20, 18, 31]);
const failures = [];

async function check(name, run) {
  try {
    await run();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.error(`FAIL ${name}: ${error.message}`);
  }
}

function createBossBattle(bossId, difficulty, roomId) {
  return new CoopBossBattle({
    roomId,
    members: [{ userId: roomId, nickname: 'regression-owner' }],
    db,
    bossId,
    difficulty,
  });
}

await check('BOSS batch is 3/5 copies of one card in one column', () => {
  for (const [difficulty, expectedCount, seed] of [
    ['\u7b80\u5355', 3, 92101],
    ['\u56f0\u96be', 5, 92102],
  ]) {
    for (const [index, boss] of BOSS_LIST.entries()) {
      const battle = createBossBattle(boss.id, difficulty, seed + index);
      const batch = battle.spawnBossMinionBatch();
      const normalBatch = batch.filter((unit) => Number(unit.cardId) !== 38);
      assert.equal(normalBatch.length, expectedCount, `${boss.id} ${difficulty} count`);
      assert.equal(new Set(normalBatch.map((unit) => Number(unit.cardId))).size, 1, `${boss.id} ${difficulty} card kind`);
      assert.equal(new Set(normalBatch.map((unit) => Math.round(unit.col))).size, 1, `${boss.id} ${difficulty} column`);
    }
  }
});

await check('every BOSS is commander-only and never a normal attacker', () => {
  for (const boss of BOSS_LIST) {
    assert.equal(boss.commanderOnly, true, `${boss.id} commanderOnly`);
    const battle = createBossBattle(boss.id, '\u7b80\u5355', 92200 + Number(boss.order));
    assert.equal(battle.bossUnit.bossCommanderOnly, true, `${boss.id} runtime bossCommanderOnly`);
    const projectileCount = battle.engine.projectiles.length;
    assert.equal(battle.engine.tryAttack(battle.bossUnit), false, `${boss.id} normal attack`);
    assert.equal(battle.engine.projectiles.length, projectileCount, `${boss.id} normal projectile`);
  }
});

await check('each BOSS has a distinct non-empty card pool from the approved ten cards', () => {
  const poolKeys = BOSS_LIST.map((boss) => {
    const pool = [...new Set((boss.minionCardIds ?? []).map(Number))].sort((a, b) => a - b);
    assert.ok(pool.length > 0, `${boss.id} empty pool`);
    assert.equal(pool.every((cardId) => allowedBossCards.has(cardId)), true, `${boss.id} unapproved card`);
    return pool.join(',');
  });
  assert.equal(new Set(poolKeys).size, BOSS_LIST.length, 'BOSS pools must be pairwise distinct');
});

await check('PVP and BOSS snapshots preserve quality, status effects, and the death animation window', () => {
  const battles = [
    new PvpBattle({
      roomId: 92301,
      teamBlue: [{ userId: 1, nickname: 'blue' }],
      teamRed: [{ userId: 2, nickname: 'red' }],
      db,
    }),
    createBossBattle('boss_dot', '\u7b80\u5355', 92302),
  ];

  for (const [index, battle] of battles.entries()) {
    const userId = index === 0 ? 1 : 92302;
    const deployed = battle.deploy(userId, {
      cardId: 18,
      lane: 0,
      col: 0,
      craftQuality: 5,
      strengthLv: 4,
    }).unit;
    const runtime = battle.engine.units.find((unit) => Number(unit.uid) === Number(deployed.uid));
    runtime.slowedUntil = battle.engine.time + 4;
    runtime.dots = [{ kind: 'poison', dps: 2, every: 1, until: battle.engine.time + 5 }];

    let data = battle.snapshot().units.find((unit) => Number(unit.uid) === Number(runtime.uid));
    assert.equal(data.craftQuality, 5, `${index ? "BOSS" : "PVP"} quality`);
    assert.equal(data.strengthLv, 4, `${index ? "BOSS" : "PVP"} strength`);
    assert.ok(Number(data.slowedUntil) > Number(battle.engine.time), `${index ? "BOSS" : "PVP"} slow`);
    assert.equal(data.dots?.[0]?.kind, 'poison', `${index ? "BOSS" : "PVP"} dots`);

    runtime.takeDamage(runtime.hp + 1, battle.engine.time);
    battle.engine.onUnitDeath(runtime);
    data = battle.snapshot().units.find((unit) => Number(unit.uid) === Number(runtime.uid));
    assert.ok(data, `${index ? "BOSS" : "PVP"} dying unit retained`);
    assert.equal(data.alive, false, `${index ? "BOSS" : "PVP"} alive flag`);
    assert.equal(data.animState ?? data.state, 'death', `${index ? "BOSS" : "PVP"} death state`);
    assert.ok(Number(data.deathUntil) > Number(battle.engine.time), `${index ? "BOSS" : "PVP"} death window`);
  }
});

await check('every BOSS rotates through at least three configured skills', () => {
  for (const boss of BOSS_LIST) {
    assert.ok(Array.isArray(boss.skillIds), `${boss.id} skillIds`);
    assert.ok(new Set(boss.skillIds.map(Number)).size >= 3, `${boss.id} skill variety`);
    const battle = createBossBattle(boss.id, '\u7b80\u5355', 92400 + Number(boss.order));
    for (let index = 0; index < boss.skillIds.length; index += 1) battle.castBossSpecial();
    const used = battle.visualEvents
      .filter((event) => event.kind === 'boss-skill')
      .map((event) => Number(event.skillId));
    assert.deepEqual(used, boss.skillIds.map(Number), `${boss.id} skill rotation`);
  }
});

await check('throwers ignore neutral obstacles while straight shots are still blocked', () => {
  const createShot = (trajectory, roomId) => {
    const battle = new PvpBattle({
      roomId,
      teamBlue: [{ userId: 1, nickname: 'blue' }],
      teamRed: [{ userId: 2, nickname: 'red' }],
      db,
    });
    battle.tick(0);
    const neutral = battle.engine.units.find(
      (unit) => unit.pvpNeutral && Number(unit.lane) === 0 && Number(unit.col) === 5,
    );
    const attacker = new BattleUnit({
      card: db.getById(70),
      lane: 0,
      col: 2,
      team: 'player',
      instance: { craftQuality: 1, strengthLv: 0 },
    });
    attacker.uid = ++battle.uidSeq;
    const target = new BattleUnit({
      card: db.getById(27),
      lane: 0,
      col: 8,
      team: 'enemy',
      instance: { craftQuality: 1, strengthLv: 0 },
    });
    target.uid = ++battle.uidSeq;
    battle.engine.units.push(attacker, target);
    battle.engine.projectiles.push(new Projectile({
      owner: 'player',
      lane: 0,
      startCol: 2,
      hitLane: 0,
      hitCol: 8,
      resolveCol: 8,
      damage: 20,
      trajectory,
      targetUid: target.uid,
      sourceUid: attacker.uid,
      sourceRes: 70,
    }));
    return { battle, neutral, target };
  };

  const lobbed = createShot('parabola', 92501);
  const lobbedNeutralHp = lobbed.neutral.hp;
  const lobbedTargetHp = lobbed.target.hp;
  lobbed.battle.engine.updateProjectiles(0.6);
  assert.equal(lobbed.neutral.hp, lobbedNeutralHp, 'parabola must pass neutral obstacle');
  assert.equal(lobbed.battle.engine.projectiles.length, 1, 'parabola should continue behind obstacle');
  lobbed.battle.engine.updateProjectiles(0.5);
  assert.ok(lobbed.target.hp < lobbedTargetHp, 'parabola should hit enemy behind obstacle');

  const straight = createShot('straight', 92502);
  const straightNeutralHp = straight.neutral.hp;
  straight.battle.engine.updateProjectiles(0.6);
  assert.ok(straight.neutral.hp < straightNeutralHp, 'straight projectile should still be blocked');
});

await check('movable units reach the base edge continuously without teleporting', () => {
  for (const [team, startCol, edge, roomId] of [
    ['player', 10.499, ENEMY_GRID_EDGE_FRAC, 92601],
    ['enemy', 0.501, PLAYER_GRID_EDGE_FRAC, 92602],
  ]) {
    const battle = new PvpBattle({
      roomId,
      teamBlue: [{ userId: 1, nickname: 'blue' }],
      teamRed: [{ userId: 2, nickname: 'red' }],
      db,
    });
    const unit = new BattleUnit({
      card: db.getById(27),
      lane: 4,
      col: startCol,
      team,
      instance: { craftQuality: 1, strengthLv: 0 },
    });
    unit.uid = ++battle.uidSeq;
    battle.engine.units.push(unit);
    const before = unit.col;
    battle.engine.updateUnitMovement(0.01);
    assert.ok(Math.abs(unit.col - before) < 0.1, `${team} first base step teleported`);
    assert.equal(unit.attackingBase, false, `${team} attacked before reaching edge`);
    for (let step = 0; step < 1000 && !unit.attackingBase; step += 1) {
      battle.engine.updateUnitMovement(0.02);
    }
    assert.equal(unit.attackingBase, true, `${team} never reached base`);
    assert.ok(Math.abs(unit.col - edge) < 1e-6, `${team} base edge`);
  }
});

if (failures.length) {
  console.error(`\n${failures.length} BOSS regression group(s) failed.`);
  process.exitCode = 1;
} else {
  console.log('\nBOSS regression round 2: PASS');
}

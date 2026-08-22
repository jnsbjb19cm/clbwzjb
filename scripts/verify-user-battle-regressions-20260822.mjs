import assert from 'node:assert/strict';
import { installPvpGameplayFinal } from '../server/battle/PvpGameplayInstall.js';
import { installPvpCombatPolishFinal } from '../server/battle/PvpCombatPolishFinal.js';
import { PvpBattle } from '../server/battle/PvpBattle.js';
import { CoopBossBattle } from '../server/battle/CoopBossBattle.js';
import { getPvpCardDb } from '../server/battle/PvpCardDb.js';
import { BattleUnit } from '../src/battle/BattleUnit.js';
import { getBossById } from '../src/data/bossList.js';

installPvpGameplayFinal();
installPvpCombatPolishFinal();

const db = getPvpCardDb();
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

function makeUnit(cardId, lane, col, team) {
  return new BattleUnit({
    card: db.getById(cardId),
    lane,
    col,
    team,
    instance: { craftQuality: 1, strengthLv: 0 },
  });
}

function createPvp(roomId) {
  return new PvpBattle({
    roomId,
    teamBlue: [{ userId: 1, nickname: 'blue' }],
    teamRed: [{ userId: 2, nickname: 'red' }],
    db,
  });
}

await check('the four later BOSS commanders use the requested unit art', () => {
  assert.equal(getBossById('boss_gravo')?.cardId, 76, 'Gravo must use Lieutenant with Blade');
  assert.equal(getBossById('boss_fire')?.cardId, 104, 'Fire Revenge must use Fireball Mage');
  assert.equal(getBossById('boss_forest')?.cardId, 118, 'Forest Counterattack must use Berserk Mage');
  assert.equal(getBossById('boss_ice')?.cardId, 77, 'Frozen Revenge must use Frost Archmage');
});

await check('a real multiplayer combat kill publishes a visible death window', () => {
  const battle = createPvp(2026082201);
  const attacker = makeUnit(5, 2, 2, 'player');
  const victim = makeUnit(27, 2, 3, 'enemy');
  attacker.uid = 982201;
  victim.uid = 982202;
  attacker.atkTimer = 0;
  victim.hp = 1;
  battle.engine.units = [attacker, victim];

  let deathSnapshot = null;
  for (let step = 0; step < 240 && !deathSnapshot; step += 1) {
    battle.tick(0.05);
    const data = battle.snapshot().units.find((unit) => Number(unit.uid) === victim.uid);
    if (data?.alive === false) deathSnapshot = data;
  }

  assert.ok(deathSnapshot, 'the naturally killed unit vanished before a death snapshot was emitted');
  assert.equal(deathSnapshot.animState ?? deathSnapshot.state, 'death');
  assert.ok(Number(deathSnapshot.deathUntil) > Number(battle.engine.time));
});

await check('Flying Shoe resumes attacking Helmet Giant in Gravo hard mode', () => {
  const battle = new CoopBossBattle({
    roomId: 2026082202,
    members: [{ userId: 1, nickname: 'owner' }],
    db,
    bossId: 'boss_gravo',
    difficulty: '\u56f0\u96be',
  });
  battle.bossInfo = { ...battle.bossInfo, minionCardIds: [27] };
  const actualBatch = battle.spawnBossMinionBatch();
  const helmet = actualBatch.find((unit) => Number(unit.cardId) === 27 && Number(unit.lane) === 2)
    ?? actualBatch.find((unit) => Number(unit.cardId) === 27);
  assert.ok(helmet?.pvpBossMinion, 'the hard-mode wave did not create an actual Helmet Giant minion');
  const shoe = makeUnit(23, helmet.lane, Number(helmet.col) - 1, 'player');
  shoe.uid = 982211;
  shoe.atkTimer = 0;
  helmet.atkTimer = 999;
  battle.engine.units = [battle.bossUnit, shoe, helmet];

  for (let step = 0; step < 100 && !shoe._firstContactStun; step += 1) battle.tick(0.05);
  assert.equal(shoe._firstContactStun, true, 'first contact did not trigger');
  const hpAfterContact = helmet.hp;
  const shoeStates = [];
  for (let step = 0; step < 240 && helmet.hp === hpAfterContact; step += 1) {
    battle.tick(0.05);
    const shoeSnapshot = battle.snapshot().units.find((unit) => Number(unit.uid) === shoe.uid);
    shoeStates.push(shoeSnapshot?.animState ?? shoeSnapshot?.state);
  }
  assert.ok(helmet.hp < hpAfterContact, 'Flying Shoe never resumed normal attacks against Helmet Giant');
  assert.ok(shoeStates.includes('attacking'), 'Flying Shoe dealt damage without publishing its attack animation');
});

await check('Meteor Rain and Firebird apply damage only after their cast visuals finish', () => {
  for (const [skillId, roomId] of [[517, 2026082217], [537, 2026082237]]) {
    const battle = createPvp(roomId);
    const target = makeUnit(27, 2, 8, 'enemy');
    target.uid = roomId + 100;
    target.atkTimer = 999;
    battle.engine.units = [target];
    battle.setSkillLoadout(1, [skillId, null, null, null, null, null], 999);
    const hpBefore = target.hp;
    const cast = battle.castSkill(1, { skillId });
    assert.equal(target.hp, hpBefore, `skill ${skillId} damaged immediately on cast`);

    const event = battle.snapshot().visualEvents.find(
      (effect) => Number(effect.id) === Number(cast.id),
    );
    assert.ok(event, `skill ${skillId} produced no authoritative cast animation`);
    const visualEnd = Number(event.startedAt) + Number(event.duration);
    while (battle.engine.time + 0.051 < visualEnd) {
      battle.tick(0.05);
      assert.equal(target.hp, hpBefore, `skill ${skillId} damaged before its animation ended`);
    }
    for (let step = 0; step < 8 && target.hp === hpBefore; step += 1) battle.tick(0.05);
    assert.ok(target.hp < hpBefore, `skill ${skillId} did not damage after its animation ended`);
  }
});

await check('BOSS Firebird also waits for its visual before damaging players', () => {
  const battle = new CoopBossBattle({
    roomId: 2026082257,
    members: [{ userId: 1, nickname: 'owner' }],
    db,
    bossId: 'boss_fire',
    difficulty: '中等',
  });
  const player = makeUnit(21, 2, 2, 'player');
  player.uid = 982257;
  player.atkTimer = 999;
  battle.engine.units.push(player);
  const hpBefore = player.hp;
  battle.castBossSpecial();
  const event = battle.visualEvents.at(-1);
  assert.equal(Number(event?.skillId), 537, 'Fire Revenge did not cast Firebird first');
  assert.equal(player.hp, hpBefore, 'BOSS Firebird damaged immediately on cast');
  const visualEnd = Number(event.startedAt) + Number(event.duration);
  while (battle.engine.time + 0.051 < visualEnd) {
    battle.tick(0.05);
    assert.equal(player.hp, hpBefore, 'BOSS Firebird damaged before its animation ended');
  }
  for (let step = 0; step < 8 && player.hp === hpBefore; step += 1) battle.tick(0.05);
  assert.ok(player.hp < hpBefore, 'BOSS Firebird did not damage after its animation ended');
});

if (failures.length) {
  console.error(`\n${failures.length} regression group(s) failed.`);
  process.exitCode = 1;
} else {
  console.log('\n2026-08-22 multiplayer/BOSS regression: PASS');
}

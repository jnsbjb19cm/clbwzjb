import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installPvpGameplayFinal } from '../server/battle/PvpGameplayInstall.js';
import { installPvpCombatPolishFinal } from '../server/battle/PvpCombatPolishFinal.js';
import { PvpBattle } from '../server/battle/PvpBattle.js';
import { CoopBossBattle } from '../server/battle/CoopBossBattle.js';
import { getPvpCardDb } from '../server/battle/PvpCardDb.js';
import { BattleUnit } from '../src/battle/BattleUnit.js';
import { BattleEngine } from '../src/battle/BattleEngine.js';

installPvpGameplayFinal();
installPvpCombatPolishFinal();
const db = getPvpCardDb();
const failures = [];

async function check(name, run) {
  try { await run(); console.log(`PASS ${name}`); }
  catch (error) { failures.push({ name, error }); console.error(`FAIL ${name}: ${error.message}`); }
}

let nextUid = 2_026_082_200;
function makeUnit(cardId, lane, col, team) {
  const unit = new BattleUnit({ card: db.getById(cardId), lane, col, team, instance: { craftQuality: 1, strengthLv: 0 } });
  unit.uid = ++nextUid;
  return unit;
}

function createPvp(roomId) {
  const battle = new PvpBattle({
    roomId,
    teamBlue: [{ userId: 1, nickname: 'blue' }],
    teamRed: [{ userId: 2, nickname: 'red' }],
    db,
  });
  for (const userId of [1, 2]) {
    const resources = battle.resourcesOf(userId);
    resources.sun = 9999;
    resources.food = 9999;
  }
  return battle;
}

function createBoss(difficulty = '简单', bossId = 'boss_dot', roomId = 2026082291) {
  return new CoopBossBattle({ roomId, members: [{ userId: 1, nickname: 'owner' }], db, bossId, difficulty });
}

await check('Flying Shoe keeps attacking the base after the first hit', () => {
  const battle = createPvp(2026082292);
  const shoe = makeUnit(23, 2, 11.45, 'player');
  shoe.attackingBase = true;
  shoe._firstContactStun = false;
  shoe.atkTimer = 0;
  battle.engine.units = [shoe];
  const hpBefore = battle.engine.enemyHeroHp;
  for (let step = 0; step < 500; step += 1) battle.tick(0.05);
  assert.ok(battle.engine.enemyHeroHp <= hpBefore - shoe.atk * 2, `expected at least two base hits, hp ${hpBefore} -> ${battle.engine.enemyHeroHp}`);
});

await check('enemy/BOSS Slime Ninja splits into two small slimes on death', () => {
  const battle = createBoss('困难', 'boss_gravo', 2026082293);
  const slime = makeUnit(28, 2, 9, 'enemy');
  slime.pvpBossMinion = true;
  slime.alive = false;
  slime.hp = 0;
  battle.engine.units.push(slime);
  battle.engine.onUnitDeath(slime);
  const children = battle.engine.units.filter((unit) => unit.alive && unit.team === 'enemy' && Number(unit.cardId) === 29);
  assert.equal(children.length, 2);
});

await check('movable cards may be stacked in the same deployment cell', () => {
  const battle = createPvp(2026082294);
  const first = battle.deploy(1, { cardId: 3, lane: 1, col: 1 });
  const second = battle.deploy(1, { cardId: 5, lane: 1, col: 1 });
  assert.equal(first.unit.cardId, 3);
  assert.equal(second.unit.cardId, 5);
});

await check('Alien Sentinel deploys on an enemy immobile cell and resolves at exactly 5 seconds', () => {
  const battle = createPvp(2026082295);
  const victim = makeUnit(21, 3, 7, 'enemy');
  victim.hp = 2400;
  victim.maxHp = 2400;
  battle.engine.units.push(victim);
  const deployed = battle.deploy(1, { cardId: 38, lane: 3, col: 7 });
  assert.equal(deployed.unit.cardId, 38);
  const deadline = battle.engine.time + 5;
  while (battle.engine.time + 0.051 < deadline) {
    battle.tick(0.05);
    assert.equal(victim.alive, true, 'victim was abducted before 5 seconds');
  }
  for (let step = 0; step < 3 && victim.alive; step += 1) battle.tick(0.05);
  assert.equal(victim.alive, false, 'victim was not abducted at 5 seconds');
  assert.equal(battle.engine.units.some((unit) => Number(unit.uid) === Number(deployed.unit.uid) && unit.alive), false, 'Sentinel did not disappear after the one-shot abduction');
});

await check('Tunnel Sapper and Burrowing Garlic emerge behind enemies before fighting back', () => {
  for (const [cardId, roomId] of [[41, 2026082298], [43, 2026082299]]) {
    const battle = createPvp(roomId);
    const digger = makeUnit(cardId, 2, 1, 'player');
    const rearGuard = makeUnit(27, 2, 9, 'enemy');
    rearGuard.atkTimer = 999;
    digger.atkTimer = 0;
    battle.engine.units = [digger, rearGuard];
    const baseHp = battle.engine.enemyHeroHp;

    for (let step = 0; step < 1200 && !digger._burrowEmerged; step += 1) battle.tick(0.05);
    assert.equal(digger._burrowEmerged, true, `${cardId} never emerged`);
    assert.equal(digger.attackingBase, false, `${cardId} incorrectly attacked the base on emergence`);
    assert.ok(digger.col > rearGuard.col, `${cardId} did not emerge behind the rear guard`);

    const hpBefore = rearGuard.hp;
    for (let step = 0; step < 800 && rearGuard.hp === hpBefore; step += 1) battle.tick(0.05);
    assert.ok(rearGuard.hp < hpBefore, `${cardId} never attacked from behind`);
    assert.equal(battle.engine.enemyHeroHp, baseHp, `${cardId} damaged the base before fighting the rear guard`);
  }
});

await check('enemy card deaths roll one real strengthening-powder drop only once', () => {
  const engine = new BattleEngine(db, 1, [], null, {
    trainingMode: false,
    lootEnabled: true,
    rng: () => 0,
  });
  const enemy = makeUnit(27, 2, 8, 'enemy');
  enemy.alive = false;
  enemy.hp = 0;
  engine.units = [enemy];
  engine.onUnitDeath(enemy);
  engine.onUnitDeath(enemy);
  assert.equal(engine.lootDrops.length, 1, 'death generated duplicate loot');
  assert.equal(engine.lootDrops[0].itemId, 10000 + Math.min(5, enemy.quality));
});

await check('BOSS waves leave breathing room, include multiple card types, and keep group sizes/lanes', () => {
  const easy = createBoss('简单', 'boss_dot', 2026082296);
  const hard = createBoss('困难', 'boss_ice', 2026082297);
  assert.equal(easy.getBossMinionInterval(), 20, 'easy interval');
  assert.equal(hard.getBossMinionInterval(), 15, 'hard interval');
  assert.ok(hard.getBossMinionInterval() < easy.getBossMinionInterval(), 'hard interval must be shorter');
  assert.ok(hard.getBossSkillInterval() < easy.getBossSkillInterval(), 'hard skill cooldown must be shorter');
  assert.equal(easy.bossUnit.lane, 3, 'BOSS must stand on the fourth row');
  assert.equal(Math.round(easy.bossUnit.col), 10, 'BOSS must stand in the enemy second column');
  assert.ok(Number(easy.bossUnit.bossScale) >= 2, 'BOSS model was not enlarged');
  const batch = easy.spawnBossMinionBatch();
  const groups = Map.groupBy(batch.filter((unit) => Number(unit.cardId) !== 38), (unit) => Number(unit.cardId));
  assert.equal(groups.size, easy.getBossMinionBatchSize(), `wave only contained ${groups.size} normal card type(s)`);
  const firstNormalUnit = batch.find((unit) => Number(unit.cardId) !== 38);
  assert.ok([5, 21, 27, 35].includes(Number(firstNormalUnit?.cardId)), 'the defensive group was not spawned first');
  assert.equal(Math.round(firstNormalUnit.col), 8, 'the defensive group was not placed in the front second column');
  for (const [cardId, units] of groups) {
    const card = db.getById(cardId);
    const expected = [39, 51].includes(cardId) ? 1 : cardId === 25 || cardId === 35 || Number(card.quality) >= 4 ? 3 : 5;
    assert.equal(units.length, expected, `${card.name} group size`);
    assert.equal(new Set(units.map((unit) => Math.round(unit.col))).size, 1, `${card.name} not in one column`);
    if (cardId === 25) assert.deepEqual([...units].map((unit) => unit.lane).sort(), [1, 2, 3]);
  }
  assert.equal(batch.filter((unit) => Number(unit.cardId) === 36).length, 3, 'first wave must contain three Dandelion Spirits');
  assert.ok(batch.filter((unit) => Number(unit.cardId) === 35).length <= 3, 'Stone Giant exceeded three copies in one wave');
});

await check('all five BOSSes keep distinct full waves with the defensive group first', () => {
  const signatures = new Set();
  for (const [index, bossId] of ['boss_dot', 'boss_gravo', 'boss_fire', 'boss_forest', 'boss_ice'].entries()) {
    const easyProbe = createBoss('简单', bossId, 2026082300 + index);
    const easyFirst = easyProbe.spawnBossMinionBatch().find((unit) => Number(unit.cardId) !== 38);
    assert.ok([5, 21, 27, 35].includes(Number(easyFirst?.cardId)), `${bossId} easy mode did not spawn defense first`);
    const battle = createBoss('困难', bossId, 2026082310 + index);
    const normalUnits = battle.spawnBossMinionBatch().filter((unit) => Number(unit.cardId) !== 38);
    const groups = Map.groupBy(normalUnits, (unit) => Number(unit.cardId));
    assert.equal(groups.size, battle.getBossMinionBatchSize(), `${bossId} did not backfill a complete wave`);
    const first = normalUnits[0];
    assert.ok([5, 21, 27, 35].includes(Number(first?.cardId)), `${bossId} did not spawn defense first`);
    assert.equal(Math.round(first.col), 8, `${bossId} defense was not in the front second column`);
    assert.equal(normalUnits.filter((unit) => Number(unit.cardId) === 36).length, 3, `${bossId} first wave lacks three Dandelions`);
    signatures.add([...groups.keys()].sort((a, b) => a - b).join(','));
  }
  assert.equal(signatures.size, 5, 'different BOSSes reused the same first-wave roster');
});

await check('wilderness PVE room starts the selected playable stage directly', () => {
  const roomSource = readFileSync(new URL('../src/ui/RoomView.js', import.meta.url), 'utf8');
  assert.match(roomSource, /this\.room\?\.mode === 'pve'/);
  assert.match(roomSource, /this\.onNavigate\?\.\('battle', \{/);
  assert.match(roomSource, /enemyRandomMode: this\.enemyRandomMode/);
});

await check('smithy and bag preserve live controls inside the original-game layout', () => {
  const bagSource = readFileSync(new URL('../src/ui/BagView.js', import.meta.url), 'utf8');
  const smithySource = readFileSync(new URL('../src/ui/SmithyView.js', import.meta.url), 'utf8');
  assert.match(bagSource, /class="bag-profile-panel"/);
  assert.match(bagSource, /id="bag-grid"/);
  assert.match(bagSource, /id="bag-detail"/);
  assert.match(smithySource, /系统炼造/);
  assert.match(smithySource, /id="smithy-body"/);
  assert.match(smithySource, /data-tab=/);
});

if (failures.length) {
  console.error(`\n${failures.length} regression group(s) failed.`);
  process.exitCode = 1;
} else {
  console.log('\n2026-08-22 round-2 battle regression: PASS');
}

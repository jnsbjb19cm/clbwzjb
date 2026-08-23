import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { installPvpGameplayFinal } from '../server/battle/PvpGameplayInstall.js';
import { installPvpCombatPolishFinal } from '../server/battle/PvpCombatPolishFinal.js';
import { CoopBossBattle } from '../server/battle/CoopBossBattle.js';
import { getPvpCardDb } from '../server/battle/PvpCardDb.js';
import { BattleEngine } from '../src/battle/BattleEngine.js';
import { BattleUnit } from '../src/battle/BattleUnit.js';
import { calculateCardStats } from '../src/battle/CardStatFormula.js';
import { ENEMY_GRID_EDGE_FRAC } from '../src/battle/BattleConfig.js';

installPvpGameplayFinal();
installPvpCombatPolishFinal();
const db = getPvpCardDb();
const failures = [];
let uid = 2_026_082_300;

async function check(name, run) {
  try { await run(); console.log('PASS ' + name); }
  catch (error) { failures.push({ name, error }); console.error('FAIL ' + name + ': ' + error.message); }
}

function unit(cardId, lane, col, team = 'player') {
  const created = new BattleUnit({
    card: db.getById(cardId), lane, col, team,
    instance: { craftQuality: 1, strengthLv: 0 },
  });
  created.uid = ++uid;
  return created;
}

function engine() {
  return new BattleEngine(db, 1, [], null, { trainingMode: true, pvp: true });
}

function boss(difficulty, bossId = 'boss_dot') {
  return new CoopBossBattle({
    roomId: ++uid,
    members: [{ userId: 1, nickname: 'owner' }],
    db, bossId, difficulty,
  });
}

await check('BOSS summon cadence leaves enough breathing room', () => {
  assert.equal(boss('简单').getBossMinionInterval(), 20);
  assert.equal(boss('普通').getBossMinionInterval(), 18);
  assert.equal(boss('困难').getBossMinionInterval(), 15);
});

await check('ground movable units ignore airborne targets and blockers', () => {
  const battle = engine();
  const ground = unit(5, 2, 4.1, 'player');
  const air = unit(12, 2, 4.5, 'enemy');
  battle.units = [ground, air];
  assert.equal(ground.isFlying(), false);
  assert.equal(air.isFlying(), true);
  assert.equal(battle.isValidEnemyTarget(ground, air), false);
  assert.equal(battle.blocksMovement(air, ground), false);
  assert.equal(battle.chooseTarget(ground), null);
});

await check('air versus air contact requests a landing for both units', () => {
  const battle = engine();
  const left = unit(12, 1, 5, 'player');
  const right = unit(45, 1, 5.45, 'enemy');
  battle.units = [left, right];
  battle.updateUnitMovement(0.05);
  assert.equal(left.isFlying(), false);
  assert.equal(right.isFlying(), false);
  assert.ok(left._aerialLandingUntil > battle.time);
  assert.ok(right._aerialLandingUntil > battle.time);
});

await check('normal air units land at the base while Flying Peach self-destructs', () => {
  const battle = engine();
  const flyer = unit(12, 2, ENEMY_GRID_EDGE_FRAC, 'player');
  flyer.attackingBase = true;
  battle.units = [flyer];
  battle.updateUnitMovement(0.05);
  assert.equal(flyer.isFlying(), false);
  assert.equal(flyer._baseLandingRequested, true);

  const peach = unit(40, 3, ENEMY_GRID_EDGE_FRAC, 'player');
  peach.attackingBase = true;
  battle.units = [peach];
  battle.processBattleTick();
  assert.equal(peach.alive, false);
  assert.equal(Boolean(peach._baseLandingRequested), false);
});

await check('catalog HP and high-speed movement are rebalanced in card.json', () => {
  const cards = JSON.parse(readFileSync(new URL('../src/data/card.json', import.meta.url), 'utf8'));
  const hp30 = [1, 4, 9, 14, 17, 18, 20, 25, 48, 54, 58, 62, 63, 70, 72, 77, 82, 83, 84, 91, 92, 96, 98, 104, 118];
  const hp450To80 = [32, 36, 39, 46, 51, 88, 90, 93, 101, 103];
  const byId = new Map(cards.map((card) => [Number(card.card_id), card]));
  for (const cardId of hp30) assert.equal(Number(byId.get(cardId)?.card_hp), 50, 'card ' + cardId + ' HP');
  for (const cardId of hp450To80) assert.equal(Number(byId.get(cardId)?.card_hp), 80, 'card ' + cardId + ' HP');
  assert.equal(Number(byId.get(11)?.card_hp), 450, 'Pinecone Warrior exception');
  assert.equal(Number(byId.get(21)?.card_hp), 450, 'Giant Shield Walnut exception');
  for (const card of cards) {
    if (Number(card.card_hp) <= 0) continue;
    assert.ok(Number(card.move_speed) <= 3, String(card.card_name) + ' still has high move speed ' + card.move_speed);
  }
});

await check('strengthening milestones reduce deployment cooldown', () => {
  const card = db.getById(18);
  const base = calculateCardStats(card, 2, 0).cd;
  const strengthened = calculateCardStats(card, 2, 8).cd;
  assert.ok(strengthened <= base - 2, base + 's -> ' + strengthened + 's');
});

await check('adventure cannot resolve while both bases still have HP', () => {
  const battle = engine();
  battle.trainingMode = false;
  battle.wave.done = true;
  battle.units = [];
  battle.heroHp = 100;
  battle.enemyHeroHp = 100;
  battle.status = 'playing';
  battle.checkEnd();
  assert.equal(battle.status, 'playing');
});

await check('tunnel emergence reverses the unit-facing direction', () => {
  const source = readFileSync(new URL('../src/battle/BattleEngine.js', import.meta.url), 'utf8');
  const renderer = readFileSync(new URL('../src/battle/BattleRenderer.js', import.meta.url), 'utf8');
  assert.match(source, /_burrowFacingReversed\s*=\s*true/);
  assert.match(renderer, /_burrowFacingReversed/);
});

await check('Alien Sentinel enemy-cell placement is exposed by the grid UI', () => {
  const source = readFileSync(new URL('../src/ui/BattlefieldGridRebuild.js', import.meta.url), 'utf8');
  assert.match(source, /ALIEN_SENTINEL_CARD_ID/);
  assert.match(source, /sentinel[\s\S]{0,500}engine\.canDeploy/);
});

await check('Alien Sentinel local deployment abducts an immobile enemy for exactly five seconds', async () => {
  const battle = engine();
  const target = unit(1, 2, 9, 'enemy');
  battle.deck = [{ card: db.getById(38), instance: { craftQuality: 1, strengthLv: 0 } }];
  battle.units = [target];
  assert.equal(battle.canDeploy(2, 9, 0, { silent: true }), true);
  assert.equal(await battle.deploy(2, 9, 0), true);
  const sentinel = battle.units.find((entry) => Number(entry.cardId) === 38);
  battle.processBattleTick();
  assert.equal(sentinel._abductUntil, 5);
  assert.equal(target.alive, true);
  battle.time = 4.99;
  battle.processBattleTick();
  assert.equal(target.alive, true);
  battle.time = 5;
  battle.processBattleTick();
  assert.equal(target.alive, false);
  assert.equal(sentinel.alive, false);
});

await check('status tint is aligned in the primary sprite pass without offscreen redraw', () => {
  const statusSource = readFileSync(new URL('../src/ui/BattleStatusFxPerformanceFinal.js', import.meta.url), 'utf8');
  assert.doesNotMatch(statusSource, /document\.createElement\('canvas'\)/);
  assert.match(statusSource, /singleSpritePass:\s*true/);
  assert.match(statusSource, /offscreenUnitRedraw:\s*false/);
});

await check('BOSS rendering applies the configured size as an absolute model scale', () => {
  const source = readFileSync(new URL('../src/ui/BattlePresentationCompletion20260811.js', import.meta.url), 'utf8');
  assert.match(source, /const extra = boss \? configured : 1/);
  const battle = boss('简单');
  assert.equal(battle.bossUnit.lane, 3);
  assert.equal(Math.round(battle.bossUnit.col), 10);
  assert.ok(Number(battle.bossUnit.bossScale) >= 2);
});

await check('BOSS stationary attackers stay in the rear three columns', () => {
  const source = readFileSync(new URL('../server/battle/BossSummonRules20260819.js', import.meta.url), 'utf8');
  assert.match(source, /Number\(card\?\.moveSpeed\) <= 0\) return \[10, 11, 9\]/);
});

await check('adventure, bag, smithy, and talent use the requested structural UI', () => {
  const world = readFileSync(new URL('../src/ui/WorldMapView.js', import.meta.url), 'utf8');
  const bag = readFileSync(new URL('../src/ui/BagView.js', import.meta.url), 'utf8');
  const smithy = readFileSync(new URL('../src/ui/SmithyView.js', import.meta.url), 'utf8');
  const talent = readFileSync(new URL('../src/ui/TalentView.js', import.meta.url), 'utf8');
  assert.match(world, /resources\/background\/bossmap1\.png/);
  assert.match(world, /worldmap-select-art/);
  assert.match(bag, /jungle-bag-workbench/);
  assert.match(smithy, /jungle-smithy-forge/);
  assert.match(talent, /talent-tree-canvas/);
  assert.match(talent, /talent-back-bag/);
});

await check('multi-unit simulation baseline is bounded and reported', () => {
  const battle = engine();
  const units = [];
  for (let index = 0; index < 180; index += 1) {
    const team = index % 2 ? 'enemy' : 'player';
    const col = team === 'player' ? 2 + (index % 3) * 0.04 : 9 - (index % 3) * 0.04;
    units.push(unit(index % 4 === 0 ? 12 : 5, index % 5, col, team));
  }
  battle.units = units;
  const started = performance.now();
  for (let step = 0; step < 40; step += 1) battle.tick(0.05);
  const elapsed = performance.now() - started;
  console.log('PERF 180 units x 40 updates: ' + elapsed.toFixed(2) + 'ms');
  assert.ok(elapsed < 5000, 'simulation took ' + elapsed.toFixed(2) + 'ms');
});

if (failures.length) {
  console.error('\n' + failures.length + ' regression group(s) failed.');
  process.exitCode = 1;
} else {
  console.log('\n2026-08-23 battle regression: PASS');
}

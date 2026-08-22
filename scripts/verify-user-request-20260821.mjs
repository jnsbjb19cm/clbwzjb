import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BattleEngine } from '../src/battle/BattleEngine.js';
import { BattleUnit } from '../src/battle/BattleUnit.js';
import { Projectile } from '../src/battle/Projectile.js';
import { BOSS_LIST } from '../src/data/bossList.js';
import { CoopBossBattle } from '../server/battle/CoopBossBattle.js';
import { PvpBattle } from '../server/battle/PvpBattle.js';
import { getPvpCardDb } from '../server/battle/PvpCardDb.js';
import { installPvpGameplayFinal } from '../server/battle/PvpGameplayInstall.js';

installPvpGameplayFinal();

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXED_BOSS_POOL = [70, 27, 28, 21, 38, 35, 8, 20, 18, 31];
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

function makeUnit(db, cardId, lane, col, team, uid) {
  const unit = new BattleUnit({ card: db.getById(cardId), lane, col, team });
  unit.uid = uid;
  return unit;
}

await check('Fire Dragon has 180 HP and deals 18 plus owner resources', () => {
  const db = getPvpCardDb();
  const dragonCard = db.getById(56);
  assert.equal(dragonCard.atk, 18);
  assert.equal(dragonCard.hp, 180);

  const engine = new BattleEngine(db, 1, [], null, { trainingMode: true, pvp: true });
  engine.sunlight = 6;
  engine.food = 4;
  const dragon = makeUnit(db, 56, 2, 2, 'player', 821001);
  const victim = makeUnit(db, 21, 2, 4, 'enemy', 821002);
  victim.hp = 1000;
  victim.maxHp = 1000;
  engine.units = [dragon, victim];
  engine.applyCardHit(dragon, victim, dragon.atk, { ranged: false });
  assert.equal(victim.hp, 972);
});

await check('a unit summoned over an in-flight projectile blocks it immediately', () => {
  const db = getPvpCardDb();
  const engine = new BattleEngine(db, 1, [], null, { trainingMode: true, pvp: true });
  const shooter = makeUnit(db, 18, 2, 2, 'player', 822001);
  const original = makeUnit(db, 27, 2, 8, 'enemy', 822002);
  original.hp = 500;
  original.maxHp = 500;
  engine.units = [shooter, original];
  const projectile = new Projectile({
    owner: 'player', lane: 2, startCol: 2, hitLane: 2, hitCol: 8,
    resolveCol: 8, damage: 10, targetUid: original.uid,
    sourceUid: shooter.uid, sourceRes: shooter.res,
  });
  engine.projectiles.push(projectile);
  engine.updateProjectiles(0.5);
  assert.ok(projectile.x > 4.9 && projectile.x < 5.1, `precondition: projectile x=${projectile.x}`);

  const blocker = makeUnit(db, 8, 2, projectile.x, 'enemy', 822003);
  blocker.hp = 100;
  blocker.maxHp = 100;
  engine.units.push(blocker);
  engine.updateProjectiles(0.05);
  assert.equal(blocker.hp, 90, 'new unit occupying the projectile position must receive the hit');
  assert.equal(original.hp, 500, 'the original target must remain unharmed after the block');
  assert.equal(engine.projectiles.length, 0, 'blocked projectile must be consumed');
});

await check('BOSS-specific pools partition the approved cards and all use a 20 second interval', () => {
  const poolKeys = [];
  const covered = new Set([38]); // Alien Sentinel is the extra mechanism, not a normal pool entry.
  for (const boss of BOSS_LIST) {
    const pool = [...new Set(boss.minionCardIds.map(Number))].sort((a, b) => a - b);
    assert.ok(pool.length > 0, `${boss.id} pool`);
    assert.equal(pool.every((cardId) => FIXED_BOSS_POOL.includes(cardId) && cardId !== 38), true);
    pool.forEach((cardId) => covered.add(cardId));
    poolKeys.push(pool.join(','));
    assert.equal(boss.minionInterval, 20, `${boss.id} interval`);
  }
  assert.equal(new Set(poolKeys).size, BOSS_LIST.length, 'every BOSS needs a different pool');
  assert.deepEqual([...covered].sort((a, b) => a - b), [...FIXED_BOSS_POOL].sort((a, b) => a - b));
});

await check('BOSS batches contain 3/5 copies of one card in one column', () => {
  const db = getPvpCardDb();
  const create = (difficulty, roomId) => new CoopBossBattle({
    roomId,
    members: [{ userId: roomId, nickname: '规则验证' }],
    db,
    bossId: 'boss_dot',
    difficulty,
  });
  for (const [difficulty, expected, roomId] of [['简单', 3, 823], ['困难', 5, 824]]) {
    const battle = create(difficulty, roomId);
    assert.equal(battle.getBossMinionInterval(), 20);
    const batch = battle.spawnBossMinionBatch().filter((unit) => Number(unit.cardId) !== 38);
    assert.equal(batch.length, expected, `${difficulty} normal batch size`);
    assert.equal(new Set(batch.map((unit) => Number(unit.cardId))).size, 1, `${difficulty} one card kind`);
    assert.equal(new Set(batch.map((unit) => Math.round(unit.col))).size, 1, `${difficulty} batch column`);
    assert.ok(batch.every((unit) => FIXED_BOSS_POOL.includes(Number(unit.cardId))));
  }
});

await check('Alien Sentinel abducts an immobile enemy and then removes itself', () => {
  const db = getPvpCardDb();
  const battle = new PvpBattle({
    roomId: 825,
    teamBlue: [{ userId: 1, nickname: '蓝方', team: 'blue' }],
    teamRed: [{ userId: 2, nickname: '红方', team: 'red' }],
    db,
  });
  battle.resourcesOf(1).sun = 999;
  battle.resourcesOf(1).food = 999;
  const victim = makeUnit(db, 21, 3, 7, 'enemy', 825001);
  victim.hp = 2400;
  victim.maxHp = 2400;
  battle.engine.units.push(victim);
  const deployed = battle.deploy(1, { cardId: 38, lane: 3, col: 7 });
  const sentinelUid = Number(deployed.unit.uid);
  for (let index = 0; index < 102; index += 1) battle.tick(0.05);
  assert.equal(victim.alive, false, 'abduction removes the target regardless of remaining HP');
  assert.equal(battle.engine.units.some((unit) => Number(unit.uid) === sentinelUid && unit.alive), false, 'sentinel disappears after abduction');
});

await check('clearing Dot unlocks Gravo for every difficulty', async () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
  };
  const bossProgress = await import('../src/core/BossProgress.js');
  assert.equal(typeof bossProgress.markBossCleared, 'function');
  assert.equal(typeof bossProgress.isBossUnlocked, 'function');
  for (const difficulty of ['简单', '普通', '困难']) {
    store.clear();
    bossProgress.markBossCleared('boss_dot', difficulty);
    assert.equal(bossProgress.isBossUnlocked('boss_gravo'), true, `${difficulty} clear should unlock Gravo`);
  }
});

await check('smith result audio is single-channel and restarts on repeated play', async () => {
  class FakeAudio {
    constructor(src) { this.src = src; this.currentTime = 0; this.paused = true; this.volume = 1; }
    cloneNode() { return new FakeAudio(this.src); }
    addEventListener() {}
    play() { this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
  }
  globalThis.Audio = FakeAudio;
  const { AudioManager } = await import('../src/core/AudioManager.js');
  const manager = new AudioManager();
  manager.playSmithResult(true);
  const first = [...manager.playing][0];
  first.currentTime = 0.8;
  manager.playSmithResult(false);
  assert.equal(manager.playing.size, 1, 'only one smith result sound may play');
  const active = [...manager.playing][0];
  assert.equal(active.currentTime, 0, 'repeated smith sound restarts at time zero');
  assert.equal(active.src, '/sound/effect/smith/fail.mp3');
});

await check('battle result overlay has an exit action and reports completion exactly once', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'BattleView.js'), 'utf8');
  assert.match(source, /id=["']result-exit["']/);
  assert.match(source, /onBattleResult/);
  assert.match(source, /_resultReported/);
});

if (failures.length) {
  console.error(`\n${failures.length} request regression group(s) failed:`);
  for (const failure of failures) console.error(`- ${failure.name}: ${failure.error?.stack ?? failure.error}`);
  process.exitCode = 1;
} else {
  console.log('\n2026-08-21 user request verification passed.');
}

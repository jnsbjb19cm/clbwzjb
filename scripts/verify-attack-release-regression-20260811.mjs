import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

globalThis.Audio = class {
  play() { return Promise.resolve(); }
  pause() {}
  addEventListener() {}
  cloneNode() { return this; }
  load() {}
};
globalThis.window = globalThis;
globalThis.Image = class {
  constructor() { this.onload = null; this.width = 4096; this.height = 4096; }
  set src(_value) { queueMicrotask(() => this.onload?.()); }
  addEventListener() {}
};
globalThis.fetch = async (url) => {
  const match = String(url).match(/unit_anim\/(\d+)\.json/);
  if (!match) return { ok: false };
  try {
    const data = JSON.parse(readFileSync(join(ROOT, 'assets/sprites/unit_anim', `${match[1]}.json`), 'utf8'));
    return { ok: true, json: async () => data };
  } catch {
    return { ok: false };
  }
};
globalThis.performance = globalThis.performance ?? { now: () => 0 };
globalThis.document = { createElement: () => ({ getContext: () => ({}), addEventListener() {} }) };

const { BattleEngine } = await import(pathToFileURL(join(ROOT, 'src/battle/BattleEngine.js')));
const { BattleUnit } = await import(pathToFileURL(join(ROOT, 'src/battle/BattleUnit.js')));
const { Card } = await import(pathToFileURL(join(ROOT, 'src/core/Card.js')));
const { unitAnimPlayer } = await import(pathToFileURL(join(ROOT, 'src/battle/UnitAnimPlayer.js')));
const { installBattleAttackTimingFix } = await import(pathToFileURL(join(ROOT, 'src/ui/BattleAttackTimingFix.js')));
installBattleAttackTimingFix();

const rawCards = require(join(ROOT, 'src/data/card.json'));
class FakeDb {
  constructor() {
    this.cards = rawCards.map((raw) => new Card(raw));
    this.cardMap = new Map(this.cards.map((card) => [card.id, card]));
    this.stages = [{ stage_id: 1, stage_name: 'test', hp: 10, enemy_res: 5 }];
  }
  getById(id) { return this.cardMap.get(Number(id)); }
}

const db = new FakeDb();
await unitAnimPlayer.preload(['1', '5']);
const engine = new BattleEngine(db, 1, [], null, { trainingMode: true });
engine.units = [];
const shooter = new BattleUnit({ card: db.getById(1), lane: 2, col: 2, team: 'player' });
const target = new BattleUnit({ card: db.getById(5), lane: 2, col: 5, team: 'enemy' });
shooter.atkTimer = 0;
engine.units.push(shooter, target);

assert.equal(engine.tryAttack(shooter), true, 'ranged attack must schedule an animation-release action');
assert.equal(engine.projectiles.length, 0, 'projectile must not exist before the animation release frame');
assert.equal(engine._pendingAttackReleases?.length, 1, 'attack timing layer must own exactly one pending release');

const releaseAt = Number(engine._pendingAttackReleases[0].at);
assert.ok(releaseAt > engine.time, 'test precondition: release frame must be in the future');

// Jump to the exact animation release instant. The timing layer has already waited for the
// release frame, so fireProjectile must not impose a second copy of the same delay.
engine.time = releaseAt;
shooter.atkTimer = 999;
engine.tick(0);

assert.equal(engine.projectiles.length, 1, 'projectile must be created at the animation release frame');
const projectile = engine.projectiles[0];
assert.equal(projectile.delay, 0, `projectile waited twice for release frame: remaining delay=${projectile.delay}`);
assert.equal(projectile.launched, true, 'projectile must be visible immediately once the animation release frame is reached');
assert.equal(projectile.progress, 0, 'projectile must begin at the muzzle at release time');

// Visual continuity contract: the projectile must disappear exactly where the impact FX appears.
// getProjectileHitFrac intentionally aims at the front edge of the target cell, so an impact
// placed later at target.col creates a visible jump from the terminal flight point to cell center.
const terminalCol = Number(projectile.resolveCol ?? projectile.hitCol);
const terminalLane = Number(projectile.hitLane);
for (let i = 0; i < 200 && engine.projectiles.length; i += 1) {
  engine.updateProjectiles(0.02);
}
assert.equal(engine.projectiles.length, 0, 'projectile must eventually resolve its impact');
const impact = engine.impactFx.at(-1);
assert.ok(impact, 'resolved projectile must create an impact effect');
assert.ok(
  Math.abs(Number(impact.col) - terminalCol) < 1e-6,
  `impact must stay on projectile terminal col; terminal=${terminalCol}, impact=${impact.col}`,
);
assert.ok(
  Math.abs(Number(impact.lane) - terminalLane) < 1e-6,
  `impact must stay on projectile terminal lane; terminal=${terminalLane}, impact=${impact.lane}`,
);

console.log('attack release regression 20260811: PASS');

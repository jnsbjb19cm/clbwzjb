import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

globalThis.Audio = class {
  play() { return Promise.resolve(); }
  pause() {}
  addEventListener() {}
  cloneNode() { return this; }
  load() {}
};
globalThis.window = globalThis;
globalThis.Image = class { addEventListener() {} set src(_value) {} };
globalThis.fetch = async () => ({ ok: false });
globalThis.document = { createElement: () => ({ getContext: () => ({}), addEventListener() {} }) };
globalThis.performance = globalThis.performance ?? { now: () => 0 };

const { BattleEngine } = await import(pathToFileURL(join(ROOT, 'src/battle/BattleEngine.js')));
const { BattleUnit } = await import(pathToFileURL(join(ROOT, 'src/battle/BattleUnit.js')));
const { Card } = await import(pathToFileURL(join(ROOT, 'src/core/Card.js')));
const { installBattleMeleeContactFinal } = await import(pathToFileURL(join(ROOT, 'src/battle/BattleMeleeContactFinal.js')));
installBattleMeleeContactFinal();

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
const engine = new BattleEngine(db, 1, [], null, { trainingMode: true, pvp: true });
engine.pvp = true;
engine.units = [
  new BattleUnit({ card: db.getById(3), lane: 2, col: 4, team: 'player' }),
  new BattleUnit({ card: db.getById(2), lane: 2, col: 5, team: 'enemy' }),
];

// updateUnitMovement 是 20Hz/更高频的战斗热路径；修复近战接触不应在每 tick
// 给实例反复覆写 hasBlockingEnemyInCell（旧实现每 tick 两次 setter，制造闭包/GC 压力）。
let backing = engine.hasBlockingEnemyInCell;
let assignments = 0;
Object.defineProperty(engine, 'hasBlockingEnemyInCell', {
  configurable: true,
  get() { return backing; },
  set(value) {
    assignments += 1;
    backing = value;
  },
});

for (let index = 0; index < 120; index += 1) {
  engine.time += 0.05;
  engine.updateUnitMovement(0.05);
}

assert.equal(
  assignments,
  0,
  `战斗热路径不得每 tick 重绑 hasBlockingEnemyInCell；实际发生 ${assignments} 次实例方法赋值`,
);

console.log('battle hot-loop regression: PASS');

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
const { installBattleAttackTimingFix } = await import(pathToFileURL(join(ROOT, 'src/ui/BattleAttackTimingFix.js')));
const { installBattleMeleeContactFinal } = await import(pathToFileURL(join(ROOT, 'src/battle/BattleMeleeContactFinal.js')));
installBattleAttackTimingFix();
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

// 跑鞋怪是可移动、攻击范围 1 的标准近战；核桃卫兵作为相邻格阻挡目标。
const melee = new BattleUnit({ card: db.getById(3), lane: 2, col: 4, team: 'player' });
const blocker = new BattleUnit({ card: db.getById(2), lane: 2, col: 5, team: 'enemy' });
engine.units = [melee, blocker];
melee.atkTimer = 0;

const initialDistance = Math.abs(blocker.col - melee.col);
assert.ok(initialDistance >= 0.62, '测试前置：双方尚未进入实际接触距离');
assert.equal(
  engine.tryAttack(melee),
  false,
  '范围 1 的可移动近战在相邻格但尚未贴身时不得开始攻击',
);

// 接下来单位必须继续向前移动，直到进入与接触型机制一致的 <0.62 列距离。
let contactDistance = initialDistance;
for (let index = 0; index < 80 && contactDistance >= 0.62; index += 1) {
  engine.time += 0.05;
  engine.updateUnitMovement(0.05);
  contactDistance = Math.abs(blocker.col - melee.col);
}

assert.ok(melee.col > 4.05, '近战不能因为“前一格有敌人”而停在原格中心');
assert.ok(contactDistance < 0.62, `近战必须贴到实际接触距离后才停下，当前距离=${contactDistance}`);

melee.atkTimer = 0;
assert.equal(engine.tryAttack(melee), true, '进入实际接触距离后，范围 1 近战才允许开始攻击');

console.log('melee contact regression: PASS');

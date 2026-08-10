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
const { installBattleMushroomProjectileFinal } = await import(pathToFileURL(join(ROOT, 'src/battle/BattleMushroomProjectileFinal.js')));
const { installBattleMushroomFxCleanupFinal } = await import(pathToFileURL(join(ROOT, 'src/battle/BattleMushroomFxCleanupFinal.js')));
installBattleMushroomProjectileFinal();
installBattleMushroomFxCleanupFinal();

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

const mushroomCard = db.cards.find((card) => Number(card.res) === 58 || String(card.name).includes('蘑菇仙人'));
assert.ok(mushroomCard, '必须找到蘑菇仙人卡牌');
const mushroom = new BattleUnit({ card: mushroomCard, lane: 2, col: 3, team: 'player' });
const targetA = new BattleUnit({ card: db.getById(2), lane: 2, col: 7, team: 'enemy' });
const targetB = new BattleUnit({ card: db.getById(3), lane: 1, col: 8, team: 'enemy' });
engine.units = [mushroom, targetA, targetB];

const hpBeforeA = targetA.hp;
const hpBeforeB = targetB.hp;
assert.equal(engine.tryMushroomAttack(mushroom), true, '蘑菇仙人必须能发动特殊攻击');
assert.equal(
  engine.skillFx.some((fx) => fx?.kind === 'mushroom_bubble'),
  false,
  '蘑菇人物攻击帧已经自带法阵，禁止再创建重复的全屏 mushroom_bubble 绿/紫圈',
);

const toxicProjectiles = engine.projectiles.filter(
  (projectile) => Number(projectile.sourceRes) === 58 && projectile.visualOnly === true,
);
assert.equal(toxicProjectiles.length, 2, '蘑菇仙人应向每个有效目标发出一枚毒子弹视觉弹道');
assert.deepEqual(
  toxicProjectiles.map((projectile) => projectile.targetUid).sort((a, b) => a - b),
  [targetA.uid, targetB.uid].sort((a, b) => a - b),
  '毒子弹必须分别追踪真实目标，而不是只画一个固定圆点',
);
assert.ok(toxicProjectiles.every((projectile) => projectile.damage === 0), '视觉毒子弹不得重复结算伤害');

for (let index = 0; index < 60 && engine.projectiles.length; index += 1) {
  engine.time += 0.05;
  engine.updateProjectiles(0.05);
}
assert.equal(targetA.hp, hpBeforeA, '视觉毒子弹到达不得提前/重复扣血');
assert.equal(targetB.hp, hpBeforeB, '视觉毒子弹到达不得提前/重复扣血');
assert.ok(
  engine.impactFx.some((fx) => Number(fx.res) === 58),
  '毒子弹到达目标后必须生成 Bullet58/baoza 命中特效',
);

console.log('mushroom toxic projectile regression: PASS');

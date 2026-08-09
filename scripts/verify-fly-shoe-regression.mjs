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
const {
  unitAnimPlayer,
  resolveUnitAnimState,
} = await import(pathToFileURL(join(ROOT, 'src/battle/UnitAnimPlayer.js')));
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
await unitAnimPlayer.preload(['23']);
assert.equal(unitAnimPlayer.hasAnimState(23, 'secondAttackStatus'), true, '飞鞋怪必须存在首次特殊动画');

const engine = new BattleEngine(db, 1, [], null, { trainingMode: true });
const shoe = new BattleUnit({ card: db.getById(23), lane: 2, col: 2.45, team: 'player' });
const target = new BattleUnit({ card: db.getById(5), lane: 2, col: 3, team: 'enemy' });
shoe.atk = 1;
engine.units.push(shoe, target);

const first = engine.tryFirstContactStun(shoe);
assert.equal(first, true, '首次接触必须立即触发飞鞋怪特殊攻击');
assert.equal(shoe._firstContactStun, true, '首次接触旗标必须写入');
assert.equal(shoe._firstAttackDone, true, '首次接触必须同时消费普通攻击的首次特殊旗标');
assert.equal(shoe._firstStrikeSpecialDone, true, '统一一次性特殊旗标必须写入');
assert.equal(shoe._forcedAnimState, 'secondAttackStatus', '首次接触必须播放 secondAttackStatus');
const firstForcedUntil = Number(shoe._forcedAnimUntil) || 0;
const firstStunUntil = Number(target.stunnedUntil) || 0;
assert.ok(firstStunUntil >= engine.time + 2.49, '首次接触必须立即给目标 2.5 秒眩晕');

assert.equal(engine.tryFirstContactStun(shoe), false, '同一飞鞋怪第二次接触不得再次触发特殊攻击');
assert.equal(Number(shoe._forcedAnimUntil) || 0, firstForcedUntil, '重复接触不得延长首次特殊动画');
assert.equal(Number(target.stunnedUntil) || 0, firstStunUntil, '重复接触不得重复延长眩晕');

// 首次特殊动画结束后进入正常攻击。_forcedAnimState 可以保留历史值，也可以被清理；
// 业务约束只有一个：活动窗口绝不能被后续普通攻击重新延长到未来。
engine.time = firstForcedUntil + 0.05;
assert.notEqual(
  resolveUnitAnimState(shoe, engine),
  'secondAttackStatus',
  '首次特殊窗口到期后实际动画状态不得继续是 secondAttackStatus',
);
shoe.atkTimer = 0;
const attacked = engine.tryAttack(shoe);
assert.equal(attacked, true, '首次特殊攻击结束后必须能进入正常攻击');
const forcedUntilAfterNormalAttack = Number(shoe._forcedAnimUntil) || 0;
assert.ok(
  forcedUntilAfterNormalAttack <= firstForcedUntil,
  `后续普通攻击不得重新开启/延长首次特殊动画窗口: ${forcedUntilAfterNormalAttack} > ${firstForcedUntil}`,
);
assert.notEqual(
  resolveUnitAnimState(shoe, engine),
  'secondAttackStatus',
  '普通攻击开始后实际选帧不得重新回到首次特殊动画',
);
for (let index = 0; index < 12; index += 1) engine.tick(0.1);
assert.ok(
  (Number(shoe._forcedAnimUntil) || 0) <= firstForcedUntil,
  '后续攻击结算过程中不得重新开启首次特殊动画窗口',
);
assert.equal(Number(target.stunnedUntil) || 0, firstStunUntil, '后续普通攻击不得再次施加首次眩晕');

console.log('fly-shoe regression: PASS');

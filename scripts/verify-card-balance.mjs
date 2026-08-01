/**
 * P0.5 卡牌数值验证（行为版）：
 * - card.json 为唯一数据源（无 cardBalanceOverrides 覆盖）；
 * - battle-values 数值已烘焙进 card.json（抽查花生射手等卡）；
 * - 全部卡 card_cd 已砍半（向上取整，下限 6s）；
 * - 基础品质 0/1 对齐 card.json（1:1），星级/防御成长公式不变。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateCardStats } from '../src/battle/CardStatFormula.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cards = JSON.parse(fs.readFileSync(path.join(root, 'src/data/card.json'), 'utf8'));

assert.equal(cards.length, 175, '应加载175张卡牌');

const byId = (id) => cards.find((c) => Number(c.card_id) === id);

// battle-values 烘焙抽查
const peanut = byId(1);
assert.deepEqual(
  {
    card_atk: peanut.card_atk,
    card_hp: peanut.card_hp,
    cost_a: peanut.cost_a,
    card_cd: peanut.card_cd,
    atk_speed: peanut.atk_speed,
    move_speed: peanut.move_speed,
  },
  { card_atk: 4, card_hp: 30, cost_a: 6, card_cd: 9, atk_speed: 2, move_speed: 0 },
  '花生射手基础数值必须为 battle-values 烘焙值（cd 17→9）',
);

const walnut = byId(2);
assert.equal(walnut.card_atk, 0, '核桃卫兵攻击为0');
assert.equal(walnut.card_hp, 400, '核桃卫兵生命为 battle-values 400');
assert.equal(walnut.card_cd, 14, '核桃卫兵冷却 28→14');

const watermelon = byId(7);
assert.equal(watermelon.card_atk, 7, '西瓜太郎攻击为 battle-values 7');
assert.equal(watermelon.card_hp, 36, '西瓜太郎生命为 battle-values 36');
assert.equal(watermelon.card_cd, 13, '西瓜太郎冷却 25→13');

// cd 砍半不变量：全部卡 cd 为整数且 >= 6（向上取整 + 下限）
for (const card of cards) {
  assert.ok(Number.isInteger(card.card_cd) && card.card_cd >= 6, `#${card.card_id} ${card.card_name} cd=${card.card_cd} 必须 >= 6 且为整数`);
}

// 基础品质 1:1：品质1（0星）战斗值 = card.json 原值
const base = calculateCardStats({ atk: 100, hp: 100, cooldown: 10, atkStyle: 2 }, 1, 0);
assert.equal(base.atk, 100, '品质1 攻击必须 1:1（基础品质对齐）');
assert.equal(base.hp, 100, '品质1 生命必须 1:1（基础品质对齐）');

// 星级/防御成长公式保持不变
const example = calculateCardStats({ atk: 15, hp: 55, cooldown: 7, atkStyle: 2 }, 2, 10);
assert.equal(example.atk, 32.4, '普通品质10星攻击应为32.4');
assert.equal(example.hp, 99, '普通品质10星生命应为99');
assert.equal(example.cd, 6, '普通品质10星冷却应为6');
assert.equal(example.R, 3, '10星攻击加成R应为3');
assert.equal(example.M, 2, '10星冷却缩减M应为2');

const defense = calculateCardStats({ atk: 0, hp: 100, cooldown: 6, atkStyle: 1 }, 2, 4);
assert.equal(defense.V, 2, '4星防御加成V应为2');
assert.equal(defense.hp, 196, '防御卡生命公式必须包含0.16Q和0.16V');

// 覆盖机制已弃置：CardDatabase 不得再引用覆盖表
const cardDatabase = fs.readFileSync(path.join(root, 'src/core/CardDatabase.js'), 'utf8');
assert.doesNotMatch(cardDatabase, /CARD_BALANCE_OVERRIDES|cardBalanceOverrides/, 'CardDatabase 不得引用已弃用的覆盖表');

console.log('card balance verification passed (card.json 为唯一数据源)');

import assert from 'node:assert/strict';
import { CARD_BALANCE_OVERRIDES } from '../src/data/cardBalanceOverrides.js';
import { calculateCardStats } from '../src/battle/CardStatFormula.js';

assert.equal(Object.keys(CARD_BALANCE_OVERRIDES).length, 95, '应加载95张卡牌的覆盖数值');
assert.deepEqual(
  CARD_BALANCE_OVERRIDES[1],
  { card_atk: 4, card_hp: 30, cost_a: 6, card_cd: 17, atk_speed: 2, move_speed: 0 },
  '花生射手基础数值必须与用户提供的文件一致',
);

const example = calculateCardStats(
  { atk: 15, hp: 55, cooldown: 7, atkStyle: 2 },
  2,
  10,
);
assert.equal(example.atk, 32.4, '普通品质10星攻击应为32.4');
assert.equal(example.hp, 99, '普通品质10星生命应为99');
assert.equal(example.cd, 6, '普通品质10星冷却应为6');
assert.equal(example.R, 3, '10星攻击加成R应为3');
assert.equal(example.M, 2, '10星冷却缩减M应为2');

const defense = calculateCardStats(
  { atk: 0, hp: 100, cooldown: 6, atkStyle: 1 },
  2,
  4,
);
assert.equal(defense.V, 2, '4星防御加成V应为2');
assert.equal(defense.hp, 196, '防御卡生命公式必须包含0.16Q和0.16V');

console.log('card balance verification passed');

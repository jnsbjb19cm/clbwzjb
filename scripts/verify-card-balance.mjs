/**
 * P0.5 卡牌数值验证(行为版)：
 * - card.json 为唯一数据源(无 cardBalanceOverrides 覆盖，build-data 不再重新生成)；
 * - battle-values.txt 中 95 张卡的 card_atk/card_hp/cost_a/atk_speed/move_speed
 *   必须与 card.json 完全一致(cd 除外：card_cd = max(6, ceil(原cd/2)))；
 * - 全部 175 张卡 card_cd 为整数且 >= 6；
 * - 基础品质 0/1 对齐 card.json(1:1)，星级/防御成长公式不变。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateCardStats } from '../src/battle/CardStatFormula.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cards = JSON.parse(fs.readFileSync(path.join(root, 'src/data/card.json'), 'utf8'));
const byId = new Map(cards.map((c) => [Number(c.card_id), c]));

assert.equal(cards.length, 175, '应加载175张卡牌');

// ---- 解析 battle-values.txt(逐卡块) ----
const text = fs.readFileSync(path.join(root, 'battle-values.txt'), 'utf8');
const blocks = text.split(/(?=^  #\d)/m);
const txtCards = new Map();
for (const block of blocks) {
  const idm = block.match(/^  #(\d+)\s+(\S+)/m);
  if (!idm) continue;
  const id = Number(idm[1]);
  if (txtCards.has(id)) continue; // 每卡取首个详情块，忽略后段汇总表格行
  const get = (label) => {
    const m = block.match(new RegExp('^  ' + label + '\\s+([0-9.]+|-)', 'm'));
    if (!m) return undefined;
    return m[1] === '-' ? 0 : Number(m[1]);
  };
  txtCards.set(Number(idm[1]), {
    name: idm[2],
    atk: get('攻击'),
    hp: get('生命'),
    cost: get('费用'),
    cd: get('冷却'),
    atkSpeed: get('攻速'),
    moveSpeed: get('移速'),
  });
}
assert.ok(txtCards.size >= 95, `battle-values.txt 应至少包含95张卡(实际 ${txtCards.size})`);

// ---- 95 张卡逐一对比(cd 为砍半值) ----
for (const [id, t] of txtCards) {
  const c = byId.get(id);
  assert.ok(c, `battle-values.txt 中的 #${id} ${t.name} 不存在于 card.json`);
  const expectedCd = Math.max(6, Math.ceil(t.cd / 2));
  assert.equal(c.card_cd, expectedCd, `#${id} ${t.name} cd 应为 ${expectedCd}(txt ${t.cd} 砍半)，实际 ${c.card_cd}`);
  assert.equal(c.card_atk, t.atk, `#${id} ${t.name} 攻击应为 ${t.atk}，实际 ${c.card_atk}`);
  assert.equal(c.card_hp, t.hp, `#${id} ${t.name} 生命应为 ${t.hp}，实际 ${c.card_hp}`);
  assert.equal(c.cost_a, t.cost, `#${id} ${t.name} 费用应为 ${t.cost}，实际 ${c.cost_a}`);
  assert.equal(c.atk_speed, t.atkSpeed, `#${id} ${t.name} 攻速应为 ${t.atkSpeed}，实际 ${c.atk_speed}`);
  assert.equal(c.move_speed, t.moveSpeed, `#${id} ${t.name} 移速应为 ${t.moveSpeed}，实际 ${c.move_speed}`);
}

// ---- cd 不变量：全部卡整数且 >= 6 ----
for (const card of cards) {
  assert.ok(Number.isInteger(card.card_cd) && card.card_cd >= 6, `#${card.card_id} ${card.card_name} cd=${card.card_cd} 必须 >= 6 且为整数`);
}

// ---- 基础品质 1:1：品质1(0星)战斗值 = card.json 原值 ----
const base = calculateCardStats({ atk: 100, hp: 100, cooldown: 10, atkStyle: 2 }, 1, 0);
assert.equal(base.atk, 100, '品质1 攻击必须 1:1(基础品质对齐)');
assert.equal(base.hp, 100, '品质1 生命必须 1:1(基础品质对齐)');

// ---- 星级/防御成长公式保持不变 ----
const example = calculateCardStats({ atk: 15, hp: 55, cooldown: 7, atkStyle: 2 }, 2, 10);
assert.equal(example.atk, 32.4, '普通品质10星攻击应为32.4');
assert.equal(example.hp, 99, '普通品质10星生命应为99');
assert.equal(example.cd, 6, '普通品质10星冷却应为6');
assert.equal(example.R, 3, '10星攻击加成R应为3');
assert.equal(example.M, 2, '10星冷却缩减M应为2');

const defense = calculateCardStats({ atk: 0, hp: 100, cooldown: 6, atkStyle: 1 }, 2, 4);
assert.equal(defense.V, 2, '4星防御加成V应为2');
assert.equal(defense.hp, 196, '防御卡生命公式必须包含0.16Q和0.16V');

// ---- 覆盖机制已弃置 ----
const cardDatabase = fs.readFileSync(path.join(root, 'src/core/CardDatabase.js'), 'utf8');
assert.doesNotMatch(cardDatabase, /CARD_BALANCE_OVERRIDES|cardBalanceOverrides/, 'CardDatabase 不得引用已弃用的覆盖表');
assert.ok(!fs.existsSync(path.join(root, 'src/data/cardBalanceOverrides.js')), '覆盖表文件必须已删除');

// ---- build-data 不得重新生成 card.json ----
const buildData = fs.readFileSync(path.join(root, 'scripts/build-data.mjs'), 'utf8');
assert.match(buildData, /card\.json/, 'build-data 必须显式跳过 card.json 重新生成');

console.log(`card balance verification passed：${txtCards.size} 张卡与 battle-values.txt 一致(cd 为砍半值)`);

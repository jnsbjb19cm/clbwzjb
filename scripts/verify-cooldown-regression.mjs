/**
 * P0.5 冷却验证（行为版）：
 * - card.json 已烘焙砍半 cd（max(6, ceil(原cd/2))），运行时公式不再砍半；
 * - 运行时 cd = max(6, card_cd - 星级缩减)，星级缩减逻辑不变；
 * - 引擎部署冷却必须与公式一致（不得复活 ÷6）。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateCardStats } from '../src/battle/CardStatFormula.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 运行时公式（baseCooldown 为烘焙后的 card.json cd）：cd = max(6, base - M)
const cdOf = (cooldown, stars = 0) => calculateCardStats({ atk: 1, hp: 1, cooldown, atkStyle: 2 }, 2, stars).cd;

assert.equal(cdOf(9), 9, '烘焙cd 9 → 运行时9');
assert.equal(cdOf(14), 14, '烘焙cd 14 → 运行时14');
assert.equal(cdOf(13), 13, '烘焙cd 13 → 运行时13');
assert.equal(cdOf(6), 6, '烘焙cd 6 → 下限6');
assert.equal(cdOf(7), 7, '烘焙cd 7 → 运行时7');
assert.equal(cdOf(9, 4), 7, '4星缩减2 → 9-2=7');
assert.equal(cdOf(9, 8), 7, '8星缩减封顶2 → 9-2=7');
assert.equal(cdOf(6, 4), 6, '烘焙cd 6 不触发星级缩减（base<=6）且不低于下限');

// 烘焙结果：花生射手/核桃卫兵/西瓜太郎 的 card.json cd 已砍半
const cards = JSON.parse(fs.readFileSync(path.join(root, 'src/data/card.json'), 'utf8'));
const cdById = (id) => Number(cards.find((c) => Number(c.card_id) === id).card_cd);
assert.equal(cdById(1), 9, '花生射手 17→9');
assert.equal(cdById(2), 14, '核桃卫兵 28→14');
assert.equal(cdById(7), 13, '西瓜太郎 25→13');

// 引擎部署冷却不得复活 ÷6 压缩
const engine = fs.readFileSync(path.join(root, 'src/battle/BattleEngine.js'), 'utf8');
assert.doesNotMatch(engine, /card\.cooldown\s*\/\s*6/, 'BattleEngine 不得使用 ÷6 冷却压缩');
assert.match(engine, /unit\.cardCooldown/, 'BattleEngine 部署冷却必须取自单位实际冷却');

console.log('cooldown regression checks passed (烘焙砍半 + 运行时公式一致)');

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const readText = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');
const readJson = (relativePath) => JSON.parse(readText(relativePath));
const exists = (relativePath) => fs.existsSync(path.join(root, relativePath));

const failures = [];
const warnings = [];
const pass = (message) => console.log(`✓ ${message}`);
const fail = (message) => failures.push(message);
const warn = (message) => warnings.push(message);
const assert = (condition, message) => (condition ? pass(message) : fail(message));

const cards = readJson('src/data/card.json');
const cardDatabase = readText('src/core/CardDatabase.js');
const battleEngine = readText('src/battle/BattleEngine.js');
const statFormula = readText('src/battle/CardStatFormula.js');
const runtimeFix = readText('src/ui/BattlefieldRuntimeAuditFix.js');
const viewportCss = readText('src/ui/BattlefieldViewportFinal.css');
const manifest = readJson('assets/sprites/unit_anim/manifest.json');

assert(!exists('src/data/cardBalanceOverrides.js'), 'cardBalanceOverrides.js 已删除');
assert(!cardDatabase.includes('CARD_BALANCE_OVERRIDES'), 'CardDatabase 不再导入覆盖表');
assert(!cardDatabase.includes('applyBalanceOverride'), 'CardDatabase 不再应用运行时数值覆盖');
assert(cardDatabase.includes('cardsJson.map((raw) => new Card(raw))'), 'CardDatabase 直接读取 card.json');
assert(battleEngine.includes('this.cooldowns[handIndex] = unit.cardCooldown'), '部署冷却使用 CardStatFormula 计算结果');
assert(!battleEngine.includes('card.cooldown / 6'), 'BattleEngine 不再恢复旧的 cooldown/6 死逻辑');
assert(
  statFormula.includes('const cooldown = Math.max(6,'),
  '运行时冷却公式保留6秒下限、星级缩减与属性洗练',
);

const expectedCards = [
  { id: 1, atk: 4, hp: 30, cd: 9, cost: 6 },
  { id: 2, atk: 0, hp: 400, cd: 14, cost: 4 },
  { id: 3, atk: 7.2, hp: 36, cd: 13, cost: 5 },
  { id: 7, cd: 13 },
];
for (const expected of expectedCards) {
  const card = cards.find((item) => Number(item.card_id) === expected.id);
  assert(Boolean(card), `card.json 包含卡牌 #${expected.id}`);
  if (!card) continue;
  if ('atk' in expected) assert(Number(card.card_atk) === expected.atk, `#${expected.id} 攻击值已烘焙`);
  if ('hp' in expected) assert(Number(card.card_hp) === expected.hp, `#${expected.id} 生命值已烘焙`);
  if ('cd' in expected) assert(Number(card.card_cd) === expected.cd, `#${expected.id} 冷却值已砍半烘焙`);
  if ('cost' in expected) assert(Number(card.cost_a) === expected.cost, `#${expected.id} 费用值来自 card.json`);
}

assert(runtimeFix.includes('getEnemiesInLaneContinuous'), '近战目标搜索使用连续坐标');
assert(runtimeFix.includes('maxDistance = ranged'), '远程与近战采用不同接触距离');
assert(runtimeFix.includes('setDragImage(TRANSPARENT_DRAG_CANVAS'), '原生拖拽图替换为挂载的1×1透明Canvas');
assert(runtimeFix.includes("document.querySelector('#drag-ghost:not(.hidden)')"), '自定义拖拽预览最终跟随鼠标');
assert(runtimeFix.includes('pushVisibleSkillEffect'), '技能施放写入可视特效队列');
assert(runtimeFix.includes('spawnFloatWithImpact'), '伤害和治疗会生成命中特效');
assert(viewportCss.includes('width: 1110px'), '顶部手牌区已放大');
assert(viewportCss.includes('left: 24px'), '战斗场左右留白已缩小');
assert(viewportCss.includes('height: 100dvh'), '战斗画面使用完整动态视口高度');

const represented = new Set([
  ...(manifest.baked ?? []),
  ...(manifest.skippedAnim ?? []),
  ...(manifest.skippedLowQuality ?? []),
  ...(manifest.skippedFragment ?? []),
].map(Number));

const visibleCards = cards.filter((card) => (
  Number(card.show_card ?? 1) !== 0
  && Number(card.card_view_type ?? card.viewType) !== 10
));
const unrepresented = visibleCards.filter((card) => {
  const res = Number(card.res);
  return Number.isFinite(res) && !represented.has(res);
});
assert(
  unrepresented.length === 0,
  `所有可见卡牌立绘都在动画清单中登记${unrepresented.length ? `，缺失: ${unrepresented.map((card) => `${card.card_id}/${card.res}`).join(', ')}` : ''}`,
);

const missingMoving = [];
const missingAttacking = [];
const missingDefault = [];
for (const card of visibleCards) {
  const res = Number(card.res);
  const animPath = `assets/sprites/unit_anim/${res}.json`;
  if (!exists(animPath)) continue;
  let meta;
  try {
    meta = readJson(animPath);
  } catch (error) {
    warn(`动画文件解析失败 res=${res}: ${error.message}`);
    continue;
  }
  const animations = meta.animations ?? {};
  const keys = Object.keys(animations).filter((key) => animations[key]?.frames?.length);
  if (!keys.some((key) => key === 'default' || key.startsWith('default_'))) {
    missingDefault.push(`${card.card_id}:${card.card_name}`);
  }
  if (Number(card.move_speed) > 0 && !keys.includes('moving')) {
    missingMoving.push(`${card.card_id}:${card.card_name}`);
  }
  const attacks = Number(card.card_atk) > 0 && Number(card.atk_style) !== 1;
  if (attacks && !keys.some((key) => key === 'attacking' || key.startsWith('attack_'))) {
    missingAttacking.push(`${card.card_id}:${card.card_name}`);
  }
}

if (missingDefault.length) warn(`缺少待机动画: ${missingDefault.join(', ')}`);
if (missingMoving.length) warn(`移动卡缺少 moving 动画，将回退待机: ${missingMoving.join(', ')}`);
if (missingAttacking.length) warn(`攻击卡缺少攻击动画，将回退待机: ${missingAttacking.join(', ')}`);

const styles = [...new Set(visibleCards.map((card) => Number(card.atk_style)).filter(Number.isFinite))].sort((a, b) => a - b);
const specialEffects = [...new Set(visibleCards.map((card) => Number(card.special_atk_effect)).filter((value) => Number.isFinite(value) && value !== 0))].sort((a, b) => a - b);
console.log(`\n攻击方式数据值: ${styles.join(', ')}`);
console.log(`特殊攻击数据值: ${specialEffects.length ? specialEffects.join(', ') : '无'}`);
console.log('已明确实现的核心链路: 普通近战/远程、纯防御、地刺、自爆、三连、多格溅射、治疗、光环、技能DOT/HOT/场地效果。');
console.log('其余逐卡特性仍需按 card_id + special_atk_effect 建立行为矩阵后逐项验收。');

if (warnings.length) {
  console.warn('\n动画/功能审查警告：');
  for (const message of warnings) console.warn(`⚠ ${message}`);
}

if (failures.length) {
  console.error('\n战斗场运行时验证失败：');
  for (const message of failures) console.error(`✗ ${message}`);
  process.exitCode = 1;
} else {
  console.log('\n✓ battlefield runtime audit passed');
}

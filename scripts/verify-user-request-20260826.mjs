import assert from 'node:assert/strict';
import fs from 'node:fs';

const cards = JSON.parse(fs.readFileSync('src/data/card.json', 'utf8'));
const shop = fs.readFileSync('src/ui/ShopView.js', 'utf8');
const smithy = fs.readFileSync('src/ui/SmithyView.js', 'utf8');
const category = fs.existsSync('src/core/CardCategory.js')
  ? fs.readFileSync('src/core/CardCategory.js', 'utf8')
  : '';
const battleConfig = fs.readFileSync('src/battle/BattleConfig.js', 'utf8');
const animPlayer = fs.readFileSync('src/battle/UnitAnimPlayer.js', 'utf8');
const mushroomPatch = fs.readFileSync('src/battle/BattleMushroomProjectileFinal.js', 'utf8');
const talent = fs.readFileSync('src/ui/TalentView.js', 'utf8');

function check(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

check('card_category exists and uses the 0..4 contract', () => {
  assert.ok(category.includes('CARD_CATEGORY'), '缺少 CardCategory 单一分类规则');
  assert.match(category, /PLANT\s*:\s*0/);
  assert.match(category, /MONSTER\s*:\s*1/);
  assert.match(category, /ACTIVE_SKILL\s*:\s*2/);
  assert.match(category, /PASSIVE_SKILL\s*:\s*3/);
  assert.match(category, /SPECIAL\s*:\s*4/);
  assert.ok(
    cards.every((card) => Number.isInteger(card.card_category) && card.card_category >= 0 && card.card_category <= 4),
    'card.json 仍有卡牌缺失 card_category 或值超出 0..4',
  );
});

check('plant/monster classification reads card_category instead of names/id heuristics', () => {
  assert.match(battleConfig, /card_category|cardCategory/);
  assert.doesNotMatch(battleConfig, /name\.includes\('怪物'\)|\/怪\$\//, '仍在按名字猜植物/怪物');
});

check('shop uses smithy gem ids and four distinct material images', () => {
  for (const id of [50011, 50012, 50013, 50014]) assert.match(shop, new RegExp(String(id)));
  for (const oldId of [30051, 30052, 30053, 30054]) assert.doesNotMatch(shop, new RegExp(String(oldId)));
  assert.match(shop, /shop-material-icon/);
});

check('smithy craft/decompose text is not silently clipped and decomposition names rewards', () => {
  assert.match(smithy, /pieceItem/);
  assert.match(smithy, /pieceItem\?\.name|pieceItem\.name/);
  assert.match(smithy, /smithy-protect-note/);
  assert.match(smithy, /smithy-craft-card-detail/);
});

check('phantom flying ninja animation is warmed before first summon', () => {
  assert.match(animPlayer, /45/);
  assert.match(animPlayer, /warm|preload/i);
});

check('mushroom attack keeps one animation timeline and no toxic sub-projectiles', () => {
  assert.match(mushroomPatch, /no toxic|不生成小毒|no sub-projectile/i);
  assert.doesNotMatch(mushroomPatch, /projectiles\.push|fireProjectile/);
  assert.match(animPlayer, /resolveAttackDuration/);
});

check('talent UI has a reference-aligned board skin instead of only the dotted debug grid', () => {
  assert.match(talent, /talent-reference|talent-board-skin|talent-tree-board/);
});

if (process.exitCode) process.exit(process.exitCode);
console.log('20260826 user request regression: PASS');

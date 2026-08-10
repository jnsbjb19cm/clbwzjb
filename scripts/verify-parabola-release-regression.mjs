import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 独立固定期望：不要从实现的共享标定表导入，否则实现/测试一起写错仍会自证通过。
// 20/70/82 直接来自 soldier_skeleton.xml attacking 的 event="atk" + bullet 单帧显示位置。
const expected = new Map([
  [9, 10],
  [17, 9],
  [20, 8],
  [54, 9],
  [70, 15],
  [72, 13],
  [82, 11],
]);

const cards = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/card.json'), 'utf8'));
const nameOf = (card) => String(card.card_name ?? card.name ?? '');
const idOf = (card) => Number(card.card_id ?? card.id);
const resOf = (card) => Number(card.res ?? card.spriteRes);
const styleOf = (card) => Number(card.atk_style ?? card.atkStyle);
const isParabola = (card) => styleOf(card) === 3 || idOf(card) === 72 || nameOf(card).includes('椰子');
const discovered = [...new Set(cards.filter(isParabola).map(resOf).filter(Number.isFinite))].sort((a, b) => a - b);

assert.deepEqual(
  discovered,
  [...expected.keys()].sort((a, b) => a - b),
  '所有实际抛物线卡牌都必须有独立 DragonBones 出手帧验收；新增卡牌不能静默回退通用比例',
);

for (const [res, releaseFrame] of expected) {
  const file = path.join(ROOT, `assets/sprites/unit_anim/${res}.json`);
  const meta = JSON.parse(fs.readFileSync(file, 'utf8'));
  const keys = Object.keys(meta.animations ?? {}).filter((key) => (
    key === 'attacking' || key.startsWith('attacking_') || key.startsWith('attack_')
  ));
  assert.ok(keys.length, `res=${res} has no attack animation`);
  for (const key of keys) {
    const anim = meta.animations[key];
    if (!anim?.frames?.length) continue;
    const expectedFrame = Math.min(anim.frames.length - 1, releaseFrame);
    assert.equal(anim.releaseFrame, expectedFrame, `res=${res} ${key} releaseFrame`);
    assert.equal(anim.releaseSource, 'dragonbones-throw-apex-20260810', `res=${res} ${key} releaseSource`);
  }
  assert.equal(meta.parabolaReleaseFrame, releaseFrame, `res=${res} calibrated metadata`);
}

console.log('parabola release regression: PASS');

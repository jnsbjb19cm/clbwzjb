import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { XMLParser } from 'fast-xml-parser';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ANIM_DIR = path.join(ROOT, 'assets/sprites/unit_anim');
const cards = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/card.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(ANIM_DIR, 'manifest.json'), 'utf8'));
const xml = fs.readFileSync(
  path.join(ROOT, 'assets/assets/dySkeletonXML/soldier_skeleton.xml'),
  'utf8',
);
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '' });
const skeleton = parser.parse(xml);
const list = (value) => value == null ? [] : Array.isArray(value) ? value : [value];
const arms = new Map(list(skeleton.dragonBones?.armature).map((arm) => [arm.name, arm]));
const baked = new Set((manifest.baked ?? []).map(Number));
const skipped = new Set((manifest.skippedAnim ?? []).map(Number));
const errors = [];
const warnings = [];

function sourceSlots(arm) {
  return list(arm?.skin?.slot);
}

function hasShadow(arm) {
  return sourceSlots(arm).some((slot) =>
    slot.name === '影子'
    || slot.parent === '影子'
    || list(slot.display).some((display) => display.name === '影子')
  );
}

function hasBullet(arm) {
  return sourceSlots(arm).some((slot) =>
    /bullet|blt/i.test(`${slot.name ?? ''} ${slot.parent ?? ''}`)
    || list(slot.display).some((display) => /bullet|blt/i.test(display.name ?? ''))
  );
}

const combatCards = cards.filter((card) =>
  card.show_card === 1
  && card.card_id < 500
  && card.card_type <= 2
);

for (const card of combatCards) {
  const res = Number(card.res);
  if (!baked.has(res) && !skipped.has(res)) {
    errors.push(`card ${card.card_id} ${card.card_name}: res ${res} 未烘焙且未声明跳过`);
  }
}

let shadowSources = 0;
let bulletSources = 0;
for (const res of [...baked].sort((a, b) => a - b)) {
  const jsonPath = path.join(ANIM_DIR, `${res}.json`);
  const pngPath = path.join(ANIM_DIR, `${res}.png`);
  if (!fs.existsSync(jsonPath) || !fs.existsSync(pngPath)) {
    errors.push(`res ${res}: 缺少 JSON 或 PNG`);
    continue;
  }
  const meta = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const image = await sharp(pngPath).metadata();
  if (image.width !== meta.frameW) {
    errors.push(`res ${res}: 图集宽度 ${image.width} != frameW ${meta.frameW}`);
  }
  const animations = Object.entries(meta.animations ?? {});
  if (!animations.length) errors.push(`res ${res}: 无动画`);
  for (const [name, anim] of animations) {
    if (!anim.frames?.length || !(anim.frameRate > 0)) {
      errors.push(`res ${res} ${name}: 帧或帧率无效`);
      continue;
    }
    for (const frame of anim.frames) {
      if (
        frame.x < 0 || frame.y < 0
        || frame.x + frame.w > image.width
        || frame.y + frame.h > image.height
      ) {
        errors.push(`res ${res} ${name}: 帧越界`);
        break;
      }
    }
    if (name === 'attacking' || name.startsWith('attacking_')) {
      if (anim.releaseFrame == null) {
        warnings.push(`res ${res} ${name}: 缺少出膛帧，将使用运行时后备值`);
      } else if (anim.releaseFrame < 0 || anim.releaseFrame >= anim.frames.length) {
        errors.push(`res ${res} ${name}: 出膛帧越界`);
      }
    }
  }

  const arm = arms.get(`MC${res}`);
  const sourceHasShadow = hasShadow(arm);
  const sourceHasBullet = hasBullet(arm);
  if (sourceHasShadow) shadowSources++;
  if (sourceHasBullet) bulletSources++;
  if (sourceHasShadow && meta.hasSkeletonShadow === false) {
    errors.push(`res ${res}: 源骨骼含阴影但元数据标记为 false`);
  }
}

console.log(
  `动画审计：战斗卡 ${combatCards.length}，已烘焙 ${baked.size}，`
  + `源阴影 ${shadowSources}，源子弹槽 ${bulletSources}`,
);
for (const warning of warnings) console.warn(`WARN: ${warning}`);
for (const error of errors) console.error(`ERROR: ${error}`);
if (errors.length) process.exitCode = 1;
else console.log(`通过：${warnings.length} 条兼容性警告，0 条错误`);

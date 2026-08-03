import { BattleRenderer } from '../battle/BattleRenderer.js';
import { isEffectivelyFlying, unitAnimPlayer } from '../battle/UnitAnimPlayer.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battlefieldUnitSizeFinal');

/*
 * BattleRenderer 的原始布局：第1行额外乘 0.82，其余行乘 1。
 * 用户指定：
 * - 正常卡始终采用“原第1行”体积；
 * - 过小卡始终采用“原第2行”体积；
 * - 过大卡在“原第1行”基础上再缩小 18%。
 *
 * 这里不再用 1.78/2.22 一类额外整体放大值，只抵消行差异，保留每张素材
 * 自身在 unitDisplayTuning 中的原始比例，避免同一卡跨行尺寸变化。
 */
const ORIGINAL_TOP_LANE_FACTOR = 0.82;
const ORIGINAL_OTHER_LANE_FACTOR = 1;
const TARGET_FACTOR = Object.freeze({
  normal: ORIGINAL_TOP_LANE_FACTOR,
  oversized: ORIGINAL_TOP_LANE_FACTOR * ORIGINAL_TOP_LANE_FACTOR,
  undersized: ORIGINAL_OTHER_LANE_FACTOR,
});

const NORMAL_NAMES = new Set([
  '花生射手', '核桃卫兵', '南瓜投手', '小麦', '花生神射手', '玉米炮手',
  '幼小玉米', '蘑菇仙人', '臭鼬王', '小臭鼬', '魅惑妖灵', '暗影法师',
  '黑暗精灵', '地刺', '强化地刺', '怪物工厂', '冰霜射手', '极寒大法师',
  '极寒学徒', '嗜血法师', '狂暴大法师', '荆棘战士', '超级菠萝勇士',
  '菠萝勇士', '猕猴桃剑客', '超级猕猴桃剑客', '飞行水蜜桃', '地道工兵',
  '钻地大蒜', '跑鞋怪', '飞鞋怪', '幻飞行忍者', '大耳怪', '跳跃大耳怪',
  '巨头怪', '战盔巨头怪', '怪物吸尘器',
]);

const OVERSIZED_NAMES = new Set([
  '飞行忍者',
]);

const UNDERSIZED_NAMES = new Set([
  '寒冰椰子', '仙人掌', '极寒冰椰子', '嗜血稻草人', '稻草人',
  '三头仙人掌', '巨盾核桃卫兵', '怪物面包机', '太古巫婆', '部落野人',
  '太古野人', '火龙', '丛林守护者', '圣光十字军', '战争古树',
  '西瓜太郎', '真西瓜太郎', '死神', '软泥怪',
]);

function normalizeName(value) {
  return String(value ?? '')
    .replace(/[\s·.．]/g, '')
    .replace(/^幻之?/, '幻')
    .trim();
}

function sizeGroupForName(value) {
  const name = normalizeName(value);
  if (name.startsWith('黑铁土豆') || OVERSIZED_NAMES.has(name)) return 'oversized';
  if (UNDERSIZED_NAMES.has(name)) return 'undersized';
  return 'normal';
}

function sourceLaneFactor(lane) {
  return Number(lane) === 0 ? ORIGINAL_TOP_LANE_FACTOR : ORIGINAL_OTHER_LANE_FACTOR;
}

function unitScaleFactor(unit) {
  const group = sizeGroupForName(unit?.name);
  return TARGET_FACTOR[group] / sourceLaneFactor(unit?.lane);
}

function displayCompensation(renderer) {
  const canvas = renderer?.canvas;
  const rect = canvas?.getBoundingClientRect?.();
  if (!canvas || !rect?.width || !rect?.height || !canvas.width || !canvas.height) return 1;
  const scaleX = rect.width / canvas.width;
  const scaleY = rect.height / canvas.height;
  return scaleX > 0 ? scaleY / scaleX : 1;
}

function drawUnitSpriteCalibrated(
  ctx,
  engine,
  unit,
  layout,
  { advanceClock = true } = {},
) {
  if (!layout) return false;
  const factor = unitScaleFactor(unit);
  const group = sizeGroupForName(unit?.name);
  const compensateX = displayCompensation(this);

  this._unitSizeAudit ??= [];
  if (this._unitSizeAudit.length > 320) this._unitSizeAudit.length = 0;
  this._unitSizeAudit.push({
    uid: unit?.uid,
    name: unit?.name,
    lane: unit?.lane,
    group,
    sourceLaneFactor: sourceLaneFactor(unit?.lane),
    targetFactor: TARGET_FACTOR[group],
    appliedScale: factor,
    effectiveFactor: factor * sourceLaneFactor(unit?.lane),
  });

  ctx.save();
  ctx.translate(layout.cx, layout.footY);
  ctx.scale(compensateX * factor, factor);
  ctx.translate(-layout.cx, -layout.footY);
  try {
    return unitAnimPlayer.draw(
      ctx,
      unit,
      engine,
      layout.portraitX,
      layout.portraitY,
      layout.portraitW,
      layout.portraitH,
      {
        flipX: layout.flipX,
        footY: layout.flying || isEffectivelyFlying(unit)
          ? layout.footY
          : layout.laneFootY,
        advanceClock,
      },
    );
  } finally {
    ctx.restore();
  }
}

function profileFor(name) {
  const group = sizeGroupForName(name);
  return {
    name,
    group,
    targetFactor: TARGET_FACTOR[group],
    scaleByLane: Array.from({ length: 5 }, (_, lane) => {
      const appliedScale = TARGET_FACTOR[group] / sourceLaneFactor(lane);
      return {
        lane,
        appliedScale,
        effectiveFactor: appliedScale * sourceLaneFactor(lane),
      };
    }),
  };
}

export function installBattlefieldUnitSizeFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  BattleRenderer.prototype.drawUnitSprite = drawUnitSpriteCalibrated;

  window.__verifyBattlefieldUnitSizeFinal = () => ({
    enabled: true,
    sourceLaneFactors: [0, 1, 2, 3, 4].map((lane) => sourceLaneFactor(lane)),
    targetFactors: { ...TARGET_FACTOR },
    normalListedCount: NORMAL_NAMES.size,
    oversizedListedCount: OVERSIZED_NAMES.size + 1,
    undersizedListedCount: UNDERSIZED_NAMES.size,
    samples: [
      profileFor('花生射手'),
      profileFor('黑铁土豆雷'),
      profileFor('飞行忍者'),
      profileFor('三头仙人掌'),
      profileFor('火龙'),
      profileFor('未列出的普通卡'),
    ],
    runtime: document.querySelector('.battlefield-wrap')?.__battleView?.renderer?._unitSizeAudit
      ?? document.querySelector('.game-container')?.__battleView?.renderer?._unitSizeAudit
      ?? [],
  });
}

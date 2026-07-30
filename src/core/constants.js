/** 制作品质（合成成功后 roll，影响底座色与属性加成；1~4 级卡制作成功后均会 roll） */
export const CRAFT_QUALITY = {
  0: { id: 0, name: '劣质', color: '#757575', baseLabel: '灰' },
  1: { id: 1, name: '普通', color: '#f5f5f5', baseLabel: '白' },
  2: { id: 2, name: '优秀', color: '#4caf50', baseLabel: '绿' },
  3: { id: 3, name: '精良', color: '#2196f3', baseLabel: '蓝' },
  4: { id: 4, name: '完美', color: '#9c27b0', baseLabel: '紫' },
};

/** 解析实例制作品质（0=劣质 也有效，不用 ?? 1） */
export function resolveCraftQuality(craftQuality) {
  const id = Number(craftQuality);
  return CRAFT_QUALITY[id] ?? CRAFT_QUALITY[1];
}

/** 归一化制作品质 id（0~4 有效，非法回落 1） */
export function normalizeCraftQuality(craftQuality) {
  const cq = Number(craftQuality);
  return CRAFT_QUALITY[cq] ? cq : 1;
}

/** 卡牌等级 → 手牌卡槽背景 card_bg_1~6 */
export function getCardQualityBgPart(cardQuality) {
  const q = Number(cardQuality);
  const bg = Number.isFinite(q) ? Math.min(6, Math.max(1, q)) : 1;
  return `card_bg_${bg}`;
}

/** 强化等级 → 星条图 single_star_0~6（+7 以上仍用 6） */
export function getStrengthStarPart(strengthLv) {
  const lv = Number(strengthLv) || 0;
  return `single_star_${Math.min(6, Math.max(0, lv))}`;
}

/** 制作品质 → 战场脚下圆环着色（灰白绿蓝紫） */
export function getCraftQualityCircleColor(craftQuality) {
  return resolveCraftQuality(craftQuality).color;
}

/** @deprecated 使用 drawQualityCircle + getCraftQualityCircleColor */
export function getCraftQualityCircleFilter(craftQuality) {
  const id = Number(craftQuality);
  const filters = {
    0: 'grayscale(1) brightness(0.75)',
    1: 'brightness(1.15) saturate(0.35)',
    2: 'hue-rotate(85deg) saturate(1.4) brightness(1.05)',
    3: 'hue-rotate(200deg) saturate(1.3) brightness(1.05)',
    4: 'hue-rotate(270deg) saturate(1.35) brightness(1.05)',
  };
  return filters[id] ?? filters[1];
}

/** 显示名：完美的蒲公英精灵 */
export function formatCraftCardName(craftQuality, cardName) {
  const cq = resolveCraftQuality(craftQuality);
  return `${cq.name}的${cardName}`;
}

/** 可制作最高卡牌品质（金卡/橙卡=5、红卡=6 不可制作） */
export const CRAFTABLE_MAX_QUALITY = 4;

/** 升变最高产出品质（4 级卡可升变为 5 级金卡，不出 6 级红卡） */
export const ASCEND_MAX_QUALITY = 5;

export function isCraftableCard(card) {
  return card?.isCollectible?.() && card.quality <= CRAFTABLE_MAX_QUALITY;
}

export function getInstanceStatMultiplier(craftQuality = 1, strengthLv = 0) {
  const P = CRAFT_QUALITY_MULT[craftQuality] || 1.0;
  return P + 0.08 * Math.max(0, Number(strengthLv) || 0);
}

/**
 * 品质倍率 P
 */
export const CRAFT_QUALITY_MULT = { 1:0.9, 2:1.0, 3:1.22, 4:1.5, 5:1.8 };

/** 防御类卡牌ID */
export const DEFENSE_CARD_IDS = new Set([2, 11, 21, 34, 88, 90]);

/**
 * 基础攻击加成 R（里程碑 6,10,12,13,14）
 */
export function getStarAtkBonus(stars) {
  if (stars >= 14) return 6;
  if (stars >= 13) return 5;
  if (stars >= 12) return 4;
  if (stars >= 10) return 3;
  if (stars >= 6) return 1;
  return 0;
}

/**
 * 冷却缩减 M（里程碑 2,4,8，上限2）
 */
export function getStarCdReduce(baseCd, stars) {
  if (baseCd <= 6) return 0;
  let m = 0;
  if (stars >= 2) m++;
  if (stars >= 4) m++;
  if (stars >= 8) m++;
  return Math.min(2, m);
}

/**
 * 统一属性计算
 */
export function calcCardStats(card, craftQuality, stars) {
  const Q = Math.max(0, Number(stars) || 0);
  const P = CRAFT_QUALITY_MULT[craftQuality] || 1.0;
  const R = getStarAtkBonus(Q);
  const baseCd = card.cooldown || 0;
  const M = getStarCdReduce(baseCd, Q);
  const mult = P + 0.08 * Q;
  const isDef = DEFENSE_CARD_IDS.has(card.id);
  const V = (isDef && baseCd <= 6) ? getStarDefBonus(Q) : 0;
  const hpMult = isDef ? (P + 0.16 * Q + 0.16 * V) : mult;
  return {
    atk: Math.round(Math.max(0, ((card.atk || 0) + R) * mult) * 100) / 100,
    hp: Math.round(Math.max(1, (card.hp || 0) * hpMult)),
    cd: Math.max(6, baseCd - M),
    atkBase: card.atk || 0, hpBase: card.hp || 0, cdBase: baseCd,
    qualityP: P, stars: Q, atkBonus: R, cdReduce: M, defV: V, hpMult, mult
  };
}

export function getStarDefBonus(stars) {
  let V = 0;
  if (stars >= 2) V++;
  if (stars >= 4) V++;
  if (stars >= 8) V++;
  if (stars >= 6) V++; // 6星额外提升一次
  if (stars >= 12) V++;
  return V;
}

/** 卡牌品质 */
export const CARD_QUALITY = {
  1: { id: 1, name: '普通', color: '#9e9e9e' },
  2: { id: 2, name: '优秀', color: '#4caf50' },
  3: { id: 3, name: '精良', color: '#2196f3' },
  4: { id: 4, name: '史诗', color: '#9c27b0' },
  5: { id: 5, name: '传说', color: '#ff9800' },
  6: { id: 6, name: '逆天', color: '#f44336' },
  999: { id: 999, name: '特殊', color: '#607d8b' },
};

/** 卡牌类型 */
export const CARD_TYPE = {
  1: '攻击',
  2: '辅助',
  3: '陷阱',
  4: '主动技能',
};

/** 攻击方式 */
export const ATK_STYLE = {
  1: '纯防御',
  2: '远程',
  3: '对空远程',
  4: '吞噬',
  6: '钻地',
  7: '近战',
  9: '地刺',
  10: '主动技能',
  11: '吸走',
  14: '雷电',
  15: '地雷',
  17: '范围喷吐',
  18: '燃烧瓶',
  19: '冻结法术',
};

/** 显示类型 */
export const VIEW_TYPE = {
  1: '远程',
  2: '近战',
  3: '盾牌',
  4: '光环',
  5: '地刺/陷阱',
  6: '飞行',
  7: '钻地',
  9: '技能卡',
};

/** 背包单格堆叠上限（试玩统一 9999，覆盖 item.xml 原 max_num） */
export const BAG_MAX_STACK = 9999;

/** 道具背包试玩默认格数（需容纳全部试玩物品种类） */
export const TRIAL_ITEM_SLOT_COUNT = 60;

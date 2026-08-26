export const CARD_CATEGORY = Object.freeze({
  PLANT: 0,
  MONSTER: 1,
  ACTIVE_SKILL: 2,
  PASSIVE_SKILL: 3,
  SPECIAL: 4,
});

export const CARD_CATEGORY_LABEL = Object.freeze({
  [CARD_CATEGORY.PLANT]: '植物',
  [CARD_CATEGORY.MONSTER]: '怪物',
  [CARD_CATEGORY.ACTIVE_SKILL]: '主动技能',
  [CARD_CATEGORY.PASSIVE_SKILL]: '被动技能',
  [CARD_CATEGORY.SPECIAL]: '特殊卡牌',
});

// 旧 card.xml/json 没有阵营字段；这是一次性迁移表，迁移完成后运行时只读 card_category。
const LEGACY_MONSTER_IDS = new Set([
  12, 35, 41, 45, 56, 57, 64, 71, 73, 74, 75, 76, 85, 86, 95, 97,
  105, 107, 109, 110, 113,
]);

const PASSIVE_SKILL_IDS = new Set([
  508, 509, 510, 511, 512, 513, 515, 516, 519, 521, 524, 525,
]);

const ACTIVE_SKILL_IDS = new Set([
  500, 501, 502, 503, 504, 505, 506, 507, 514, 517, 518, 520, 522, 523,
  526, 527, 528, 529, 530, 531, 532, 533, 534, 535, 536, 537, 538, 539,
  540, 541, 542, 543, 544, 546, 547, 548, 549, 550, 551, 552, 553, 554,
  555, 556, 557,
]);

export function inferLegacyCardCategory(raw) {
  const id = Number(raw?.card_id ?? raw?.id);
  if (PASSIVE_SKILL_IDS.has(id)) return CARD_CATEGORY.PASSIVE_SKILL;
  if (ACTIVE_SKILL_IDS.has(id)) return CARD_CATEGORY.ACTIVE_SKILL;
  if (id === 545 || id >= 1000 || Number(raw?.card_quality ?? raw?.quality) === 999) {
    return CARD_CATEGORY.SPECIAL;
  }
  if (LEGACY_MONSTER_IDS.has(id)) return CARD_CATEGORY.MONSTER;
  return CARD_CATEGORY.PLANT;
}

export function resolveCardCategory(card) {
  const raw = card?.card_category ?? card?.cardCategory;
  const value = Number(raw);
  if (Number.isInteger(value) && value >= 0 && value <= 4) return value;
  return inferLegacyCardCategory(card);
}

export function withCardCategory(raw) {
  return {
    ...raw,
    card_category: resolveCardCategory(raw),
  };
}

export function isPlantCategory(card) {
  return resolveCardCategory(card) === CARD_CATEGORY.PLANT;
}

export function isMonsterCategory(card) {
  return resolveCardCategory(card) === CARD_CATEGORY.MONSTER;
}

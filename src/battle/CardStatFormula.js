export const CRAFT_QUALITY_MULTIPLIER = Object.freeze({
  1: 1.0,
  2: 1.0,
  3: 1.22,
  4: 1.5,
  5: 1.8,
});

export function normalizeBattleCraftQuality(value) {
  const quality = Number(value);
  return Object.hasOwn(CRAFT_QUALITY_MULTIPLIER, quality) ? quality : 2;
}

export function getBattleQualityMultiplier(value) {
  return CRAFT_QUALITY_MULTIPLIER[normalizeBattleCraftQuality(value)];
}

export function getStarAttackBonus(stars) {
  const value = Math.max(0, Number(stars) || 0);
  if (value >= 14) return 6;
  if (value >= 13) return 5;
  if (value >= 12) return 4;
  if (value >= 10) return 3;
  if (value >= 6) return 1;
  return 0;
}

export function getStarCooldownReduction(baseCooldown, stars) {
  const base = Math.max(0, Number(baseCooldown) || 0);
  if (base <= 6) return 0;

  const value = Math.max(0, Number(stars) || 0);
  let reduction = 0;
  if (value >= 2) reduction += 1;
  if (value >= 4) reduction += 1;
  if (value >= 8) reduction += 1;
  return Math.min(2, reduction);
}

export function getStarDefenseBonus(stars) {
  const value = Math.max(0, Number(stars) || 0);
  let bonus = 0;
  if (value >= 2) bonus += 1;
  if (value >= 4) bonus += 1;
  return bonus;
}

export function isDefenseBattleCard(card) {
  return Number(card?.atkStyle ?? card?.atk_style) === 1;
}

export function calculateCardStats(card, craftQuality = 2, stars = 0) {
  const quality = normalizeBattleCraftQuality(craftQuality);
  const P = getBattleQualityMultiplier(quality);
  const Q = Math.max(0, Number(stars) || 0);
  const baseAtk = Math.max(0, Number(card?.atk ?? card?.card_atk) || 0);
  // 原始攻击为 0 的治疗/辅助/防御卡永远保持 0 攻击。
  // 星级只能强化“原本具备攻击能力”的卡，不能凭空给蒲公英医生等辅助卡制造攻击力。
  const R = baseAtk > 0 ? getStarAttackBonus(Q) : 0;
  const baseHp = Math.max(0, Number(card?.hp ?? card?.card_hp) || 0);
  const baseCooldown = Math.max(0, Number(card?.cooldown ?? card?.card_cd) || 0);
  const M = getStarCooldownReduction(baseCooldown, Q);
  const defense = isDefenseBattleCard(card);
  const V = defense && baseCooldown <= 6 ? getStarDefenseBonus(Q) : 0;
  const mult = P + 0.08 * Q;
  const hpMult = defense ? P + 0.16 * Q + 0.16 * V : mult;

  return Object.freeze({
    atk: Math.round((baseAtk + R) * mult * 100) / 100,
    hp: Math.round(baseHp * hpMult * 100) / 100,
    cd: Math.max(6, baseCooldown - M),
    baseAtk,
    baseHp,
    baseCooldown,
    quality,
    P,
    Q,
    R,
    M,
    V,
    mult,
    hpMult,
    defense,
  });
}

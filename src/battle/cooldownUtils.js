export function getCardCooldownVisualState(cd, cardCooldown) {
  const effectiveMaxCd = cardCooldown || 8;
  const normalizedCd = Math.min(1, Math.max(0, cd / Math.max(1e-6, effectiveMaxCd)));
  const maskScale = normalizedCd;
  return {
    effectiveMaxCd,
    normalizedCd,
    maskScale,
  };
}

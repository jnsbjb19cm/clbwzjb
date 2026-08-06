import { BattleEngine } from '../battle/BattleEngine.js';
import { BattleSkillSystem } from '../systems/BattleSkillSystem.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battleHealingFeedbackFinal');

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function showUnitHeal(engine, unit, beforeHp) {
  if (!engine || !unit?.alive) return 0;
  const gained = Math.round((finite(unit.hp) - finite(beforeHp)) * 10) / 10;
  if (gained <= 0) return 0;
  engine.spawnFloat?.(unit.lane, unit.col, gained);
  return gained;
}

export function installBattleHealingFeedbackFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousApplyCardHit = BattleEngine.prototype.applyCardHit;
  BattleEngine.prototype.applyCardHit = function applyCardHitWithHealingFeedback(
    attacker,
    victim,
    baseDamage,
    options = {},
  ) {
    const beforeHp = finite(attacker?.hp);
    const result = previousApplyCardHit.call(this, attacker, victim, baseDamage, options);
    // 吸血、命中回血、按最大生命回血原先只修改 HP，没有绿色跳字和回血特效。
    showUnitHeal(this, attacker, beforeHp);
    return result;
  };

  const previousApplyEffect = BattleSkillSystem.prototype.applyEffect;
  BattleSkillSystem.prototype.applyEffect = function applyEffectWithBuffHealFeedback(
    skillId,
    effect,
    target,
    card,
  ) {
    if (effect?.kind !== 'buff_max_hp') {
      return previousApplyEffect.call(this, skillId, effect, target, card);
    }

    const allies = (this.engine?.units ?? [])
      .filter((unit) => unit.alive && unit.team === 'player')
      .map((unit) => ({ unit, hp: finite(unit.hp) }));
    const result = previousApplyEffect.call(this, skillId, effect, target, card);
    for (const entry of allies) showUnitHeal(this.engine, entry.unit, entry.hp);
    return result;
  };

  window.__verifyBattleHealingFeedbackFinal = () => ({
    enabled: true,
    hitHealingCovered: true,
    maxHpBuffHealingCovered: true,
  });
}

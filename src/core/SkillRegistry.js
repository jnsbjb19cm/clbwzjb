/** 英雄技能槽数量，对应 Q/W/E/R/T/Y。 */
export const SKILL_SLOT_COUNT = 6;
export const SKILL_HOTKEYS = ['Q', 'W', 'E', 'R', 'T', 'Y'];

/** 英雄 MP：战斗中自动恢复。 */
export const HERO_MP_MAX = 100;
export const HERO_MP_START = 100;
export const HERO_MP_REGEN = 8;
export const HERO_MP_REGEN_INTERVAL = 1.6;

/** 初始只装备非天赋技能；其余技能必须先在天赋树解锁。 */
export const DEFAULT_SKILL_LOADOUT = [503, 504, 505, null, null, null];

/** 主动技能的战斗效果。 */
export const SKILL_EFFECTS = {
  500: { kind: 'aoe_damage', radius: 1, damage: 60, needsTarget: true, label: '3×3范围伤害' },
  501: { kind: 'row_damage_stun', damage: 35, stunSec: 5, needsTarget: true, label: '整行35伤害并眩晕5秒' },
  502: { kind: 'heal_all_allies', amount: 30, label: '治疗己方全场' },
  503: { kind: 'freeze_all_enemies', freezeSec: 5, slowSec: 5, label: '冻结全场敌人' },
  504: { kind: 'heal_hero', amount: 200, label: '治疗己方基地' },
  505: { kind: 'buff_max_hp', amount: 10, duration: 15, label: '生命上限提升' },
  506: { kind: 'cell_damage', damage: 120, needsTarget: true, label: '单格雷击' },
  507: { kind: 'fire_wall', dps: 10, duration: 10, needsTarget: true, label: '纵向火墙' },
  514: { kind: 'poison_aoe', radius: 1, dps: 4, duration: 10, needsTarget: true, label: '3×3毒雾' },
  517: { kind: 'damage_all_enemies', damage: 80, label: '全屏陨石伤害' },
  518: { kind: 'invuln_all_allies', duration: 10, label: '全场短暂无敌' },
  522: { kind: 'buff_atk_allies', amount: 10, duration: 15, label: '全场攻击强化' },
  523: { kind: 'row_damage', damage: 50, needsTarget: true, label: '横向雷弹' },
  527: { kind: 'thunderstorm', damage: 5, label: '全体雷击并汇总伤害' },
  537: { kind: 'firebird', damage: 50, burnDps: 3, burnSec: 8, label: '全体50伤害并灼烧8秒' },
  538: { kind: 'sacred_revival', amount: 50, hotAmount: 5, hotEvery: 2, duration: 10, label: '全体恢复并持续治疗' },
  539: { kind: 'fatal_curse', dps: 5, duration: 10, vulnerability: 3, label: '持续伤害并增伤3点' },
};

export function isActiveSkillCard(card) {
  return card?.type === 4 && card.id >= 500 && card.id < 600;
}

export function getSkillEffect(cardId) {
  return SKILL_EFFECTS[Number(cardId)] ?? null;
}

export function getSkillMpCost(card) {
  if (!card) return 99;
  if (!card.cost) return 0;
  return Math.max(5, Math.round(card.cost * 0.15));
}

export function getSkillCooldownSec(card) {
  if (!card) return 20;
  return Math.max(8, Math.round((card.cooldown || 40) * 0.5));
}

export function getSkillIcon(card) {
  if (!card) return '✦';
  const name = card.name ?? '';
  if (name.includes('治疗') || name.includes('医疗') || name.includes('圣光') || name.includes('复苏')) return '💚';
  if (name.includes('冻结') || name.includes('暴风') || name.includes('冰')) return '❄';
  if (name.includes('火') || name.includes('陨石')) return '🔥';
  if (name.includes('毒') || name.includes('诅咒')) return '☣';
  if (name.includes('盾') || name.includes('结界')) return '🛡';
  if (name.includes('雷') || name.includes('闪电')) return '⚡';
  return '✦';
}
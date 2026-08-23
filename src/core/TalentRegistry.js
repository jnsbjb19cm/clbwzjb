export const TALENT_NODES = [
  { id: 'core', name: '勇者之心', branch: 'center', x: 50, y: 50, cost: 0, prerequisites: [], hpBonus: 0, desc: '天赋树核心。' },

  { id: 'north_vitality', name: '生命锻炼', branch: 'north', x: 50, y: 36, cost: 1, prerequisites: ['core'], hpBonus: 100, desc: '基地生命上限 +100。' },
  { id: 'north_bark', name: '树皮护体', kind: 'minor', branch: 'north', x: 42, y: 34, cost: 1, prerequisites: ['north_vitality'], hpBonus: 35, desc: '小天赋：基地生命上限 +35。' },
  { id: 'north_breath', name: '自然呼吸', kind: 'minor', branch: 'north', x: 58, y: 34, cost: 1, prerequisites: ['north_vitality'], mpBonus: 8, desc: '小天赋：魔力上限 +8。' },
  { id: 'medical', name: '医疗术', branch: 'north', x: 50, y: 24, cost: 1, prerequisites: ['north_vitality'], skillId: 502, hpBonus: 50, desc: '解锁医疗术，基地生命上限 +50。' },
  { id: 'sacred_revival', name: '神圣复苏', branch: 'north', x: 50, y: 10, cost: 1, prerequisites: ['medical'], skillId: 538, hpBonus: 100, desc: '全体瞬间恢复50生命，并持续恢复。' },

  { id: 'east_power', name: '稳固阵线', branch: 'east', x: 64, y: 50, cost: 1, prerequisites: ['core'], hpBonus: 75, desc: '基地生命上限 +75。' },
  { id: 'east_focus', name: '专注', kind: 'minor', branch: 'east', x: 66, y: 42, cost: 1, prerequisites: ['east_power'], mpBonus: 6, desc: '小天赋：魔力上限 +6。' },
  { id: 'east_guard', name: '护阵', kind: 'minor', branch: 'east', x: 66, y: 58, cost: 1, prerequisites: ['east_power'], hpBonus: 35, desc: '小天赋：基地生命上限 +35。' },
  { id: 'tomato_bomb', name: '番茄炸弹', branch: 'east', x: 75, y: 50, cost: 1, prerequisites: ['east_power'], skillId: 500, desc: '解锁番茄炸弹。' },
  { id: 'stone', name: '巨石', branch: 'east', x: 84, y: 39, cost: 1, prerequisites: ['tomato_bomb'], skillId: 501, desc: '敌方一行受到35伤害并眩晕5秒。' },
  { id: 'fire_wall', name: '火墙', branch: 'east', x: 84, y: 61, cost: 1, prerequisites: ['tomato_bomb'], skillId: 507, desc: '解锁持续火墙。' },
  { id: 'meteor_rain', name: '陨石雨', branch: 'east', x: 94, y: 39, cost: 1, prerequisites: ['tomato_bomb', 'stone'], skillId: 517, desc: '解锁全屏陨石雨。' },
  { id: 'firebird', name: '火鸟', branch: 'east', x: 94, y: 61, cost: 1, prerequisites: ['tomato_bomb'], skillId: 537, desc: '全体50伤害并持续灼烧。' },

  { id: 'south_mana', name: '魔力扩容', branch: 'south', x: 50, y: 64, cost: 1, prerequisites: ['core'], mpBonus: 20, hpBonus: 50, desc: '魔力上限 +20，基地生命 +50。' },
  { id: 'south_well', name: '魔力泉', kind: 'minor', branch: 'south', x: 42, y: 66, cost: 1, prerequisites: ['south_mana'], mpBonus: 8, desc: '小天赋：魔力上限 +8。' },
  { id: 'south_anchor', name: '扎根', kind: 'minor', branch: 'south', x: 58, y: 66, cost: 1, prerequisites: ['south_mana'], hpBonus: 35, desc: '小天赋：基地生命上限 +35。' },
  { id: 'thunderbolt', name: '雷弹', branch: 'south', x: 40, y: 76, cost: 1, prerequisites: ['south_mana'], skillId: 523, desc: '解锁横向雷弹。' },
  { id: 'lightning_hammer', name: '闪电锤', branch: 'south', x: 60, y: 76, cost: 1, prerequisites: ['south_mana'], skillId: 506, desc: '解锁闪电锤。' },
  { id: 'thunderstorm', name: '雷霆风暴', branch: 'south', x: 50, y: 92, cost: 1, prerequisites: ['thunderbolt', 'lightning_hammer'], skillId: 527, hpBonus: 75, desc: '全体受击，最高生命目标承受汇总闪电伤害。' },

  { id: 'west_resolve', name: '坚韧意志', branch: 'west', x: 36, y: 50, cost: 1, prerequisites: ['core'], hpBonus: 100, desc: '基地生命上限 +100。' },
  { id: 'west_antidote', name: '抗毒', kind: 'minor', branch: 'west', x: 34, y: 42, cost: 1, prerequisites: ['west_resolve'], hpBonus: 35, desc: '小天赋：基地生命上限 +35。' },
  { id: 'west_reserve', name: '魔力储备', kind: 'minor', branch: 'west', x: 34, y: 58, cost: 1, prerequisites: ['west_resolve'], mpBonus: 6, desc: '小天赋：魔力上限 +6。' },
  { id: 'poison_mist', name: '毒雾', branch: 'west', x: 24, y: 40, cost: 1, prerequisites: ['west_resolve'], skillId: 514, desc: '解锁毒雾。' },
  { id: 'battle_roar', name: '疯狂咆哮', branch: 'west', x: 24, y: 60, cost: 1, prerequisites: ['west_resolve'], skillId: 522, desc: '解锁疯狂咆哮。' },
  { id: 'fatal_curse', name: '致命诅咒', branch: 'west', x: 10, y: 36, cost: 1, prerequisites: ['poison_mist'], skillId: 539, desc: '持续伤害并使敌方受到的伤害提高3点。' },
  { id: 'guardian_shield', name: '圣盾术', branch: 'west', x: 10, y: 64, cost: 1, prerequisites: ['battle_roar'], skillId: 518, hpBonus: 75, desc: '解锁全体短暂无敌。' },
];

export const TALENT_NODE_MAP = new Map(TALENT_NODES.map((node) => [node.id, node]));
export const TALENT_SKILL_IDS = new Set(TALENT_NODES.map((node) => node.skillId).filter(Boolean));

export function getTalentPointBudget(playerLevel) {
  return Math.max(1, Math.min(25, Number(playerLevel) || 1));
}

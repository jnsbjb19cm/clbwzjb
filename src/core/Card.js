import {
  CARD_CATEGORY,
  CARD_CATEGORY_LABEL,
  isMonsterCategory,
  isPlantCategory,
  resolveCardCategory,
} from './CardCategory.js';
import { ATK_STYLE, CARD_QUALITY, CARD_TYPE, VIEW_TYPE } from './constants.js';

/**
 * 卡牌实体 - 对应原 card.xml 单条记录
 */
export class Card {
  constructor(raw) {
    Object.assign(this, raw);
    this.id = raw.card_id;
    this.name = raw.card_name;
    this.atk = this.id === 56 ? 18 : raw.card_atk;
    this.hp = this.id === 56 ? 180 : raw.card_hp;
    this.cost = raw.cost_a;
    /* 当前规则只保留1~5级；旧数据中的6级统一降为5级。 */
    this.quality = Math.max(1, Math.min(5, Number(raw.card_quality) || 1));
    this.type = raw.card_type;
    this.cardCategory = resolveCardCategory(raw);
    this.card_category = this.cardCategory;
    this.cooldown = raw.card_cd;
    this.moveSpeed = raw.move_speed;
    this.atkSpeed = raw.atk_speed;
    this.atkStyle = raw.atk_style;
    this.viewType = raw.card_view_type;
    this.visible = raw.show_card === 1;
    this.spriteRes = String(raw.res);
  }

  get qualityInfo() {
    return CARD_QUALITY[this.quality] ?? CARD_QUALITY[1];
  }

  get typeLabel() {
    return CARD_TYPE[this.type] ?? '未知';
  }

  get categoryLabel() {
    return CARD_CATEGORY_LABEL[this.cardCategory] ?? '未知';
  }

  get atkStyleLabel() {
    return ATK_STYLE[this.atkStyle] ?? `方式${this.atkStyle}`;
  }

  get viewTypeLabel() {
    return VIEW_TYPE[this.viewType] ?? `显示${this.viewType}`;
  }

  /** 是否为可收集的士兵/技能卡 */
  isCollectible() {
    return this.visible && this.id < 500;
  }

  /** 是否为召唤物 */
  isSummon() {
    return !this.visible && this.type === 1;
  }

  /** 是否为主动技能卡 */
  isActiveSkill() {
    return this.cardCategory === CARD_CATEGORY.ACTIVE_SKILL;
  }

  isPassiveSkill() {
    return this.cardCategory === CARD_CATEGORY.PASSIVE_SKILL;
  }

  isSpecialCard() {
    return this.cardCategory === CARD_CATEGORY.SPECIAL;
  }

  /** 植物卡消耗阳光，怪物卡消耗食物；技能/特殊卡不参与这两个阵营判断。 */
  isPlant() {
    return isPlantCategory(this);
  }

  isMonster() {
    return isMonsterCategory(this);
  }

  toJSON() {
    return {
      id: this.id,
      name: this.name,
      atk: this.atk,
      hp: this.hp,
      cost: this.cost,
      quality: this.quality,
      type: this.type,
      card_category: this.cardCategory,
      desc: this.desc,
      cooldown: this.cooldown,
      atkStyle: this.atkStyle,
      viewType: this.viewType,
      spriteRes: this.spriteRes,
    };
  }
}

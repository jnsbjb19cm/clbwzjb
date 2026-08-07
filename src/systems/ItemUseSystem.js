import { formatCraftCardName } from '../core/constants.js';
import { HeroSkillStore } from '../core/HeroSkillStore.js';
import {
  functionalItemPickerCount,
  isDirectFunctionalItem,
  isFunctionalCardPickerItem,
  useDirectFunctionalItem,
} from './FunctionalItemSystem.js';

const FIXED_GIFTS = { 1:{gold:5000}, 2:{gem:10}, 3:{honor:5000}, 4:{stamina:6}, 5:{exp:200} };
const RANDOM_ITEM_POOL = [1,2,3,4,5,10001,10002,30055];

export class ItemUseSystem {
  constructor(cardDb, itemDb, { heroSkills = null } = {}) {
    this.cardDb = cardDb;
    this.itemDb = itemDb;
    this.heroSkills = heroSkills;
  }

  isUsable(item) {
    if (!item || item.type !== 1) return false;
    const id = Number(item.id);
    if (isFunctionalCardPickerItem(id) || isDirectFunctionalItem(id)) return true;
    if (item.function === 13) return true;
    if (item.function === 2) return /礼盒|礼包|卡包|卡蛋|药水/.test(item.showType ?? '');
    if (item.function === 1 && /礼盒/.test(item.showType ?? '')) return true;
    return false;
  }

  use(item, slotIndex, inventory, cardInventory, player) {
    if (!this.isUsable(item)) return { ok: false, error: '该物品不可使用' };
    const slot = inventory.getSlots()[slotIndex];
    if (!slot || slot.itemId !== item.id || slot.count < 1) return { ok: false, error: '物品不存在' };
    const id = Number(item.id);
    if (isFunctionalCardPickerItem(id)) {
      return { ok: true, picker: true, multi: functionalItemPickerCount(id) };
    }
    if (isDirectFunctionalItem(id)) {
      return useDirectFunctionalItem({
        item,
        slotIndex,
        inventory,
        player,
        heroSkills: this.heroSkills ?? (id === 87 ? new HeroSkillStore(this.cardDb) : null),
      });
    }
    if (item.function === 13 || /卡包|卡蛋/.test(item.showType ?? '')) {
      if (cardInventory.getFreeSlots() < 1) return { ok: false, error: '卡牌背包已满' };
      return this.openCardPack(item, slotIndex, inventory, cardInventory);
    }
    return this.openGift(item, slotIndex, inventory, player);
  }

  openGift(item, slotIndex, inventory, player) {
    const fixed = FIXED_GIFTS[item.id], rewards = fixed ? { ...fixed } : this.parseDescRewards(item);
    if (!rewards || Object.keys(rewards).length === 0) {
      if (item.function === 1) {
        const pick = RANDOM_ITEM_POOL[Math.floor(Math.random() * RANDOM_ITEM_POOL.length)];
        inventory.consumeAt(slotIndex, 1);
        if (!inventory.addItem(pick, 1)) {
          inventory.addItem(item.id, 1);
          return { ok: false, error: '背包已满' };
        }
        return { ok: true, message: '获得 ' + (this.itemDb.getById(pick)?.name ?? '道具#' + pick) };
      }
      return { ok: false, error: '暂未配置该礼盒奖励' };
    }
    inventory.consumeAt(slotIndex, 1);
    const parts = [];
    if (rewards.gold) { player.gold += rewards.gold; parts.push(rewards.gold + '金币'); }
    if (rewards.gem) { player.gem += rewards.gem; parts.push(rewards.gem + '钻石'); }
    if (rewards.honor) { player.honor = (player.honor ?? 0) + rewards.honor; parts.push(rewards.honor + '荣誉'); }
    return { ok: true, message: '打开「' + item.name + '」获得 ' + parts.join('、') };
  }

  parseDescRewards(item) {
    const d = item.desc ?? '', g = d.match(/(\d+)\s*金币/), gm = d.match(/(\d+)\s*红钻/), h = d.match(/(\d+)\s*点?荣誉/);
    const out = {};
    if (g) out.gold = Number(g[1]);
    if (gm) out.gem = Number(gm[1]);
    if (h) out.honor = Number(h[1]);
    return Object.keys(out).length ? out : null;
  }

  openCardPack(item, slotIndex, inventory, cardInventory) {
    const maxQ = Math.min(6, Math.max(1, item.quality ?? 2));
    const pool = this.cardDb.getCollectibleCards().filter(c => c.quality <= maxQ);
    if (!pool.length) return { ok: false, error: '卡池为空' };
    const weights = pool.map(c => Math.max(1, maxQ - c.quality + 1));
    const total = weights.reduce((s, w) => s + w, 0);
    let r = Math.random() * total, card = pool[0];
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r <= 0) { card = pool[i]; break; }
    }
    const res = cardInventory.addCard(card.id, 0, { craftQuality: 1, strengthLv: 0 });
    if (!res.ok) return { ok: false, error: '卡牌背包已满' };
    inventory.consumeAt(slotIndex, 1);
    return { ok: true, message: '获得 ' + formatCraftCardName(1, card.name) };
  }
}

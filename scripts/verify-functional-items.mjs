import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyFunctionalCardItem,
  isDirectFunctionalItem,
  isFunctionalCardPickerItem,
  useDirectFunctionalItem,
} from '../src/systems/FunctionalItemSystem.js';
import { purchaseShopItem } from '../src/systems/ShopPurchaseSystem.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const functionalItems = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../src/data/functionalItems.json'), 'utf8'),
);
const itemMap = new Map(functionalItems.map((item) => [Number(item.item_id), {
  id: Number(item.item_id),
  name: item.item_name,
  effectValue: Number(item.effect_value) || 0,
}]));

for (let id = 80; id <= 92; id += 1) {
  const item = itemMap.get(id);
  assert.ok(item, `功能道具 ${id} 必须进入统一功能道具数据`);
  assert.ok(item.name, `功能道具 ${id} 必须有名称`);
  assert.equal(
    isFunctionalCardPickerItem(id) || isDirectFunctionalItem(id),
    true,
    `功能道具 ${id} 必须有明确使用类型`,
  );
}

class FakeInventory {
  constructor() {
    this.state = { slotCount: 30, slots: Array.from({ length: 30 }, () => null) };
  }
  save() {}
  getSlots() { return this.state.slots; }
  getSlotCount() { return this.state.slotCount; }
  countItem(itemId) {
    return this.state.slots.reduce((sum, slot) => sum + (slot?.itemId === Number(itemId) ? slot.count : 0), 0);
  }
  addItem(itemId, count = 1) {
    if (!Number.isInteger(Number(itemId)) || count <= 0) return false;
    const same = this.state.slots.find((slot) => slot?.itemId === Number(itemId));
    if (same) { same.count += count; return true; }
    const index = this.state.slots.findIndex((slot) => !slot);
    if (index < 0) return false;
    this.state.slots[index] = { itemId: Number(itemId), count };
    return true;
  }
  consumeAt(index, count = 1) {
    const slot = this.state.slots[index];
    if (!slot || slot.count < count) return false;
    slot.count -= count;
    if (slot.count <= 0) this.state.slots[index] = null;
    return true;
  }
  expandBySlots(amount) {
    const add = Math.max(0, Math.floor(Number(amount) || 0));
    if (add <= 0) return { ok: false, error: '扩容数量无效' };
    const before = this.state.slotCount;
    this.state.slotCount += add;
    while (this.state.slots.length < this.state.slotCount) this.state.slots.push(null);
    return { ok: true, added: this.state.slotCount - before, slotCount: this.state.slotCount };
  }
}

const inventory = new FakeInventory();
const cardInventory = { saved: 0, save() { this.saved += 1; } };
const player = { gold: 500000, gem: 1000, honor: 0, exp: 0, extraTalentPoints: 0 };
const first = {
  cardId: 7,
  craftQuality: 2,
  strengthLv: 0,
  star: 0,
  exp: 0,
  customName: null,
  awakened: false,
  attributeRoll: null,
  powderSpent: {},
};
const second = {
  cardId: 22,
  craftQuality: 2,
  strengthLv: 0,
  star: 0,
  exp: 0,
  customName: null,
  awakened: false,
  attributeRoll: null,
  powderSpent: {},
};
const firstCard = { id: 7, name: '西瓜太郎' };

function grant(id) {
  assert.equal(inventory.addItem(id, 1), true, `测试前应能加入道具 ${id}`);
  const index = inventory.getSlots().findIndex((slot) => slot?.itemId === id);
  assert.ok(index >= 0);
  return index;
}

let idx = grant(80);
let result = applyFunctionalCardItem({
  itemId: 80, itemSlotIndex: idx, slot: first, card: firstCard,
  inventory, cardInventory, random: () => 0.1,
});
assert.equal(result.ok, true);
assert.equal(first.craftQuality, 4);

idx = grant(81);
result = applyFunctionalCardItem({
  itemId: 81, itemSlotIndex: idx, slot: first, card: firstCard,
  inventory, cardInventory, random: () => 0.5,
});
assert.equal(result.ok, true);
assert.deepEqual(first.attributeRoll, { atk: 4, hp: 4, cd: 4 });

first.craftQuality = 2;
idx = grant(82);
result = applyFunctionalCardItem({ itemId: 82, itemSlotIndex: idx, slot: first, card: firstCard, inventory, cardInventory });
assert.equal(result.ok, true);
assert.equal(first.craftQuality, 3);

idx = grant(83);
result = applyFunctionalCardItem({ itemId: 83, itemSlotIndex: idx, slot: first, card: firstCard, inventory, cardInventory });
assert.equal(result.ok, true);
assert.equal(first.craftQuality, 5);
assert.equal(first.awakened, true);

idx = grant(84);
result = useDirectFunctionalItem({ item: itemMap.get(84), slotIndex: idx, inventory, player });
assert.equal(result.ok, true);
assert.equal(player.extraTalentPoints, 1);
assert.equal(player.skillBookPoints.attack, 1);

first.strengthLv = 5;
first.star = 5;
first.powderSpent = { 10001: 4, 10002: 3 };
const powder1Before = inventory.countItem(10001);
const powder2Before = inventory.countItem(10002);
idx = grant(88);
result = applyFunctionalCardItem({ itemId: 88, itemSlotIndex: idx, slot: first, card: firstCard, inventory, cardInventory });
assert.equal(result.ok, true);
assert.equal(first.strengthLv, 0);
assert.equal(inventory.countItem(10001), powder1Before + 4);
assert.equal(inventory.countItem(10002), powder2Before + 3);

first.exp = 321;
second.exp = 50;
idx = grant(89);
result = applyFunctionalCardItem({ itemId: 89, itemSlotIndex: idx, slot: first, card: firstCard, second, inventory, cardInventory });
assert.equal(result.ok, true);
assert.equal(first.exp, 0);
assert.equal(second.exp, 371);

idx = grant(90);
result = applyFunctionalCardItem({ itemId: 90, itemSlotIndex: idx, slot: first, card: firstCard, name: '测试自定义名', inventory, cardInventory });
assert.equal(result.ok, true);
assert.equal(first.customName, '测试自定义名');
assert.equal(firstCard.name, '西瓜太郎', '命名不能修改卡牌模板');

idx = grant(87);
result = useDirectFunctionalItem({
  item: itemMap.get(87), slotIndex: idx, inventory, player,
  heroSkills: { resetTalents: () => 3 },
});
assert.equal(result.ok, true);
assert.equal(player.extraTalentPoints, 4);

idx = grant(91);
result = useDirectFunctionalItem({ item: itemMap.get(91), slotIndex: idx, inventory, player });
assert.equal(result.ok, true);
assert.equal(player.buffs.pveShield, 20);

const slotsBefore = inventory.getSlotCount();
idx = grant(92);
result = useDirectFunctionalItem({ item: itemMap.get(92), slotIndex: idx, inventory, player });
assert.equal(result.ok, true);
assert.equal(inventory.getSlotCount(), slotsBefore + 10);

const fakeItemDb = { getById: (id) => id === 80 ? itemMap.get(80) : null };
const fakePurchaseInventory = { addItem: () => true };
const goldBefore = player.gold;
assert.throws(
  () => purchaseShopItem({
    itemDb: fakeItemDb,
    inventory: fakePurchaseInventory,
    player,
    item: { name: '坏配置', effect: { type: 'inventory', realId: 999999, count: 1 } },
    price: 1234,
  }),
  /不存在于 ItemDatabase/,
);
assert.equal(player.gold, goldBefore, '商品配置错误时不得扣钱');

const shopGoldBefore = player.gold;
const purchase = purchaseShopItem({
  itemDb: fakeItemDb,
  inventory: fakePurchaseInventory,
  player,
  item: { name: '洗练石·品质', effect: { type: 'inventory', realId: 80, count: 1 } },
  price: 25000,
});
assert.equal(purchase.ok, true);
assert.equal(player.gold, shopGoldBefore - 25000);

assert.ok(cardInventory.saved >= 6, '卡牌功能修改必须持久化实例');
console.log('Functional shop item domain verification passed.');

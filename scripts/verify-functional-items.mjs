import assert from 'node:assert/strict';

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
  clear() { this.map.clear(); }
}

globalThis.localStorage = new MemoryStorage();
globalThis.Audio = class {
  play() { return Promise.resolve(); }
  pause() {}
  addEventListener() {}
  cloneNode() { return new this.constructor(); }
};
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
globalThis.performance ??= { now: () => 0 };

const { CardDatabase } = await import('../src/core/CardDatabase.js');
const { CardInventoryStore } = await import('../src/core/CardInventoryStore.js');
const { ItemDatabase, InventoryStore } = await import('../src/core/ItemDatabase.js');
const { ItemUseSystem } = await import('../src/systems/ItemUseSystem.js');
const { BagView } = await import('../src/ui/BagView.js');
const { ShopView } = await import('../src/ui/ShopView.js');

const cardDb = new CardDatabase();
const itemDb = new ItemDatabase();
const inventory = new InventoryStore(itemDb);
const cardInventory = new CardInventoryStore(cardDb);
const player = { gold: 500000, gem: 1000, honor: 0, exp: 0, extraTalentPoints: 0 };
const itemUse = new ItemUseSystem(cardDb, itemDb);
const bag = new BagView(itemDb, inventory, cardDb, cardInventory, player);

for (let id = 80; id <= 92; id += 1) {
  const item = itemDb.getById(id);
  assert.ok(item, `功能道具 ${id} 必须进入统一 ItemDatabase`);
  assert.equal(item.id, id);
  assert.ok(item.name, `功能道具 ${id} 必须有名称`);
}

const first = cardInventory.getSlots().find((slot) => slot?.cardId);
const second = cardInventory.getSlots().find((slot) => slot?.cardId && slot !== first && slot.cardId !== first.cardId)
  ?? cardInventory.getSlots().find((slot) => slot?.cardId && slot !== first);
assert.ok(first && second, '需要至少两张卡测试功能道具');
const firstCard = cardDb.getById(first.cardId);

function grantFunctional(id) {
  assert.equal(inventory.addItem(id, 1), true, `测试前应能加入道具 ${id}`);
  const index = inventory.getSlots().findIndex((slot) => slot?.itemId === id);
  assert.ok(index >= 0, `道具 ${id} 必须存在于背包`);
  return index;
}

// 品质洗练
let idx = grantFunctional(80);
let result = bag._applyCardEffect(80, idx, first, firstCard);
assert.equal(result.ok, true);
assert.ok(first.craftQuality >= 1 && first.craftQuality <= 5);

// 属性洗练写入真实实例词条
idx = grantFunctional(81);
result = bag._applyCardEffect(81, idx, first, firstCard);
assert.equal(result.ok, true);
assert.ok(first.attributeRoll && Number.isFinite(first.attributeRoll.atk));

// 品质升阶
first.craftQuality = 2;
idx = grantFunctional(82);
result = bag._applyCardEffect(82, idx, first, firstCard);
assert.equal(result.ok, true);
assert.equal(first.craftQuality, 3);

// 逆天觉醒：使用独立 awakened 状态，不创建不存在的第6制作品质
idx = grantFunctional(83);
result = bag._applyCardEffect(83, idx, first, firstCard);
assert.equal(result.ok, true);
assert.equal(first.craftQuality, 5);
assert.equal(first.awakened, true);

// 技能书直接增加可消费天赋点
idx = grantFunctional(84);
const attackBook = itemUse.use(itemDb.getById(84), idx, inventory, cardInventory, player);
assert.equal(attackBook.ok, true);
assert.equal(player.extraTalentPoints, 1);
assert.equal(player.skillBookPoints.attack, 1);

// 强化重置必须按实例记录原样返还粉末
first.strengthLv = 5;
first.star = 5;
first.powderSpent = { 10001: 4, 10002: 3 };
const powder1Before = inventory.countItem(10001);
const powder2Before = inventory.countItem(10002);
idx = grantFunctional(88);
result = bag._applyCardEffect(88, idx, first, firstCard);
assert.equal(result.ok, true);
assert.equal(first.strengthLv, 0);
assert.equal(first.star, 0);
assert.equal(inventory.countItem(10001), powder1Before + 4);
assert.equal(inventory.countItem(10002), powder2Before + 3);

// 卡牌经验转移
first.exp = 321;
second.exp = 50;
idx = grantFunctional(89);
result = bag._applyCardEffect(89, idx, first, firstCard, { second });
assert.equal(result.ok, true);
assert.equal(first.exp, 0);
assert.equal(second.exp, 371);

// 命名写实例而不是改 CardDatabase 模板
const originalTemplateName = firstCard.name;
idx = grantFunctional(90);
result = bag._applyCardEffect(90, idx, first, firstCard, { name: '测试自定义名' });
assert.equal(result.ok, true);
assert.equal(first.customName, '测试自定义名');
assert.equal(firstCard.name, originalTemplateName);

// PVE觉醒石记录下一场护盾
idx = grantFunctional(91);
const shield = itemUse.use(itemDb.getById(91), idx, inventory, cardInventory, player);
assert.equal(shield.ok, true);
assert.equal(player.buffs.pveShield, 20);

// 背包扩容符真实扩充 InventoryStore 槽位
const slotsBefore = inventory.getSlotCount();
idx = grantFunctional(92);
const expand = itemUse.use(itemDb.getById(92), idx, inventory, cardInventory, player);
assert.equal(expand.ok, true);
assert.ok(inventory.getSlotCount() > slotsBefore, '扩容符必须增加真实道具背包格数');

// 商城失败必须抛出且不扣金币
const shop = new ShopView(itemDb, inventory, cardDb, cardInventory, player);
const goldBefore = player.gold;
assert.throws(
  () => shop.purchaseItem({ name: '坏配置', effect: { type: 'inventory', realId: 999999, count: 1 } }, 1234),
  /不存在于 ItemDatabase/,
);
assert.equal(player.gold, goldBefore, '商品配置错误时不得扣钱');

console.log('Functional shop item verification passed.');

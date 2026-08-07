import itemsJson from '../data/item.json';
import functionalItemsJson from '../data/functionalItems.json';
import expandBagJson from '../data/expandBag.json';
import { BAG_MAX_STACK, TRIAL_ITEM_SLOT_COUNT } from './constants.js';
import { Item } from './Item.js';
import { CraftMaterialRegistry } from './CraftMaterialRegistry.js';

const DEFAULT_SLOT_COUNT = TRIAL_ITEM_SLOT_COUNT;
export const ITEM_INVENTORY_STORAGE_KEY = 'clbwz_inventory_v1';
const STORAGE_KEY = ITEM_INVENTORY_STORAGE_KEY;
const STARTER_PACK_VERSION = 6;

const craftRegistry = new CraftMaterialRegistry();

export const STRENGTHEN_POWDER_STARTER = [
  { itemId: 10001, count: 200 },
  { itemId: 10002, count: 150 },
  { itemId: 10003, count: 100 },
  { itemId: 10004, count: 80 },
  { itemId: 10005, count: 50 },
];

export const CRAFT_MATERIAL_STARTER = craftRegistry.getStarterItems();

const STARTER_ITEMS = [
  { itemId: 1, count: 20 },
  { itemId: 2, count: 10 },
  { itemId: 3, count: 100 },
  ...STRENGTHEN_POWDER_STARTER,
  { itemId: 30055, count: 300 },
  ...CRAFT_MATERIAL_STARTER,
];

export class ItemDatabase {
  constructor() {
    this.craftRegistry = craftRegistry;
    const merged = [...itemsJson, ...functionalItemsJson];
    this.items = merged.map((raw) => new Item(raw));
    for (const item of craftRegistry.itemMap.values()) {
      if (!this.items.find((i) => i.id === item.id)) this.items.push(item);
    }
    this.itemMap = new Map(this.items.map((i) => [i.id, i]));
    this.expandTable = expandBagJson;
  }

  getById(id) {
    return this.itemMap.get(Number(id)) ?? craftRegistry.getItem(id);
  }

  getExpandCost(slotCount) {
    return this.expandTable.find((r) => r.nowBagNum === slotCount + 1) ?? null;
  }

  getMaxSlots() {
    const last = this.expandTable[this.expandTable.length - 1];
    return last?.nowBagNum ?? DEFAULT_SLOT_COUNT;
  }
}

export class InventoryStore {
  constructor(itemDb) {
    this.itemDb = itemDb;
    this.state = null;
    this.load();
  }

  load() {
    let state;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.slots) && parsed.slotCount >= 20) {
          parsed.slots = parsed.slots.map((slot) => {
            if (!slot) return null;
            const itemId = Number(slot.itemId);
            const count = Number(slot.count);
            if (!Number.isInteger(itemId) || itemId <= 0 || !Number.isFinite(count) || count <= 0) {
              return null;
            }
            return { itemId, count: Math.floor(count) };
          });
          state = parsed;
        }
      }
    } catch {
      /* ignore invalid local state and rebuild */
    }
    if (!state) state = this.createDefault();
    this.state = state;
    this.normalizeCapacity();
    this.ensureTrialSlotCount();
    this.consolidateSlots();
    this.ensureStarterPack();
    return this.state;
  }

  normalizeCapacity() {
    const savedCount = Number(this.state.slotCount);
    const maxSlots = this.itemDb.getMaxSlots();
    this.state.slotCount = Math.max(
      20,
      Number.isInteger(savedCount) ? Math.min(savedCount, maxSlots) : 0,
      Math.min(this.state.slots.length, maxSlots),
    );
    this.state.slots = this.state.slots.slice(0, this.state.slotCount);
    while (this.state.slots.length < this.state.slotCount) this.state.slots.push(null);
  }

  ensureTrialSlotCount() {
    const min = Math.min(DEFAULT_SLOT_COUNT, this.itemDb.getMaxSlots());
    if (this.state.slotCount >= min) return;
    this.state.slotCount = min;
    while (this.state.slots.length < min) this.state.slots.push(null);
    this.save();
  }

  consolidateSlots() {
    const totals = new Map();
    for (const s of this.state.slots) {
      if (!s) continue;
      totals.set(s.itemId, (totals.get(s.itemId) ?? 0) + s.count);
    }
    if (totals.size === 0) return;
    for (let i = 0; i < this.state.slots.length; i++) this.state.slots[i] = null;
    for (const [itemId, count] of totals) this.placeInSlots(this.state.slots, itemId, count);
    this.save();
  }

  ensureStarterPack() {
    let changed = false;
    this.consolidateSlots();
    this.autoExpandForGrant(STARTER_ITEMS);
    for (const { itemId, count } of STARTER_ITEMS) {
      const have = this.countItem(itemId);
      if (have < count) {
        let left = this.placeInSlots(this.state.slots, itemId, count - have);
        if (left > 0) {
          this.autoExpandForGrant([{ itemId, count: left }]);
          left = this.placeInSlots(this.state.slots, itemId, left);
        }
        changed = true;
      }
    }
    if ((this.state.starterPackVersion ?? 0) < STARTER_PACK_VERSION) {
      this.state.starterPackVersion = STARTER_PACK_VERSION;
      changed = true;
    }
    if (changed) this.save();
  }

  grantStarterMaterials() {
    return this.grantItems(CRAFT_MATERIAL_STARTER, '制作材料');
  }

  grantStrengthenPowders() {
    return this.grantItems(STRENGTHEN_POWDER_STARTER, '强化粉');
  }

  grantItems(entries, label) {
    this.consolidateSlots();
    this.autoExpandForGrant(entries);
    const failed = [];
    for (const { itemId, count } of entries) {
      let left = this.placeInSlots(this.state.slots, itemId, count);
      if (left > 0) {
        this.autoExpandForGrant([{ itemId, count: left }]);
        left = this.placeInSlots(this.state.slots, itemId, left);
      }
      if (left > 0) {
        const item = this.itemDb.getById(itemId);
        failed.push({ itemId, name: item?.name ?? itemId, left });
      }
    }
    this.save();
    return { ok: failed.length === 0, failed, label };
  }

  autoExpandForGrant(entries) {
    const needTypes = new Set(entries.map((e) => e.itemId));
    for (const id of needTypes) {
      if (this.countItem(id) > 0) needTypes.delete(id);
    }
    const needEmpty = needTypes.size;
    const max = this.itemDb.getMaxSlots();
    while (this.getFreeSlots() < needEmpty && this.state.slotCount < max) {
      this.state.slotCount += 1;
      this.state.slots.push(null);
    }
  }

  createDefault() {
    const slotCount = Math.min(DEFAULT_SLOT_COUNT, this.itemDb.getMaxSlots());
    const slots = Array.from({ length: slotCount }, () => null);
    for (const { itemId, count } of STARTER_ITEMS) this.placeInSlots(slots, itemId, count);
    return { slotCount, slots, starterPackVersion: STARTER_PACK_VERSION };
  }

  save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
  }

  reset() {
    this.state = this.createDefault();
    this.save();
  }

  getSlotCount() { return this.state.slotCount; }
  getSlots() { return this.state.slots; }
  getUsedCount() { return this.state.slots.filter(Boolean).length; }

  placeInSlots(slots, itemId, count) {
    const item = this.itemDb.getById(itemId);
    if (!item || count <= 0) return count;

    let left = count;
    const maxStack = item.maxStack ?? BAG_MAX_STACK;
    for (let i = 0; i < slots.length && left > 0; i++) {
      const s = slots[i];
      if (s && s.itemId === itemId && s.count < maxStack) {
        const room = maxStack - s.count;
        const add = Math.min(room, left);
        s.count += add;
        left -= add;
      }
    }
    for (let i = 0; i < slots.length && left > 0; i++) {
      if (!slots[i]) {
        const add = Math.min(maxStack, left);
        slots[i] = { itemId, count: add };
        left -= add;
      }
    }
    return left;
  }

  addItem(itemId, count = 1) {
    if (!Number.isInteger(count) || count <= 0) return false;
    if (!this.itemDb.getById(itemId)) return false;
    const snapshot = this.state.slots.map((slot) => slot ? { ...slot } : null);
    const left = this.placeInSlots(this.state.slots, itemId, count);
    if (left > 0) {
      this.state.slots = snapshot;
      return false;
    }
    this.save();
    return true;
  }

  getFreeSlots() { return this.state.slots.filter((s) => !s).length; }

  removeAt(index, count = 1) {
    if (!Number.isInteger(index) || !Number.isInteger(count) || count <= 0) return false;
    const slot = this.state.slots[index];
    if (!slot) return false;
    slot.count -= count;
    if (slot.count <= 0) this.state.slots[index] = null;
    this.save();
    return true;
  }

  countItem(itemId) {
    const id = Number(itemId);
    let total = 0;
    for (const s of this.state.slots) if (s?.itemId === id) total += s.count;
    return total;
  }

  consumeAt(index, count = 1) { return this.removeAt(index, count); }

  consumeItem(itemId, count) {
    if (!Number.isInteger(count) || count <= 0) return false;
    const id = Number(itemId);
    if (this.countItem(id) < count) return false;
    let left = count;
    for (let i = 0; i < this.state.slots.length && left > 0; i++) {
      const s = this.state.slots[i];
      if (!s || s.itemId !== id) continue;
      const take = Math.min(s.count, left);
      s.count -= take;
      left -= take;
      if (s.count <= 0) this.state.slots[i] = null;
    }
    this.save();
    return true;
  }

  canExpand() { return this.state.slotCount < this.itemDb.getMaxSlots(); }

  getExpandInfo() {
    const next = this.itemDb.getExpandCost(this.state.slotCount);
    if (!next) return null;
    return { nextSlots: next.nowBagNum, gemCost: next.cost };
  }

  expand() {
    const info = this.getExpandInfo();
    if (!info) return { ok: false, error: '已达上限' };
    this.state.slotCount = info.nextSlots;
    while (this.state.slots.length < info.nextSlots) this.state.slots.push(null);
    this.save();
    return { ok: true, gemCost: info.gemCost, slotCount: info.nextSlots };
  }

  expandBySlots(amount) {
    const add = Math.max(0, Math.floor(Number(amount) || 0));
    if (add <= 0) return { ok: false, error: '扩容数量无效' };
    const max = this.itemDb.getMaxSlots();
    if (this.state.slotCount >= max) return { ok: false, error: '背包已达上限' };
    const next = Math.min(max, this.state.slotCount + add);
    while (this.state.slots.length < next) this.state.slots.push(null);
    this.state.slotCount = next;
    this.save();
    return { ok: true, added: next - (next - Math.min(add, next)), slotCount: next };
  }

  organize() {
    this.consolidateSlots();
    const filled = this.state.slots.filter(Boolean);
    filled.sort((a, b) => {
      const ia = this.itemDb.getById(a.itemId);
      const ib = this.itemDb.getById(b.itemId);
      const ta = ia?.type ?? 0;
      const tb = ib?.type ?? 0;
      if (ta !== tb) return ta - tb;
      return a.itemId - b.itemId;
    });
    const n = this.state.slotCount;
    this.state.slots = [...filled, ...Array(Math.max(0, n - filled.length)).fill(null)];
    this.save();
    return { ok: true, count: filled.length };
  }
}

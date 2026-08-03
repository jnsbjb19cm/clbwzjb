import {
  HAND_SLOT_COUNT,
  JUNGLE_ASSETS,
  usesFoodCost,
} from '../battle/BattleConfig.js';
import {
  formatCraftCardName,
  resolveCraftQuality,
} from '../core/constants.js';
import { audio } from '../core/AudioManager.js';
import { DeckSelectView } from './DeckSelectView.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battleRoomDeckUiV3');
const STORAGE_KEY = 'clbwz_room_decks_v3';
const TABS = ['default', 'team1', 'team2', 'team3'];
const PAGE_SIZE = 30;

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function cloneDeck(value) {
  return Array.isArray(value)
    ? value.map(Number).filter((index) => Number.isInteger(index) && index >= 0).slice(0, HAND_SLOT_COUNT)
    : [];
}

function normalizeName(value) {
  return String(value ?? '').replaceAll('·', '').replaceAll(' ', '').trim().toLocaleLowerCase();
}

function normalizeDeck(view, source = view?._selected) {
  const result = [];
  const bagUsed = new Set();
  const namesUsed = new Set();
  for (const raw of Array.isArray(source) ? source : []) {
    const bagIndex = Number(raw);
    const instance = view?._bagSlots?.[bagIndex];
    const card = instance ? view?._db?.getById(instance.cardId) : null;
    if (!Number.isInteger(bagIndex) || bagIndex < 0 || !instance || !card) continue;
    const name = normalizeName(card.name ?? instance.cardId);
    if (bagUsed.has(bagIndex) || namesUsed.has(name)) continue;
    bagUsed.add(bagIndex);
    namesUsed.add(name);
    result.push(bagIndex);
    if (result.length >= HAND_SLOT_COUNT) break;
  }
  return result;
}

function fingerprint(view, bagIndex) {
  const slot = view?._bagSlots?.[bagIndex];
  if (!slot) return null;
  return {
    index: bagIndex,
    cardId: slot.cardId,
    craftQuality: slot.craftQuality ?? 1,
    strengthLv: slot.strengthLv ?? slot.star ?? 0,
  };
}

function matches(slot, fp) {
  return Boolean(slot && fp)
    && Number(slot.cardId) === Number(fp.cardId)
    && Number(slot.craftQuality ?? 1) === Number(fp.craftQuality ?? 1)
    && Number(slot.strengthLv ?? slot.star ?? 0) === Number(fp.strengthLv ?? 0);
}

function reconcile(view, saved) {
  if (!Array.isArray(saved)) return [];
  const result = [];
  const used = new Set();
  for (const fp of saved) {
    let index = Number(fp?.index);
    if (!Number.isInteger(index) || used.has(index) || !matches(view?._bagSlots?.[index], fp)) {
      index = view?._bagSlots?.findIndex((slot, candidate) => !used.has(candidate) && matches(slot, fp)) ?? -1;
    }
    if (index >= 0) {
      used.add(index);
      result.push(index);
    }
  }
  return normalizeDeck(view, result);
}

function loadStoredState(view) {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const decks = {};
    for (const tab of TABS) decks[tab] = reconcile(view, parsed?.decks?.[tab]);
    return {
      activeTab: TABS.includes(parsed?.activeTab) ? parsed.activeTab : 'default',
      decks,
    };
  } catch {
    return {
      activeTab: 'default',
      decks: Object.fromEntries(TABS.map((tab) => [tab, []])),
    };
  }
}

function saveState(view) {
  try {
    const decks = {};
    for (const tab of TABS) {
      decks[tab] = normalizeDeck(view, view._v3Decks?.[tab])
        .map((index) => fingerprint(view, index))
        .filter(Boolean);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ activeTab: view._deckTab, decks }));
  } catch {}
}

function initializeState(view, incomingDeck) {
  const stored = loadStoredState(view);
  const incoming = normalizeDeck(view, incomingDeck);
  const activeTab = TABS.includes(view._deckTab) ? view._deckTab : stored.activeTab;
  view._deckTab = activeTab;
  view._v3Decks = Object.fromEntries(TABS.map((tab) => [tab, cloneDeck(stored.decks[tab])]));
  if (!view._v3Decks.default.length) view._v3Decks.default = incoming;
  if (!view._v3Decks[activeTab].length && activeTab === 'default') {
    view._v3Decks.default = incoming;
  }
  view._selected = cloneDeck(view._v3Decks[activeTab]);
  view._v3Committed = Object.fromEntries(TABS.map((tab) => [tab, cloneDeck(view._v3Decks[tab])]));
  view._v3Filter ??= 'all';
  view._v3Page ??= 0;
  view._activeSwapSlot = null;
  saveState(view);
}

function syncDraft(view) {
  view._selected = normalizeDeck(view);
  view._v3Decks ??= Object.fromEntries(TABS.map((tab) => [tab, []]));
  view._v3Decks[view._deckTab] = cloneDeck(view._selected);
  saveState(view);
}

function cardMeta(view, bagIndex) {
  const instance = view?._bagSlots?.[bagIndex];
  const card = instance ? view?._db?.getById(instance.cardId) : null;
  if (!instance || !card) return null;
  const quality = resolveCraftQuality(instance.craftQuality ?? card.quality ?? 1);
  const food = usesFoodCost(card);
  const attackStyle = Number(card.atkStyle ?? card.atk_style ?? 0);
  const type = Number(card.type ?? card.card_type ?? 1);
  const moving = Number(card.moveSpeed ?? card.move_speed ?? 0) > 0;
  const range = Number(card.range ?? card.atkRange ?? 0);
  let functionLabel = '攻击';
  let functionIcon = '⚔';
  if (type === 4 || card.isActiveSkill?.()) {
    functionLabel = '主动';
    functionIcon = '✦';
  } else if (type === 3) {
    functionLabel = '陷阱';
    functionIcon = '⌁';
  } else if (attackStyle === 1) {
    functionLabel = '防御';
    functionIcon = '◆';
  } else if (type === 2) {
    functionLabel = '辅助';
    functionIcon = '✚';
  } else if (moving) {
    functionLabel = '突击';
    functionIcon = '➜';
  } else if (range > 1 || [2, 3, 17, 18, 19].includes(attackStyle)) {
    functionLabel = '远程';
    functionIcon = '◎';
  }
  const plant = typeof card.isPlant === 'function' ? card.isPlant() : !food;
  const feature = String(card.desc ?? card.feature ?? card.trait ?? `${functionLabel}类卡牌`).trim();
  return {
    bagIndex,
    instance,
    card,
    quality,
    plant,
    functionLabel,
    functionIcon,
    feature,
    resourceIcon: food ? JUNGLE_ASSETS.resFood : JUNGLE_ASSETS.resSun,
    resourceLabel: food ? '食物' : '阳光',
    cost: Number(card.cost ?? 0),
    stars: Math.max(0, Number(instance.star ?? instance.strengthLv ?? 0) || 0),
  };
}

function selectedNames(view) {
  const map = new Map();
  normalizeDeck(view).forEach((bagIndex, slotIndex) => {
    const meta = cardMeta(view, bagIndex);
    if (meta) map.set(normalizeName(meta.card.name), { bagIndex, slotIndex });
  });
  return map;
}

function cardMarkup(meta, { compact = false, selected = false, duplicate = false } = {}) {
  const stars = meta.stars > 0 ? '★'.repeat(Math.min(6, meta.stars)) : '☆☆☆☆☆☆';
  return `
    <span class="v3-card-quality" aria-hidden="true"></span>
    <span class="v3-card-stars">${stars}</span>
    <img class="v3-card-art" src="/sprites/cards/${meta.card.spriteRes}.png" alt="" draggable="false" />
    ${compact ? '' : `<span class="v3-card-name">${escapeHtml(formatCraftCardName(meta.instance.craftQuality, meta.card.name))}</span>`}
    <span class="v3-card-footer">
      <span class="v3-card-resource"><img src="${meta.resourceIcon}" alt="${meta.resourceLabel}" /></span>
      <b class="v3-card-cost">${meta.cost}</b>
      <span class="v3-card-function" title="${escapeHtml(meta.functionLabel)}"><i>${meta.functionIcon}</i>${compact ? '' : `<em>${meta.functionLabel}</em>`}</span>
    </span>
    ${selected ? '<span class="v3-card-mark selected">已上阵</span>' : ''}
    ${duplicate ? '<span class="v3-card-mark duplicate">同名已上阵</span>' : ''}
  `;
}

function ensureDrawerShell(view, root) {
  const drawer = root.querySelector('#card-drawer');
  if (!drawer) return null;
  if (!drawer.querySelector('.deck-drawer-v3')) {
    drawer.innerHTML = `
      <section class="deck-drawer-v3" aria-label="卡牌仓库">
        <header class="v3-drawer-header">
          <span></span><strong>卡牌仓库</strong><span></span>
          <button type="button" class="v3-drawer-close" aria-label="关闭">×</button>
        </header>
        <p class="v3-drawer-tip">请单击选择您要上场的卡片；双击已携带卡牌可取消。</p>
        <div class="v3-drawer-body">
          <nav class="v3-drawer-filters" aria-label="卡牌分类">
            <button type="button" data-v3-filter="all">全部</button>
            <button type="button" data-v3-filter="plant">植物</button>
            <button type="button" data-v3-filter="monster">怪物</button>
          </nav>
          <div class="drawer-cards v3-drawer-grid" id="drawer-cards"></div>
          <aside class="v3-drawer-pager">
            <button type="button" data-v3-page="prev">上一页</button>
            <span id="v3-page-label">1 / 1</span>
            <button type="button" data-v3-page="next">下一页</button>
          </aside>
        </div>
        <footer class="v3-drawer-actions">
          <button type="button" data-v3-action="reset">重置</button>
          <button type="button" data-v3-action="confirm" class="primary">确定</button>
          <button type="button" data-v3-action="cancel">取消</button>
        </footer>
      </section>`;
  }
  drawer.classList.add('card-drawer-v3-host');
  drawer.querySelectorAll('[data-v3-filter]').forEach((button) => {
    button.classList.toggle('active', button.dataset.v3Filter === view._v3Filter);
  });
  return drawer;
}

function renderDeckSlots(root) {
  const container = root.querySelector('#deck-slots-row');
  if (!container) return;
  this._selected = normalizeDeck(this);
  container.innerHTML = Array.from({ length: HAND_SLOT_COUNT }, (_, slotIndex) => {
    const bagIndex = this._selected[slotIndex];
    const meta = bagIndex != null ? cardMeta(this, bagIndex) : null;
    const active = this._activeSwapSlot === slotIndex;
    if (!meta) {
      return `<button type="button" class="deck-slot-item v3-deck-slot empty${active ? ' swap-source' : ''}" data-slot-idx="${slotIndex}" aria-label="第${slotIndex + 1}卡槽，空位"><span class="v3-empty-number">${slotIndex + 1}</span></button>`;
    }
    return `
      <button type="button" class="deck-slot-item v3-deck-slot filled${active ? ' swap-source' : ''}"
        data-slot-idx="${slotIndex}" data-bag-idx="${bagIndex}"
        style="--quality:${meta.quality.color}"
        title="${escapeHtml(meta.card.name)}｜${meta.resourceLabel}${meta.cost}｜${escapeHtml(meta.functionLabel)}｜${escapeHtml(meta.feature)}">
        ${cardMarkup(meta, { compact: true })}
      </button>`;
  }).join('');
}

function filteredPool(view) {
  const filter = view._v3Filter ?? 'all';
  return (view._pool ?? [])
    .map(({ index }) => cardMeta(view, index))
    .filter(Boolean)
    .filter((meta) => filter === 'all' || (filter === 'plant' ? meta.plant : !meta.plant));
}

function renderDrawer(root) {
  const drawer = ensureDrawerShell(this, root);
  const grid = drawer?.querySelector('#drawer-cards');
  if (!drawer || !grid) return;
  this._selected = normalizeDeck(this);
  const cards = filteredPool(this);
  const pageCount = Math.max(1, Math.ceil(cards.length / PAGE_SIZE));
  this._v3Page = Math.max(0, Math.min(pageCount - 1, Number(this._v3Page) || 0));
  const page = cards.slice(this._v3Page * PAGE_SIZE, (this._v3Page + 1) * PAGE_SIZE);
  const selectedBag = new Set(this._selected);
  const names = selectedNames(this);

  grid.innerHTML = page.length
    ? page.map((meta) => {
        const picked = selectedBag.has(meta.bagIndex);
        const sameName = names.get(normalizeName(meta.card.name));
        const duplicate = Boolean(sameName && !picked && sameName.slotIndex !== this._activeSwapSlot);
        return `
          <button type="button" class="drawer-card v3-drawer-card${picked ? ' selected' : ''}${duplicate ? ' same-name-disabled' : ''}"
            data-idx="${meta.bagIndex}" aria-disabled="${duplicate ? 'true' : 'false'}"
            style="--quality:${meta.quality.color}"
            title="${escapeHtml(meta.card.name)}｜${meta.resourceLabel}${meta.cost}｜${escapeHtml(meta.functionLabel)}｜${escapeHtml(meta.feature)}">
            ${cardMarkup(meta, { selected: picked, duplicate })}
          </button>`;
      }).join('')
    : '<p class="v3-drawer-empty">当前分类没有卡牌</p>';

  const label = drawer.querySelector('#v3-page-label');
  if (label) label.textContent = `${this._v3Page + 1} / ${pageCount}`;
  drawer.querySelectorAll('[data-v3-filter]').forEach((button) => {
    button.classList.toggle('active', button.dataset.v3Filter === this._v3Filter);
  });
  drawer.querySelector('[data-v3-page="prev"]')?.toggleAttribute('disabled', this._v3Page <= 0);
  drawer.querySelector('[data-v3-page="next"]')?.toggleAttribute('disabled', this._v3Page >= pageCount - 1);
}

function refresh(view, root) {
  view._renderDeckSlots(root);
  view._renderDrawer(root);
  root.querySelectorAll('.deck-tab').forEach((button) => {
    button.classList.toggle('active', button.dataset.tab === view._deckTab);
  });
}

function openDrawer(view, root) {
  const drawer = ensureDrawerShell(view, root);
  if (!drawer) return;
  if (!view._drawerOpen) {
    view._v3SessionSnapshots = Object.fromEntries(TABS.map((tab) => [tab, cloneDeck(view._v3Decks?.[tab])]));
  }
  view._drawerOpen = true;
  drawer.classList.add('open');
  root.querySelector('#swap-card-btn')?.classList.add('active');
  refresh(view, root);
}

function closeDrawer(view, root, { cancel = false } = {}) {
  if (cancel && view._v3SessionSnapshots) {
    view._v3Decks = Object.fromEntries(TABS.map((tab) => [tab, cloneDeck(view._v3SessionSnapshots[tab])]));
    view._selected = cloneDeck(view._v3Decks[view._deckTab]);
    saveState(view);
  }
  view._v3SessionSnapshots = null;
  view._drawerOpen = false;
  root.querySelector('#card-drawer')?.classList.remove('open');
  root.querySelector('#swap-card-btn')?.classList.remove('active');
  view._activeSwapSlot = null;
  refresh(view, root);
}

function switchTab(view, root, tab) {
  if (!TABS.includes(tab) || tab === view._deckTab) return;
  syncDraft(view);
  view._deckTab = tab;
  view._selected = cloneDeck(view._v3Decks?.[tab]);
  view._activeSwapSlot = null;
  view._v3Page = 0;
  saveState(view);
  refresh(view, root);
}

function swapSlots(view, first, second) {
  const deck = normalizeDeck(view);
  if (first === second || deck[first] == null) return;
  if (deck[second] == null) {
    const [moving] = deck.splice(first, 1);
    deck.splice(Math.min(second, deck.length), 0, moving);
  } else {
    [deck[first], deck[second]] = [deck[second], deck[first]];
  }
  view._selected = deck;
}

function handleSlotClick(view, root, slotIndex) {
  const active = Number.isInteger(view._activeSwapSlot) ? view._activeSwapSlot : null;
  if (active == null) {
    view._activeSwapSlot = slotIndex;
    openDrawer(view, root);
  } else if (active === slotIndex) {
    view._activeSwapSlot = null;
  } else {
    swapSlots(view, active, slotIndex);
    view._activeSwapSlot = null;
    syncDraft(view);
  }
  refresh(view, root);
}

function handleDrawerCard(view, root, bagIndex) {
  const meta = cardMeta(view, bagIndex);
  if (!meta) return;
  const pickedSlot = view._selected.indexOf(bagIndex);
  const active = Number.isInteger(view._activeSwapSlot) ? view._activeSwapSlot : null;
  const sameName = selectedNames(view).get(normalizeName(meta.card.name));
  if (sameName && pickedSlot < 0 && sameName.slotIndex !== active) {
    view._showToast?.(root, `“${meta.card.name}”已在战团中，同名卡不能重复上阵`);
    return;
  }

  if (active != null) {
    if (pickedSlot >= 0) {
      if (pickedSlot !== active) swapSlots(view, active, pickedSlot);
    } else if (active < view._selected.length) {
      view._selected[active] = bagIndex;
    } else if (view._selected.length < HAND_SLOT_COUNT) {
      view._selected.push(bagIndex);
    }
    view._activeSwapSlot = null;
  } else if (pickedSlot >= 0) {
    view._activeSwapSlot = pickedSlot;
  } else if (view._selected.length < HAND_SLOT_COUNT) {
    view._selected.push(bagIndex);
  } else {
    view._showToast?.(root, `最多携带 ${HAND_SLOT_COUNT} 张卡牌，请先选择要替换的卡槽`);
    return;
  }
  syncDraft(view);
  refresh(view, root);
}

function bindController(view, root) {
  const room = root.querySelector('.game-room');
  if (!room || room.__deckUiV3Bound) return;
  room.__deckUiV3Bound = true;
  room.classList.add('room-deck-ui-v3');
  room.__deckUiV3View = view;

  room.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const ready = target.closest('#room-ready-btn');
    if (ready) {
      syncDraft(view);
      view._v3Committed = Object.fromEntries(TABS.map((tab) => [tab, cloneDeck(view._v3Decks?.[tab])]));
      DeckSelectView.saveDeck(view._selected, view._cardInventory);
      return;
    }

    const tab = target.closest('.deck-tab');
    if (tab) {
      event.preventDefault();
      event.stopImmediatePropagation();
      audio.playSfx('click');
      switchTab(view, root, tab.dataset.tab);
      return;
    }

    if (target.closest('#swap-card-btn')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      audio.playSfx('click');
      if (view._drawerOpen) closeDrawer(view, root, { cancel: false });
      else openDrawer(view, root);
      return;
    }

    const filter = target.closest('[data-v3-filter]');
    if (filter) {
      event.preventDefault();
      event.stopImmediatePropagation();
      view._v3Filter = filter.dataset.v3Filter || 'all';
      view._v3Page = 0;
      view._renderDrawer(root);
      return;
    }

    const pageButton = target.closest('[data-v3-page]');
    if (pageButton) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!pageButton.disabled) view._v3Page += pageButton.dataset.v3Page === 'next' ? 1 : -1;
      view._renderDrawer(root);
      return;
    }

    const action = target.closest('[data-v3-action]')?.dataset.v3Action;
    if (action) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (action === 'reset') {
        view._selected = cloneDeck(view._v3Committed?.[view._deckTab]);
        syncDraft(view);
        refresh(view, root);
      } else if (action === 'confirm') {
        syncDraft(view);
        view._v3Committed = Object.fromEntries(TABS.map((tab) => [tab, cloneDeck(view._v3Decks?.[tab])]));
        DeckSelectView.saveDeck(view._selected, view._cardInventory);
        closeDrawer(view, root);
      } else {
        closeDrawer(view, root, { cancel: true });
      }
      return;
    }

    if (target.closest('.v3-drawer-close')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeDrawer(view, root, { cancel: true });
      return;
    }

    const slot = target.closest('#deck-slots-row .v3-deck-slot');
    if (slot) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.detail > 1) return;
      audio.playSfx('click');
      handleSlotClick(view, root, Number(slot.dataset.slotIdx));
      return;
    }

    const card = target.closest('#drawer-cards .v3-drawer-card');
    if (card) {
      event.preventDefault();
      event.stopImmediatePropagation();
      audio.playClickCard();
      handleDrawerCard(view, root, Number(card.dataset.idx));
    }
  }, true);

  room.addEventListener('dblclick', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const slot = target?.closest('#deck-slots-row .v3-deck-slot.filled');
    if (!slot) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const slotIndex = Number(slot.dataset.slotIdx);
    if (view._selected?.[slotIndex] == null) return;
    view._selected.splice(slotIndex, 1);
    view._activeSwapSlot = null;
    syncDraft(view);
    refresh(view, root);
  }, true);
}

export function installBattleRoomDeckUiV3() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  DeckSelectView.prototype._renderDeckSlots = renderDeckSlots;
  DeckSelectView.prototype._renderDrawer = renderDrawer;

  const previousRender = DeckSelectView.prototype.render;
  DeckSelectView.prototype.render = function renderWithDeckUiV3(root, options = {}) {
    const priorTab = TABS.includes(this._deckTab) ? this._deckTab : null;
    const priorDecks = this._v3Decks
      ? Object.fromEntries(TABS.map((tab) => [tab, cloneDeck(this._v3Decks[tab])]))
      : null;
    const result = previousRender.call(this, root, options);
    if (priorDecks) {
      this._v3Decks = priorDecks;
      this._deckTab = priorTab ?? 'default';
      this._selected = cloneDeck(this._v3Decks[this._deckTab]);
      this._v3Committed ??= Object.fromEntries(TABS.map((tab) => [tab, cloneDeck(priorDecks[tab])]));
    } else {
      initializeState(this, this._selected);
    }
    bindController(this, root);
    refresh(this, root);
    return result;
  };

  window.__verifyBattleRoomDeckUiV3 = () => {
    const room = document.querySelector('.game-room.room-deck-ui-v3');
    const view = room?.__deckUiV3View;
    return {
      enabled: Boolean(room && view),
      activeTab: view?._deckTab ?? null,
      selected: cloneDeck(view?._selected),
      filter: view?._v3Filter ?? null,
      page: view?._v3Page ?? null,
      visibleCards: room?.querySelectorAll('.v3-drawer-card').length ?? 0,
      drawerOpen: Boolean(room?.querySelector('#card-drawer.open')),
    };
  };
}

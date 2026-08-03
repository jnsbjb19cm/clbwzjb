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

const PATCH_FLAG = Symbol.for('clbwzzz.battleRoomDeckRulesFinal');
const ATLAS_URL = '/resources/img/cardParts.png';
const ATLAS_SIZE = 1024;

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getFrame(view, name) {
  return view?._db?.atlases?.cardParts?.sprites?.find((frame) => frame.name === name) ?? null;
}

function atlasStyle(view, name) {
  const frame = getFrame(view, name);
  if (!frame) return '';
  const xRange = Math.max(1, ATLAS_SIZE - frame.width);
  const yRange = Math.max(1, ATLAS_SIZE - frame.height);
  const sizeX = (ATLAS_SIZE / frame.width) * 100;
  const sizeY = (ATLAS_SIZE / frame.height) * 100;
  const posX = (frame.x / xRange) * 100;
  const posY = (frame.y / yRange) * 100;
  return [
    `--atlas-url:url('${ATLAS_URL}')`,
    `--atlas-size-x:${sizeX.toFixed(5)}%`,
    `--atlas-size-y:${sizeY.toFixed(5)}%`,
    `--atlas-pos-x:${posX.toFixed(5)}%`,
    `--atlas-pos-y:${posY.toFixed(5)}%`,
  ].join(';');
}

function functionMeta(card) {
  const attackStyle = Number(card?.atkStyle ?? card?.atk_style ?? 0);
  const type = Number(card?.type ?? card?.card_type ?? 1);
  const moving = Number(card?.moveSpeed ?? card?.move_speed ?? 0) > 0;
  const range = Number(card?.range ?? card?.atkRange ?? 0);

  if (type === 4 || card?.isActiveSkill?.()) return { frame: 'cardType_7', label: '主动技能' };
  if (type === 3) return { frame: 'cardType_4', label: '陷阱' };
  if (attackStyle === 1) return { frame: 'cardType_2', label: '防御' };
  if (type === 2) return { frame: 'cardType_3', label: '辅助' };
  if (moving) return { frame: 'cardType_5', label: '突击' };
  if (range > 1 || attackStyle === 2) return { frame: 'cardType_1', label: '远程' };
  return { frame: 'cardType_1', label: '攻击' };
}

function featureText(card) {
  const raw = String(card?.desc ?? card?.feature ?? card?.trait ?? '').trim();
  if (raw) return raw;
  const meta = functionMeta(card);
  if (meta.label === '防御') return '固定在格子内阻挡并承受伤害。';
  if (meta.label === '突击') return '部署后沿本行向敌方推进。';
  if (meta.label === '远程') return '在本行远程攻击目标。';
  return `${meta.label}类卡牌。`;
}

function cardLevel(card, instance) {
  return Math.max(1, Math.min(6, Number(card?.quality ?? instance?.craftQuality ?? 1) || 1));
}

function cardMeta(view, bagIndex) {
  const instance = view?._bagSlots?.[bagIndex];
  const card = instance ? view?._db?.getById(instance.cardId) : null;
  if (!instance || !card) return null;
  const level = cardLevel(card, instance);
  const quality = resolveCraftQuality(instance.craftQuality ?? level);
  const resourceIsFood = usesFoodCost(card);
  const fn = functionMeta(card);
  return {
    card,
    instance,
    bagIndex,
    level,
    quality,
    function: fn,
    feature: featureText(card),
    cost: Number(card.cost ?? 0),
    resourceLabel: resourceIsFood ? '食物' : '阳光',
    resourceIcon: resourceIsFood ? JUNGLE_ASSETS.resFood : JUNGLE_ASSETS.resSun,
    stars: Math.max(0, Number(instance.star ?? instance.strengthLv ?? 0) || 0),
  };
}

function normalizeDeck(view) {
  const result = [];
  const usedBag = new Set();
  const usedNames = new Set();
  for (const raw of Array.isArray(view?._selected) ? view._selected : []) {
    const bagIndex = Number(raw);
    const instance = view?._bagSlots?.[bagIndex];
    const card = instance ? view?._db?.getById(instance.cardId) : null;
    if (!Number.isInteger(bagIndex) || bagIndex < 0 || !instance || !card) continue;
    const nameKey = String(card.name ?? instance.cardId).trim().toLocaleLowerCase();
    if (usedBag.has(bagIndex) || usedNames.has(nameKey)) continue;
    usedBag.add(bagIndex);
    usedNames.add(nameKey);
    result.push(bagIndex);
    if (result.length >= HAND_SLOT_COUNT) break;
  }
  view._selected = result;
  return result;
}

function cardNameKey(view, bagIndex) {
  const meta = cardMeta(view, bagIndex);
  return meta ? String(meta.card.name ?? meta.instance.cardId).trim().toLocaleLowerCase() : '';
}

function selectedNameMap(view) {
  const map = new Map();
  normalizeDeck(view).forEach((bagIndex, slotIndex) => {
    const key = cardNameKey(view, bagIndex);
    if (key) map.set(key, { bagIndex, slotIndex });
  });
  return map;
}

function starsMarkup(stars) {
  const count = Math.min(6, Math.max(0, stars));
  return count
    ? `<span class="room-card-stars" aria-label="${stars}星">${'★'.repeat(count)}${stars > 6 ? `<b>+${stars - 6}</b>` : ''}</span>`
    : '<span class="room-card-stars room-card-stars--empty">☆☆☆☆☆☆</span>';
}

function cardMarkup(view, meta, { selected = false, duplicate = false, compact = false } = {}) {
  const bgStyle = atlasStyle(view, `card_bg_${meta.level}`);
  const typeStyle = atlasStyle(view, meta.function.frame);
  const shortFeature = meta.feature.length > 13 ? `${meta.feature.slice(0, 13)}…` : meta.feature;
  const stateLabel = selected ? '<span class="room-card-selected-mark">已上阵</span>' : '';
  const duplicateLabel = duplicate ? '<span class="room-card-duplicate-mark">同名已上阵</span>' : '';
  return `
    <span class="room-card-quality-bg room-atlas-sprite" style="${bgStyle};--quality-color:${meta.quality.color}" aria-hidden="true"></span>
    <span class="room-card-stars-wrap">${starsMarkup(meta.stars)}</span>
    <img class="room-card-art" src="/sprites/cards/${meta.card.spriteRes}.png" alt="" draggable="false" />
    <span class="room-card-trait" title="${escapeHtml(meta.feature)}">${escapeHtml(shortFeature)}</span>
    <span class="room-card-footer" aria-label="${meta.resourceLabel}${meta.cost}，${meta.function.label}">
      <span class="room-card-resource-kind" title="${meta.resourceLabel}"><img src="${meta.resourceIcon}" alt="${meta.resourceLabel}" draggable="false" /></span>
      <b class="room-card-resource-value">${meta.cost}</b>
      <span class="room-card-function" title="${meta.function.label}">
        <i class="room-card-function-icon room-atlas-sprite" style="${typeStyle}" aria-hidden="true"></i>
        ${compact ? '' : `<em>${meta.function.label}</em>`}
      </span>
    </span>
    ${stateLabel}${duplicateLabel}
  `;
}

function openDrawer(view, root) {
  const drawer = root.querySelector('#card-drawer');
  const swapButton = root.querySelector('#swap-card-btn');
  view._drawerOpen = true;
  drawer?.classList.add('open');
  swapButton?.classList.add('active');
}

function refreshDeck(view, root) {
  normalizeDeck(view);
  view._renderDeckSlots(root);
  view._renderDrawer(root);
}

function showToast(view, root, message) {
  if (typeof view._showToast === 'function') view._showToast(root, message);
}

function swapSlots(view, first, second) {
  const selected = normalizeDeck(view);
  if (first === second) return false;
  const firstValue = selected[first];
  const secondValue = selected[second];
  if (firstValue == null) return false;

  if (secondValue == null) {
    selected.splice(first, 1);
    selected.splice(Math.min(second, selected.length), 0, firstValue);
  } else {
    selected[first] = secondValue;
    selected[second] = firstValue;
  }
  view._selected = selected;
  return true;
}

function renderDeckSlots(root) {
  const container = root.querySelector('#deck-slots-row');
  if (!container) return;
  const selected = normalizeDeck(this);
  const unlocked = Math.max(4, Math.min(HAND_SLOT_COUNT, selected.length + 1));

  container.innerHTML = Array.from({ length: HAND_SLOT_COUNT }, (_, slotIndex) => {
    const bagIndex = selected[slotIndex];
    const meta = bagIndex != null ? cardMeta(this, bagIndex) : null;
    const active = this._activeSwapSlot === slotIndex;
    if (!meta) {
      const locked = slotIndex >= unlocked;
      return `
        <button type="button" class="deck-slot-item empty${locked ? ' locked' : ''}${active ? ' swap-source' : ''}"
          data-slot-idx="${slotIndex}" ${locked ? 'disabled' : ''}
          aria-label="第${slotIndex + 1}卡槽，${locked ? '未解锁' : '空位'}">
          ${locked
            ? `<span class="room-card-lock room-atlas-sprite" style="${atlasStyle(this, 'lock')}" aria-hidden="true"></span>`
            : `<span class="slot-empty-num">${slotIndex + 1}</span><span class="slot-empty-label">选择卡牌</span>`}
        </button>`;
    }
    return `
      <button type="button" class="deck-slot-item filled card-level-${meta.level}${active ? ' swap-source' : ''}"
        data-slot-idx="${slotIndex}" data-bag-idx="${bagIndex}"
        style="--quality-color:${meta.quality.color}"
        aria-label="${escapeHtml(meta.card.name)}，消耗${meta.cost}${meta.resourceLabel}，${meta.function.label}">
        ${cardMarkup(this, meta, { compact: true })}
      </button>`;
  }).join('');

  container.querySelectorAll('.deck-slot-item:not(.locked)').forEach((slot) => {
    slot.addEventListener('click', (event) => {
      if (event.detail > 1) return;
      audio.playSfx('click');
      const slotIndex = Number(slot.dataset.slotIdx);
      const active = Number.isInteger(this._activeSwapSlot) ? this._activeSwapSlot : null;

      if (active == null || active === slotIndex) {
        this._activeSwapSlot = slotIndex;
        openDrawer(this, root);
        refreshDeck(this, root);
        return;
      }

      const activeHasCard = this._selected?.[active] != null;
      const targetHasCard = this._selected?.[slotIndex] != null;
      if (activeHasCard && (targetHasCard || slotIndex <= this._selected.length)) {
        swapSlots(this, active, slotIndex);
        this._activeSwapSlot = null;
        refreshDeck(this, root);
        return;
      }

      this._activeSwapSlot = slotIndex;
      openDrawer(this, root);
      refreshDeck(this, root);
    });

    slot.addEventListener('dblclick', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const slotIndex = Number(slot.dataset.slotIdx);
      if (this._selected?.[slotIndex] == null) return;
      audio.playSfx('click');
      this._selected.splice(slotIndex, 1);
      this._activeSwapSlot = null;
      refreshDeck(this, root);
    });
  });
}

function renderDrawer(root) {
  const drawerCards = root.querySelector('#drawer-cards');
  if (!drawerCards) return;
  const selected = normalizeDeck(this);
  const selectedBag = new Set(selected);
  const names = selectedNameMap(this);

  drawerCards.innerHTML = this._pool?.length
    ? this._pool.map(({ index }) => {
        const meta = cardMeta(this, index);
        if (!meta) return '';
        const nameKey = cardNameKey(this, index);
        const picked = selectedBag.has(index);
        const duplicate = names.has(nameKey) && !picked;
        const activeTarget = Number.isInteger(this._activeSwapSlot);
        return `
          <button type="button"
            class="drawer-card card-level-${meta.level}${picked ? ' selected' : ''}${duplicate ? ' same-name-disabled' : ''}${activeTarget ? ' replacement-mode' : ''}"
            data-idx="${index}" data-card-name-key="${escapeHtml(nameKey)}"
            style="--quality-color:${meta.quality.color}"
            aria-disabled="${duplicate ? 'true' : 'false'}"
            aria-label="${escapeHtml(meta.card.name)}，${meta.stars}星，消耗${meta.cost}${meta.resourceLabel}，${meta.function.label}">
            ${cardMarkup(this, meta, { selected: picked, duplicate, compact: false })}
          </button>`;
      }).join('')
    : '<p class="drawer-empty">卡牌背包为空，请先到背包领取或制作卡牌</p>';

  root.querySelector('#card-drawer')?.__exactRefresh?.();

  root.querySelectorAll('#drawer-cards .drawer-card').forEach((button) => {
    button.addEventListener('click', () => {
      audio.playClickCard();
      const bagIndex = Number(button.dataset.idx);
      const meta = cardMeta(this, bagIndex);
      if (!meta) return;
      const nameKey = cardNameKey(this, bagIndex);
      const duplicateEntry = selectedNameMap(this).get(nameKey);
      const pickedSlot = this._selected.indexOf(bagIndex);
      const active = Number.isInteger(this._activeSwapSlot) ? this._activeSwapSlot : null;

      if (duplicateEntry && pickedSlot < 0) {
        showToast(this, root, `“${meta.card.name}”已在战团中，同名卡不能重复上阵`);
        return;
      }

      if (active != null) {
        if (pickedSlot >= 0) {
          if (pickedSlot !== active) swapSlots(this, active, pickedSlot);
        } else if (active < this._selected.length) {
          this._selected[active] = bagIndex;
        } else if (this._selected.length < HAND_SLOT_COUNT) {
          this._selected.push(bagIndex);
        }
        this._activeSwapSlot = null;
        refreshDeck(this, root);
        return;
      }

      if (pickedSlot >= 0) {
        this._activeSwapSlot = pickedSlot;
        openDrawer(this, root);
        refreshDeck(this, root);
        return;
      }

      if (this._selected.length >= HAND_SLOT_COUNT) {
        showToast(this, root, `最多携带 ${HAND_SLOT_COUNT} 张卡牌，请先选择要替换的卡槽`);
        return;
      }

      this._selected.push(bagIndex);
      refreshDeck(this, root);
    });
  });
}

export function installBattleRoomDeckRulesFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  DeckSelectView.prototype._renderDeckSlots = renderDeckSlots;
  DeckSelectView.prototype._renderDrawer = renderDrawer;

  const originalRender = DeckSelectView.prototype.render;
  DeckSelectView.prototype.render = function renderWithFinalDeckRules(root, options = {}) {
    const result = originalRender.call(this, root, options);
    normalizeDeck(this);
    const room = root.querySelector('.game-room');
    if (room) {
      room.__deckSelectView = this;
      room.classList.add('room-deck-rules-final');
    }
    this._renderDeckSlots(root);
    this._renderDrawer(root);
    return result;
  };

  window.__verifyBattleRoomDeckRulesFinal = () => {
    const room = document.querySelector('.game-room.room-deck-rules-final');
    const view = room?.__deckSelectView;
    const selected = view ? normalizeDeck(view) : [];
    return {
      enabled: Boolean(room),
      selected,
      selectedNames: selected.map((index) => cardMeta(view, index)?.card?.name ?? null),
      activeSwapSlot: view?._activeSwapSlot ?? null,
      duplicateDisabled: room?.querySelectorAll('.drawer-card.same-name-disabled').length ?? 0,
    };
  };
}

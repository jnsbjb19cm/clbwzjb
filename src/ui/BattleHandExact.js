import { BattleView } from './BattleView.js';
import {
  HAND_SLOT_COUNT,
  JUNGLE_ASSETS,
  usesFoodCost,
} from '../battle/BattleConfig.js';
import { calculateCardStats } from '../battle/CardStatFormula.js';
import {
  formatCraftCardName,
  getCardQualityBgPart,
  getStrengthStarPart,
  resolveCraftQuality,
} from '../core/constants.js';

const PATCH_FLAG = Symbol.for('clbwzzz.exactBattleHandInstalled');

function escapeAttr(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function resolveFunctionPart(card) {
  const attackStyle = Number(card?.atkStyle ?? card?.atk_style ?? 0);
  const type = Number(card?.type ?? card?.card_type ?? 1);
  if (attackStyle === 1) return { part: 'cardType_2', label: '防御' };
  if (type === 2) return { part: 'cardType_3', label: '辅助' };
  if (type === 3) return { part: 'cardType_4', label: '陷阱' };
  if (type === 4) return { part: 'cardType_7', label: '主动技能' };
  return { part: 'cardType_1', label: '攻击' };
}

function renderLockedSlot(index) {
  return `
    <button type="button"
      class="deck-slot battle-hand-card locked"
      data-hand-idx="${index}"
      aria-label="未解锁卡槽"
      title="未解锁卡槽"
      disabled>
      <span class="battle-slot-lock" aria-hidden="true"></span>
    </button>
  `;
}

function renderCardSlot(view, entry, handIndex) {
  const { card, instance } = entry;
  const cd = view.engine.cooldowns[handIndex] ?? 0;
  const canDrag = view.canDragCard(handIndex);
  const selected = view.engine.placingActive && handIndex === view.engine.selectedHandIndex;
  const craftQualityId = Number(instance?.craftQuality ?? 2);
  const stars = Number(instance?.star ?? instance?.strengthLv ?? 0);
  const craftQuality = resolveCraftQuality(craftQualityId);
  const label = formatCraftCardName(craftQualityId, card.name);
  const qualityBg = getCardQualityBgPart(card.quality);
  const starPart = getStrengthStarPart(stars);
  const costIcon = usesFoodCost(card) ? JUNGLE_ASSETS.resFood : JUNGLE_ASSETS.resSun;
  const functionMeta = resolveFunctionPart(card);
  const stats = calculateCardStats(card, craftQualityId, stars);
  const cdRatio = Math.max(0, Math.min(1, stats.cd > 0 ? cd / stats.cd : 0));

  return `
    <button type="button"
      class="deck-slot battle-hand-card filled${selected ? ' selected' : ''}${canDrag ? '' : ' unavailable'}"
      data-hand-idx="${handIndex}"
      draggable="${canDrag}"
      style="--quality:${craftQuality.color}"
      title="${escapeAttr(label)}（拖拽到战场放置）">
      <span class="slot-face">
        <img class="slot-bg" src="/sprites/parts/${qualityBg}.png" alt="" draggable="false" />
        <img class="slot-portrait" src="/sprites/cards/${card.spriteRes}.png" alt="${escapeAttr(label)}" draggable="false" />
        <img class="slot-stars" src="/sprites/parts/${starPart}.png" alt="" draggable="false" />
      </span>
      <span class="slot-meta">
        <span class="slot-cost" aria-label="消耗${Number(card.cost) || 0}">
          <img src="${costIcon}" alt="" draggable="false" />
          <b>${Number(card.cost) || 0}</b>
        </span>
        <span class="slot-function" title="${functionMeta.label}" aria-label="${functionMeta.label}">
          <img src="/sprites/parts/${functionMeta.part}.png" alt="" draggable="false" />
        </span>
      </span>
      ${cd > 0 ? `<span class="slot-cd-mask" style="height:${(cdRatio * 100).toFixed(2)}%"></span><span class="slot-cd">${Math.ceil(cd)}</span>` : ''}
    </button>
  `;
}

export function installExactBattleHand() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  BattleView.prototype.renderHand = function renderExactVideoHand(root) {
    const key = this.getHandKey();
    if (key === this.lastHandKey) return;
    this.lastHandKey = key;

    const hand = root?.querySelector?.('#hand');
    if (!hand || !this.engine) return;

    hand.classList.add('card-slots', 'video-battle-hand', 'transparent-battle-hand');
    hand.innerHTML = Array.from({ length: HAND_SLOT_COUNT }, (_, handIndex) => {
      const entry = this.engine.deck[handIndex];
      return entry ? renderCardSlot(this, entry, handIndex) : renderLockedSlot(handIndex);
    }).join('');
  };
}

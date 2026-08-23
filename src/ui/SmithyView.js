import {
  formatCraftCardName,
  getInstanceStatMultiplier,
  resolveCraftQuality,
} from '../core/constants.js';
import { CraftStateStore } from '../core/CraftStateStore.js';
import { CardCraftSystem } from '../systems/CardCraftSystem.js';
import { CardStrengthenSystem } from '../systems/CardStrengthenSystem.js';
import { REVERSE_CARD_ID, StarUpgradeSystem } from '../systems/StarUpgradeSystem.js';
import { CardDecomposeSystem } from '../systems/CardDecomposeSystem.js';
import { MaterialCombineSystem } from '../systems/MaterialCombineSystem.js';
import { audio } from '../core/AudioManager.js';

const TABS = [
  { id: 'craft', label: '造卡' },
  { id: 'strengthen', label: '强化' },
  { id: 'starup', label: '加工' },
  { id: 'decompose', label: '拆解' },
  { id: 'material', label: '材料' },
];

const MAT_TYPES = [
  { id: 'parchment', label: '羊皮纸' },
  { id: 'gem', label: '宝石' },
  { id: 'charm', label: '保护符' },
];

export class SmithyView {
  constructor(db, itemDb, inventory, cardInventory, player, { onPlayerUpdate, onQuestEvent, initialTab, initialCardIndex } = {}) {
    this.db = db;
    this.itemDb = itemDb;
    this.inventory = inventory;
    this.cardInventory = cardInventory;
    this.player = player;
    this.onPlayerUpdate = onPlayerUpdate;
    this.onQuestEvent = onQuestEvent;
    this.tab = initialTab ?? 'craft';
    this.craftState = new CraftStateStore();
    this.craftSys = new CardCraftSystem(db, itemDb.craftRegistry);
    this.strengthenSys = new CardStrengthenSystem(db);
    this.starUpgradeSys = new StarUpgradeSystem(db, inventory, cardInventory);
    this.decomposeSys = new CardDecomposeSystem(db, itemDb.craftRegistry);
    this.materialSys = new MaterialCombineSystem(itemDb.craftRegistry);
    this.targetCardId = this.craftSys.getCraftableCards()[0]?.id ?? null;
    this.cardIndex = initialCardIndex ?? -1;
    this._starMainIdx = -1;
    this._starSubIdxs = [];
    this._starConsecFails = 0;
    this._starCharmId = null;
    this.useCharm = false;
    this.useDna = false;
    this.highTier = false;
    this.matType = 'gem';
    this.matFromLevel = 1;
  }

  render(root) {
    root.innerHTML = `
      <div class="page smithy-page jungle-smithy-forge">
        <header class="smithy-header">
          <div><h1>系统炼造</h1><p class="smithy-hint">造卡 · 强化 · 加工 · 拆解</p></div>
          <div class="smithy-wallet" aria-label="炼造资源"><span>金币 <b id="smithy-gold"></b></span><span>红钻 <b id="smithy-gem"></b></span></div>
        </header>
        <div class="smithy-tabs">
          ${TABS.map((t) => `<button type="button" class="smithy-tab" data-tab="${t.id}">${t.label}</button>`).join('')}
        </div>
        <div id="smithy-body" class="smithy-body"></div>
        <p id="smithy-toast" class="bag-toast hidden"></p>
      </div>
    `;
    root.querySelectorAll('.smithy-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.playSfx('click');
        this.tab = btn.dataset.tab;
        this.renderBody(root);
      });
    });
    this.renderBody(root);
  }

  renderBody(root) {
    const gold = root.querySelector('#smithy-gold');
    const gem = root.querySelector('#smithy-gem');
    if (gold) gold.textContent = Math.max(0, Number(this.player?.gold) || 0);
    if (gem) gem.textContent = Math.max(0, Number(this.player?.gem) || 0);
    root.querySelectorAll('.smithy-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === this.tab);
    });
    const body = root.querySelector('#smithy-body');
    if (this.tab === 'craft') this.renderCraft(root, body);
    else if (this.tab === 'strengthen') this.renderStrengthen(root, body);
    else if (this.tab === 'starup') this.renderStarUp(root, body);
    else if (this.tab === 'decompose') this.renderDecompose(root, body);
    else this.renderMaterial(root, body);
  }

  /** 升星系统 - 主卡(右) + 副卡(中) + 保护符选择 */
  renderStarUp(root, body) {
    this.renderUpgradeRoute(root, body, 'duplicate');
  }

  renderUpgradeRoute(root, body, route) {
    const slots = this.cardInventory.getSlots();
    const entries = slots.map((slot, index) => ({ slot, index })).filter(({ slot }) => slot);
    const main = this._starMainIdx >= 0 ? slots[this._starMainIdx] : null;
    const mainCard = main ? this.db.getById(main.cardId) : null;
    const star = Math.max(0, Number(main?.star ?? main?.strengthLv) || 0);
    this._starSubIdxs = (this._starSubIdxs || []).filter((index) => slots[index]);
    const selectedSubs = this._starSubIdxs;
    const selectedForRoute = route === 'powder' ? [] : selectedSubs;
    const preview = main ? this.starUpgradeSys.preview(this._starMainIdx, selectedForRoute, { charmId: this._starCharmId, route }) : null;
    const powderCheck = main && mainCard ? this.strengthenSys.canStrengthen(main, mainCard) : null;
    const powderNeed = route === 'powder' && powderCheck?.ok ? powderCheck.need : null;
    const routeTitle = route === 'powder' ? '强化粉升星' : '副卡升星';
    const validSub = (slot, index) => main && index !== this._starMainIdx
      && slot.cardId === main.cardId
      && Math.max(0, Number(slot.star ?? slot.strengthLv) || 0) === star;
    const charmIds = [50021, 50022, 50023, 50024];
    const escrow = this.starUpgradeSys.getEscrow();

    const cardButton = ({ slot, index }, mode) => {
      const card = this.db.getById(slot.cardId);
      const quality = resolveCraftQuality(slot.craftQuality);
      const selected = mode === 'main'
        ? index === this._starMainIdx
        : selectedSubs.includes(index);
      const disabled = mode === 'sub' && !validSub(slot, index);
      return `<button type="button" class="smithy-pick-card${selected ? ' selected' : ''}${disabled ? ' disabled' : ''}" data-${mode}-idx="${index}" ${disabled ? 'disabled' : ''} style="--quality:${quality.color}" title="${formatCraftCardName(slot.craftQuality, card.name)}">
        <img src="/sprites/cards/${card.spriteRes}.png" alt="" />
        <span class="smithy-card-label">${formatCraftCardName(slot.craftQuality, card.name)}</span>
        <em>${star === Math.max(0, Number(slot.star ?? slot.strengthLv) || 0) ? Math.max(0, Number(slot.star ?? slot.strengthLv) || 0) : Math.max(0, Number(slot.star ?? slot.strengthLv) || 0)}星</em>
      </button>`;
    };

    body.innerHTML = `
      <div class="starup-page">
        <div class="starup-head"><div><h2>${routeTitle}</h2><p>主卡与副卡必须是同一卡牌且星级一致；两条路线提升同一个星级。</p></div><button type="button" id="star-grant-test" class="bag-deck-btn">补发测试道具</button></div>
        <div class="starup-layout">
          <aside class="smithy-panel starup-info">
            <h3>成功概率</h3>
            ${main ? `<p class="starup-rate"><b>${preview?.successRate?.toFixed(1) ?? '--'}%</b><span>成功</span></p>
              <p>升两星：<strong>${preview?.doubleRate?.toFixed(1) ?? '0.0'}%</strong></p>
              <p>失败：<strong>${preview?.failureRate?.toFixed(1) ?? '--'}%</strong></p>
              <p class="smithy-meta">基础${preview?.baseRate ?? '--'}% + 同卡${preview ? preview.sameCardBonus * preview.count : 0}% + 星数判定${preview?.formulaBonus ?? 0}%</p>
              <p class="smithy-meta">连续失败：${preview?.failures ?? 0}次${preview?.pityActive ? ' · 九败概率翻倍且不掉星' : ''}</p>` : '<p class="smithy-meta">先从右侧选择主卡。</p>'}
            ${route === 'powder' ? `<h3>强化粉</h3>${powderNeed ? `<p>${CardStrengthenSystem.powderName(powderNeed.itemId)} ×${powderNeed.count}</p><p class="smithy-meta">背包：${this.inventory.countItem(powderNeed.itemId)}</p>` : '<p class="smithy-warn">当前星级无强化粉配置。</p>'}` : ''}
            <h3>保护符(只能选一个)</h3>
            <div class="star-charm-list">${charmIds.map((id) => {
              const item = this.itemDb.getById(id);
              return `<button type="button" class="star-charm${this._starCharmId === id ? ' selected' : ''}" data-charm-id="${id}"><span>${item?.name ?? `${id}`}</span><b>×${this.inventory.countItem(id)}</b></button>`;
            }).join('')}</div>
          </aside>

          <main class="smithy-panel starup-center">
            <h3>放入卡牌</h3>
            <div class="star-main-drop">${mainCard ? `<img src="/sprites/cards/${mainCard.spriteRes}.png" alt=""/><strong>${formatCraftCardName(main.craftQuality, mainCard.name)}</strong><span>${star}星 → ${Math.min(15, star + 1)}星</span>` : '<span>主卡槽</span>'}</div>
            <div class="star-sub-drops">${Array.from({ length: 5 }, (_, index) => {
              const subIndex = selectedSubs[index];
              const sub = subIndex != null ? slots[subIndex] : null;
              const card = sub ? this.db.getById(sub.cardId) : null;
              return card ? `<button type="button" data-remove-sub="${subIndex}"><img src="/sprites/cards/${card.spriteRes}.png" alt=""/><small>副卡</small></button>` : '<i>副卡</i>';
            }).join('')}</div>
            <button type="button" id="do-star-upgrade" class="bag-action primary" ${!preview?.ok || (route === 'powder' && !powderNeed) ? 'disabled' : ''}>开始升星</button>
            <p class="smithy-meta">失败后副卡暂存3天；高品质副卡暂存5天，可使用逆转卡还原。</p>
          </main>

          <aside class="smithy-panel starup-card-list">
            <h3>主卡列表</h3><div class="smithy-card-pick-grid starup-scroll">${entries.map((entry) => cardButton(entry, 'main')).join('')}</div>
            <h3>可用副卡</h3><div class="smithy-card-pick-grid starup-scroll">${entries.map((entry) => cardButton(entry, 'sub')).join('')}</div>
          </aside>
        </div>

        <section class="smithy-panel starup-escrow"><h3>销毁层(右键卡牌还原)</h3><div class="starup-escrow-grid">${escrow.length ? escrow.map((entry) => {
          const card = this.db.getById(entry.slot.cardId);
          const leftHours = Math.max(0, Math.ceil((entry.expiresAt - Date.now()) / 3600000));
          return `<button type="button" class="escrow-card" data-escrow-id="${entry.id}"><img src="/sprites/cards/${card.spriteRes}.png" alt=""/><strong>${card.name}</strong><span>${entry.slot.star ?? 0}星 · ${leftHours}小时</span></button>`;
        }).join('') : '<p class="smithy-meta">这里空空如也</p>'}</div></section>
        <div class="star-restore-modal hidden" id="star-restore-modal"><div><h3>确认还原吗？</h3><p id="star-restore-text"></p><div><button type="button" id="star-restore-cancel">取消</button><button type="button" id="star-restore-confirm" class="bag-action primary">确认还原</button></div></div></div>
      </div>`;

    body.querySelectorAll('[data-main-idx]').forEach((button) => button.addEventListener('click', () => {
      this._starMainIdx = Number(button.dataset.mainIdx);
      this._starSubIdxs = [];
      audio.playClickCard();
      this.renderBody(root);
    }));
    body.querySelectorAll('[data-sub-idx]').forEach((button) => button.addEventListener('click', () => {
      const index = Number(button.dataset.subIdx);
      if (selectedSubs.includes(index)) this._starSubIdxs = selectedSubs.filter((value) => value !== index);
      else if (selectedSubs.length < 5) this._starSubIdxs = [...selectedSubs, index];
      audio.playClickCard();
      this.renderBody(root);
    }));
    body.querySelectorAll('[data-remove-sub]').forEach((button) => button.addEventListener('click', () => {
      const index = Number(button.dataset.removeSub);
      this._starSubIdxs = selectedSubs.filter((value) => value !== index);
      this.renderBody(root);
    }));
    body.querySelectorAll('[data-charm-id]').forEach((button) => button.addEventListener('click', () => {
      const id = Number(button.dataset.charmId);
      this._starCharmId = this._starCharmId === id ? null : id;
      this.renderBody(root);
    }));
    body.querySelector('#star-grant-test')?.addEventListener('click', () => {
      this.inventory.grantStrengthenPowders();
      this.inventory.grantStarterMaterials();
      this.inventory.addItem?.(REVERSE_CARD_ID, 20);
      this.toast(root, '已补发强化粉、保护符和逆转卡。');
      this.renderBody(root);
    });
    body.querySelector('#do-star-upgrade')?.addEventListener('click', () => {
      const result = this.starUpgradeSys.upgrade(this._starMainIdx, selectedForRoute, {
        route,
        charmId: this._starCharmId,
        powderNeed,
      });
      audio.playSmithResult(Boolean(result.success));
      if (result.success) this.onQuestEvent?.('card_strengthen', { count: 1 });
      this._starSubIdxs = [];
      this.toast(root, result.message ?? result.error ?? '升星完成');
      this.renderBody(root);
    });

    let restoreId = null;
    const modal = body.querySelector('#star-restore-modal');
    body.querySelectorAll('[data-escrow-id]').forEach((button) => button.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      restoreId = button.dataset.escrowId;
      const entry = escrow.find((item) => item.id === restoreId);
      const need = Number(entry?.slot?.craftQuality || 1) > 4 ? 2 : 1;
      body.querySelector('#star-restore-text').textContent = `将消耗逆转卡×${need}，当前拥有${this.inventory.countItem(REVERSE_CARD_ID)}张。`;
      modal.classList.remove('hidden');
    }));
    body.querySelector('#star-restore-cancel')?.addEventListener('click', () => modal.classList.add('hidden'));
    body.querySelector('#star-restore-confirm')?.addEventListener('click', () => {
      const result = this.starUpgradeSys.restoreEscrow(restoreId);
      this.toast(root, result.message ?? result.error ?? '还原完成');
      this.renderBody(root);
    });
  }
  renderCraft(root, body) {
    const cards = this.craftSys.getCraftableCards();
    const target = this.db.getById(this.targetCardId);
    const preview = target
      ? this.craftSys.getPreview(target.id, {
          useCharm: this.useCharm,
          useDna: this.useDna,
          highTier: this.highTier,
          craftState: this.craftState,
        })
      : null;
    const level = target ? Math.min(4, target.quality) : 1;
    const cfg = this.itemDb.craftRegistry.getLevelConfig(level);
    const qualityPreview = this.craftSys.getCraftQualityPreview(this.useCharm);
    const last = this.lastCraftResult;
    const cardBagFull = this.cardInventory.getFreeSlots() < 1;
    const cardBagHint = `卡牌背包 ${this.cardInventory.getUsedCount()}/${this.cardInventory.getSlotCount()}(空位 ${this.cardInventory.getFreeSlots()})`;

    body.innerHTML = `
      <div class="smithy-craft-layout">
        <section class="smithy-panel">
          <h2>选择目标卡(1~4 级品质)</h2>
          <div class="smithy-card-pick-grid">
            ${cards
              .map((c) => {
                const q = c.qualityInfo;
                return `
                  <button type="button" class="smithy-pick-card${c.id === this.targetCardId ? ' selected' : ''}"
                    data-id="${c.id}" style="--quality:${q.color}">
                    <img src="/sprites/cards/${c.spriteRes}.png" alt="" loading="lazy" />
                    <span>${c.name}</span>
                  </button>`;
              })
              .join('')}
          </div>
        </section>
        <aside class="smithy-panel smithy-craft-side">
          ${target ? `
            <h2 style="color:${target.qualityInfo.color}">${target.name}</h2>
            <p class="smithy-meta">${target.qualityInfo.name} · 需 ${level} 级材料</p>
            <p class="smithy-meta">${cardBagHint}</p>
            ${cardBagFull ? '<p class="smithy-warn">卡牌背包已满，无法制作。请先到背包扩容或分解/移除卡牌。</p>' : ''}
            <ul class="smithy-mat-list">
              <li>羊皮纸 x1：背包 ${cfg ? this.inventory.countItem(cfg.parchment) : 0}</li>
              <li>宝石 x2：背包 ${cfg ? this.inventory.countItem(cfg.gem) : 0}</li>
            </ul>
            <label class="smithy-check"><input type="checkbox" id="use-charm" ${this.useCharm ? 'checked' : ''}/> 使用保护符(失败保留材料)</label>
            <label class="smithy-check"><input type="checkbox" id="use-dna" ${this.useDna ? 'checked' : ''}/> 使用 DNA(成功必出目标，升变时返还)</label>
            <label class="smithy-check"><input type="checkbox" id="high-tier" ${this.highTier ? 'checked' : ''}/> 高阶合成(升变+5%，从「歪」概率扣除)</label>
            ${preview ? `
              <div class="smithy-preview">
                <p>制作成功率 <b>${(preview.successRate * 100).toFixed(0)}%</b>${this.craftState.hasPity(target.id) ? '(保底)' : ''}</p>
                <p>成功后 → 目标 <b>${(preview.targetRate * 100).toFixed(0)}%</b> · 升变 <b>${(preview.ascendRate * 100).toFixed(0)}%</b>${preview.ascendToQuality ? `(→${preview.ascendToQuality}级)` : ''} · 歪 <b>${(preview.wrongRate * 100).toFixed(0)}%</b></p>
                <p class="smithy-meta">成功后三档合计 <b>${((preview.targetRate + preview.ascendRate + preview.wrongRate) * 100).toFixed(0)}%</b></p>
              </div>` : ''}
            <div class="smithy-craft-quality-panel">
              <h3>成功后底座品质(1~4 级制作均会 roll)</h3>
              <p class="smithy-meta">灰·劣质 / 白·普通 / 绿·优秀 / 蓝·精良 / 紫·完美${this.useCharm ? ' · 保护符已提升高品质权重' : ''}</p>
              <ul class="smithy-quality-odds">
                ${qualityPreview.map((q) => `
                  <li style="--qcolor:${q.color}">
                    <span class="smithy-quality-dot"></span>
                    <span>${q.name}</span>
                    <b>${(q.rate * 100).toFixed(1)}%</b>
                  </li>`).join('')}
              </ul>
            </div>
            ${last ? `
              <div class="smithy-last-craft" style="--quality:${last.craftQualityInfo?.color ?? '#fff'}">
                <p class="smithy-meta">上次制作</p>
                <p class="smithy-last-name">${last.displayName ?? last.cardName}</p>
              </div>` : ''}
            <button type="button" id="do-craft" class="bag-action primary" ${cardBagFull ? 'disabled' : ''}>开始制作</button>
          ` : '<p>暂无可制作卡牌</p>'}
        </aside>
      </div>
    `;

    body.querySelectorAll('.smithy-pick-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.playClickCard();
        this.targetCardId = Number(btn.dataset.id);
        this.renderBody(root);
      });
    });
    const bindCheck = (id, key) => {
      const el = body.querySelector(id);
      if (el) el.addEventListener('change', () => { this[key] = el.checked; this.renderBody(root); });
    };
    bindCheck('#use-charm', 'useCharm');
    bindCheck('#use-dna', 'useDna');
    bindCheck('#high-tier', 'highTier');
    body.querySelector('#do-craft')?.addEventListener('click', () => {
      const res = this.craftSys.craft(this.targetCardId, this.inventory, this.cardInventory, this.craftState, {
        useCharm: this.useCharm,
        useDna: this.useDna,
        highTier: this.highTier,
      });
      if (res.ok && res.displayName) {
        this.lastCraftResult = res;
      }
      if (res.ok) {
        const failed = res.result === 'fail' || res.result === 'fail_protected';
        audio.playSmithResult(!failed);
        if (!failed && res.displayName) this.onQuestEvent?.('card_craft', { count: 1 });
      } else {
        audio.playButton('click');
      }
      this.toast(root, res.message ?? res.error ?? '完成');
      this.renderBody(root);
    });
  }

  renderStrengthen(root, body) {
    this.renderUpgradeRoute(root, body, 'powder');
  }
  renderDecompose(root, body) {
    const entries = this.cardInventory.getSlots().map((slot, index) => ({ slot, index })).filter(({ slot }) => slot);
    const sel = this.cardIndex >= 0 ? this.cardInventory.getSlots()[this.cardIndex] : null;
    const card = sel ? this.db.getById(sel.cardId) : null;
    const pv = sel && card ? this.decomposeSys.preview(sel, card) : null;

    body.innerHTML = `
      <div class="smithy-craft-layout">
        <section class="smithy-panel">
          <h2>选择要分解的卡</h2>
          <div class="smithy-card-pick-grid">
            ${entries.map(({ slot, index }) => {
              const c = this.db.getById(slot.cardId);
              const cq = resolveCraftQuality(slot.craftQuality);
              const label = formatCraftCardName(slot.craftQuality, c.name);
              return `
                <button type="button" class="smithy-pick-card${index === this.cardIndex ? ' selected' : ''}" data-idx="${index}"
                  style="--quality:${cq.color}" title="${label}">
                  <img src="/sprites/cards/${c.spriteRes}.png" alt="" />
                  <span class="smithy-card-label">${label}</span>
                </button>`;
            }).join('')}
          </div>
        </section>
        <aside class="smithy-panel smithy-craft-side">
          ${pv ? `
            <h2 style="color:${resolveCraftQuality(sel.craftQuality).color}">${formatCraftCardName(sel.craftQuality, card.name)}</h2>
            <p>返还宝石 x${pv.gem}</p>
            <p>羊皮纸概率 ${(pv.parchmentChance * 100).toFixed(0)}%</p>
            ${pv.pieceItemId ? `<p> x${pv.pieceCount}</p>` : ''}
            <button type="button" id="do-decompose" class="bag-action danger">分解</button>
          ` : '<p>点击左侧卡牌</p>'}
        </aside>
      </div>
    `;

    body.querySelectorAll('[data-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.playClickCard();
        this.cardIndex = Number(btn.dataset.idx);
        this.renderBody(root);
      });
    });
    body.querySelector('#do-decompose')?.addEventListener('click', () => {
      if (!confirm(`确定分解「${formatCraftCardName(sel.craftQuality, card?.name ?? '')}」？`)) return;
      const res = this.decomposeSys.decompose(this.inventory, this.cardInventory, this.cardIndex);
      this.cardIndex = -1;
      this.toast(root, res.message ?? res.error ?? '');
      this.renderBody(root);
    });
  }

  renderMaterial(root, body) {
    const ratio = this.itemDb.craftRegistry.getCombineRatio();
    const chain = this.itemDb.craftRegistry.getMaterialChain(this.matType);
    const from = chain.find((c) => c.level === this.matFromLevel);
    const to = chain.find((c) => c.level === this.matFromLevel + 1);
    const fromItem = from ? this.itemDb.getById(from.itemId) : null;
    const toItem = to ? this.itemDb.getById(to.itemId) : null;

    body.innerHTML = `
      <section class="smithy-panel">
        <h2>材料合成(${ratio} 合 1)</h2>
        <div class="smithy-mat-toolbar">
          ${MAT_TYPES.map((t) => `<button type="button" class="bag-tab" data-mtype="${t.id}">${t.label}</button>`).join('')}
        </div>
        <div class="smithy-mat-levels">
          ${chain.slice(0, -1).map((c) => `
            <button type="button" class="bag-tab${c.level === this.matFromLevel ? ' active' : ''}" data-mlv="${c.level}">
              ${c.level}级→${c.level + 1}级
            </button>`).join('')}
        </div>
        ${fromItem && toItem ? `
          <p>${fromItem.name} x${ratio} → ${toItem.name} x1</p>
          <p>拥有 ${fromItem.name}：${this.inventory.countItem(from.itemId)}</p>
          <button type="button" id="do-combine" class="bag-action primary">合成</button>
        ` : '<p>已达最高等级</p>'}
      </section>
    `;

    body.querySelectorAll('[data-mtype]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.matType = btn.dataset.mtype;
        this.matFromLevel = 1;
        this.renderBody(root);
      });
    });
    body.querySelectorAll('[data-mlv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.matFromLevel = Number(btn.dataset.mlv);
        this.renderBody(root);
      });
    });
    body.querySelector('#do-combine')?.addEventListener('click', () => {
      const res = this.materialSys.combine(this.inventory, this.matType, this.matFromLevel);
      this.toast(root, res.ok ? `获得 ${res.itemName}` : res.error);
      this.renderBody(root);
    });
  }

  toast(root, msg) {
    const el = root.querySelector('#smithy-toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
  }
}

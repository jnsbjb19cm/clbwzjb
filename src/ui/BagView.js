import {
  CARD_QUALITY,
  CARD_TYPE,
  formatCraftCardName,
  resolveCraftQuality,
} from '../core/constants.js';
import { calculateCardStats } from '../battle/CardStatFormula.js';
import { audio } from '../core/AudioManager.js';
import { ItemUseSystem } from '../systems/ItemUseSystem.js';

const MODE_TABS = [
  { id: 'item', label: '道具' },
  { id: 'card', label: '卡牌' },
  { id: 'talent', label: '天赋' },
];

const ITEM_TABS = [
  { id: 'all', label: '全部' },
  { id: '1', label: '道具' },
  { id: '3', label: '强化' },
  { id: '2', label: '其他' },
];

const CARD_TYPE_TABS = [
  { id: 'all', label: '全部' },
  ...Object.entries(CARD_TYPE).map(([k, v]) => ({ id: k, label: v })),
];

function instanceName(slot, card) {
  return slot?.customName || card?.name || '卡牌';
}

function rollAttribute() {
  const one = () => Math.floor(Math.random() * 24) - 8;
  return { atk: one(), hp: one(), cd: one() };
}

export class BagView {
  constructor(itemDb, inventory, cardDb, cardInventory, player, { onPlayerUpdate, onNavigate } = {}) {
    this.itemDb = itemDb;
    this.inventory = inventory;
    this.cardDb = cardDb;
    this.cardInventory = cardInventory;
    this.player = player;
    this.onPlayerUpdate = onPlayerUpdate;
    this.onNavigate = onNavigate;
    this.itemUse = new ItemUseSystem(cardDb, itemDb);
    this.mode = 'item';
    this.tab = 'all';
    this.cardKeyword = '';
    this.cardQuality = '';
    this.selectedIndex = -1;
    this._imeComposing = false;
  }

  render(root) {
    root.innerHTML = `
      <div class="page bag-page">
        <header class="bag-header">
          <h1>背包</h1><button type="button" id="bag-debug-btn" title="测试补发道具" style="margin-left:12px;font-size:12px;opacity:0.4;cursor:pointer;">🧪补发</button>
          <p class="bag-capacity" id="bag-capacity-text">已用 <b id="bag-used">0</b> / <b id="bag-max">0</b> 格</p>
        </header>
        <div class="bag-mode-tabs">
          ${MODE_TABS.map((t) => `<button type="button" class="bag-mode-tab" data-mode="${t.id}">${t.label}</button>`).join('')}
        </div>
        <div class="bag-toolbar" id="bag-toolbar"></div>
        <div class="bag-body">
          <div id="bag-grid" class="bag-grid"></div>
          <aside id="bag-detail" class="bag-detail empty"><p id="bag-detail-hint">点击物品查看详情</p></aside>
        </div>
        <p id="bag-toast" class="bag-toast hidden"></p>
      </div>`;
    this.bindModeEvents(root);
    this.refresh(root);
  }

  bindModeEvents(root) {
    root.querySelector('#bag-debug-btn')?.addEventListener('click', () => {
      audio.playSfx('click');
      const testItems = [1,1,1,2,2,3,5,9,15,10001,10001,10002,10003,30055,30055,31055,80,81,82,83,84,85,86,87,88,89,90,91,92];
      for (const id of testItems) this.inventory.addItem(id, 1);
      this.player.gold = (this.player.gold || 0) + 100000;
      this.player.gem = (this.player.gem || 0) + 500;
      this.onPlayerUpdate?.();
      this.refresh(root);
      this.toast(root, `补发 ${testItems.length} 个测试道具 + 100k金币 + 500钻`);
    });
    root.querySelectorAll('.bag-mode-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.playSfx('click');
        if (btn.dataset.mode === 'talent') { this.onNavigate?.('talent'); return; }
        this.mode = btn.dataset.mode;
        this.tab = 'all';
        this.cardKeyword = '';
        this.cardQuality = '';
        this.selectedIndex = -1;
        this.refresh(root);
      });
    });
  }

  getActiveStore() { return this.mode === 'card' ? this.cardInventory : this.inventory; }

  renderToolbar(root) {
    const toolbar = root.querySelector('#bag-toolbar');
    if (this.mode === 'item') {
      toolbar.innerHTML = `
        <div class="bag-tabs">${ITEM_TABS.map((t) => `<button type="button" class="bag-tab" data-tab="${t.id}">${t.label}</button>`).join('')}</div>
        <button type="button" id="bag-organize" class="bag-deck-btn">整理背包</button>
        <button type="button" id="bag-expand" class="bag-expand-btn">扩容背包</button>
        <button type="button" id="bag-test-gem" class="bag-deck-btn" title="测试用">测试+红钻</button>
        <button type="button" id="bag-grant-mat" class="bag-deck-btn">补发材料</button>
        <button type="button" id="bag-grant-powder" class="bag-deck-btn">补发强化粉</button>
        <button type="button" id="bag-reset" class="bag-reset-btn">重置</button>`;
      toolbar.querySelector('#bag-grant-mat')?.addEventListener('click', () => {
        const res = this.inventory.grantStarterMaterials(); this.refresh(root);
        this.toast(root, res.ok ? '已补发制作材料' : `背包仍满：${res.failed.map((f) => f.name).join('、')}`);
      });
      toolbar.querySelector('#bag-grant-powder')?.addEventListener('click', () => {
        const res = this.inventory.grantStrengthenPowders(); this.refresh(root);
        this.toast(root, res.ok ? '已补发强化粉（一级~五级）' : '背包已满，强化粉未能全部放入');
      });
      toolbar.querySelectorAll('.bag-tab').forEach((btn) => btn.addEventListener('click', () => {
        audio.playSfx('click'); this.tab = btn.dataset.tab; this.selectedIndex = -1; this.refresh(root, { rebuildToolbar: false });
      }));
      toolbar.querySelector('#bag-organize')?.addEventListener('click', () => this.handleOrganize(root));
      toolbar.querySelector('#bag-expand')?.addEventListener('click', () => this.handleExpand(root));
      toolbar.querySelector('#bag-test-gem')?.addEventListener('click', () => this.handleTestGem(root));
      toolbar.querySelector('#bag-reset')?.addEventListener('click', () => this.handleReset(root));
      return;
    }

    toolbar.innerHTML = `
      <div class="bag-tabs">${CARD_TYPE_TABS.map((t) => `<button type="button" class="bag-tab" data-tab="${t.id}">${t.label}</button>`).join('')}</div>
      <label class="bag-card-search">搜索<input id="bag-card-search" type="text" placeholder="输入中文名称或ID" value="${this.cardKeyword}" autocomplete="off" spellcheck="false" /></label>
      <label class="bag-card-quality">品质<select id="bag-card-quality"><option value="">全部</option>${Object.entries(CARD_QUALITY).filter(([k]) => Number(k) <= 6).map(([k,v]) => `<option value="${k}" ${this.cardQuality === k ? 'selected' : ''}>${v.name}</option>`).join('')}</select></label>
      <button type="button" id="bag-organize" class="bag-deck-btn">整理背包</button>
      <button type="button" id="bag-expand" class="bag-expand-btn">扩容卡牌背包</button>
      <button type="button" id="bag-test-gem" class="bag-deck-btn">测试+红钻</button>
      <button type="button" id="bag-grant-all" class="bag-deck-btn">领取全卡</button>
      <button type="button" id="bag-deck" class="bag-deck-btn">编辑卡组</button>
      <button type="button" id="bag-smithy" class="bag-deck-btn">铁匠铺</button>
      <button type="button" id="bag-reset" class="bag-reset-btn">重置</button>`;

    toolbar.querySelectorAll('.bag-tab').forEach((btn) => btn.addEventListener('click', () => {
      audio.playSfx('click'); this.tab = btn.dataset.tab; this.selectedIndex = -1; this.refresh(root, { rebuildToolbar: false });
    }));
    const searchInput = toolbar.querySelector('#bag-card-search');
    searchInput.addEventListener('compositionstart', () => { this._imeComposing = true; });
    searchInput.addEventListener('compositionend', (e) => { this._imeComposing = false; this.cardKeyword = e.target.value; this.selectedIndex = -1; this.refresh(root, { rebuildToolbar: false }); });
    searchInput.addEventListener('input', (e) => { this.cardKeyword = e.target.value; if (!this._imeComposing) { this.selectedIndex = -1; this.refresh(root, { rebuildToolbar: false }); } });
    toolbar.querySelector('#bag-card-quality').addEventListener('change', (e) => { this.cardQuality = e.target.value; this.selectedIndex = -1; this.refresh(root, { rebuildToolbar: false }); });
    toolbar.querySelector('#bag-organize')?.addEventListener('click', () => this.handleOrganize(root));
    toolbar.querySelector('#bag-expand')?.addEventListener('click', () => this.handleExpand(root));
    toolbar.querySelector('#bag-test-gem')?.addEventListener('click', () => this.handleTestGem(root));
    toolbar.querySelector('#bag-grant-all')?.addEventListener('click', () => { const res = this.cardInventory.grantAllCollectibleCards(); this.refresh(root); this.toast(root, `已补全 ${res.added} 张卡，共 ${res.total} 张${res.skipped ? '，背包已满部分未领取' : ''}`); });
    toolbar.querySelector('#bag-deck').addEventListener('click', () => { audio.playSfx('click'); this.onNavigate?.('battle'); });
    toolbar.querySelector('#bag-smithy')?.addEventListener('click', () => { audio.playSfx('click'); this.onNavigate?.('smithy'); });
    toolbar.querySelector('#bag-reset').addEventListener('click', () => this.handleReset(root));
  }

  handleOrganize(root) {
    audio.playSfx('click'); const res = this.getActiveStore().organize(); this.selectedIndex = -1; this.refresh(root);
    this.toast(root, `已整理 ${res.count} ${this.mode === 'card' ? '张卡牌' : '格物品'}`);
  }

  handleTestGem(root) { audio.playSfx('click'); this.player.gem = (this.player.gem ?? 0) + 1000; this.onPlayerUpdate?.(); this.toast(root, '已增加 1000 红钻（测试）'); }

  handleExpand(root) {
    audio.playSfx('click'); const store = this.getActiveStore(); const info = store.getExpandInfo();
    if (!info) return this.toast(root, '背包已达最大容量');
    if (this.player.gem < info.gemCost) return this.toast(root, `红钻不足，扩容需要 ${info.gemCost} 红钻`);
    const res = store.expand();
    if (res.ok) { this.player.gem -= res.gemCost; this.onPlayerUpdate?.(); this.toast(root, `扩容成功！当前 ${res.slotCount} 格`); this.refresh(root); }
  }

  handleReset(root) {
    const label = this.mode === 'card' ? '卡牌背包' : '道具背包';
    if (!confirm(`重置${label}试玩数据？`)) return;
    this.getActiveStore().reset(); this.selectedIndex = -1; this.refresh(root); this.toast(root, '已恢复默认数据');
  }

  getVisibleItemSlots() {
    const slots = this.inventory.getSlots();
    if (this.tab === 'all') return slots.map((slot,index) => ({ slot,index }));
    const type = Number(this.tab);
    return slots.map((slot,index) => ({ slot,index })).filter(({slot}) => !slot || this.itemDb.getById(slot.itemId)?.type === type);
  }

  getVisibleCardSlots() {
    const kwRaw = this.cardKeyword.trim();
    const quality = this.cardQuality ? Number(this.cardQuality) : null;
    const type = this.tab === 'all' ? null : Number(this.tab);
    return this.cardInventory.getSlots().map((slot,index) => ({slot,index})).filter(({slot}) => {
      if (!slot) return true;
      const card = this.cardDb.getById(slot.cardId); if (!card) return false;
      if (type != null && card.type !== type) return false;
      if (quality != null && card.quality !== quality) return false;
      if (kwRaw) {
        const name = instanceName(slot, card);
        const label = formatCraftCardName(slot.craftQuality, name);
        return name.includes(kwRaw) || card.name.includes(kwRaw) || label.includes(kwRaw) || String(card.id).includes(kwRaw);
      }
      return true;
    });
  }

  refresh(root, { rebuildToolbar = true } = {}) {
    root.querySelectorAll('.bag-mode-tab').forEach((btn) => btn.classList.toggle('active', btn.dataset.mode === this.mode));
    if (rebuildToolbar) this.renderToolbar(root);
    const store = this.getActiveStore();
    root.querySelector('#bag-used').textContent = store.getUsedCount();
    root.querySelector('#bag-max').textContent = store.getSlotCount();
    root.querySelector('#bag-capacity-text').childNodes[0].textContent = this.mode === 'card' ? '卡牌 ' : '已用 ';
    const expandBtn = root.querySelector('#bag-expand');
    if (expandBtn) {
      const info = store.getExpandInfo();
      expandBtn.textContent = info ? `扩容至 ${info.nextSlots} 格（💎${info.gemCost}）` : '已达容量上限';
      expandBtn.disabled = !info;
    }
    root.querySelectorAll('.bag-tab').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === this.tab));
    const grid = root.querySelector('#bag-grid'); grid.className = `bag-grid${this.mode === 'card' ? ' bag-grid-cards' : ''}`;
    if (this.mode === 'item') this.renderItemGrid(root, grid); else this.renderCardGrid(root, grid);
    if (this.selectedIndex >= 0) { if (this.mode === 'item') this.renderItemDetail(root); else this.renderCardDetail(root); }
    else { const detail = root.querySelector('#bag-detail'); detail.className = 'bag-detail empty'; detail.innerHTML = `<p>${this.mode === 'card' ? '点击卡牌查看详情' : '点击物品查看详情'}</p>`; }
  }

  renderItemGrid(root, grid) {
    grid.innerHTML = this.getVisibleItemSlots().map(({slot,index}) => {
      if (!slot) return `<button type="button" class="bag-slot empty" data-index="${index}" aria-label="空格子"></button>`;
      const item = this.itemDb.getById(slot.itemId), q = item?.qualityInfo ?? CARD_QUALITY[1];
      return `<button type="button" class="bag-slot${this.selectedIndex === index ? ' selected' : ''}" data-index="${index}" style="--quality:${q.color}" title="${item?.name ?? ''}"><span class="bag-slot-icon">${this.itemIcon(item)}</span><span class="bag-slot-count">${slot.count > 1 ? slot.count : ''}</span></button>`;
    }).join('');
    grid.querySelectorAll('.bag-slot:not(.empty)').forEach((btn) => btn.addEventListener('click', () => { audio.playButton('click'); this.selectedIndex = Number(btn.dataset.index); this.refresh(root, { rebuildToolbar:false }); }));
  }

  renderCardGrid(root, grid) {
    grid.innerHTML = this.getVisibleCardSlots().map(({slot,index}) => {
      if (!slot) return `<button type="button" class="bag-slot empty" data-index="${index}" aria-label="空格子"></button>`;
      const card = this.cardDb.getById(slot.cardId), cq = resolveCraftQuality(slot.craftQuality), name = instanceName(slot, card), label = formatCraftCardName(slot.craftQuality, name);
      return `<button type="button" class="bag-slot card-bag-slot${this.selectedIndex === index ? ' selected' : ''}" data-index="${index}" style="--quality:${cq.color}" title="${label}">
        <img src="/sprites/cards/${card.spriteRes}.png" alt="" loading="lazy" /><span class="bag-slot-card-name" style="color:${cq.color}">${label}</span>
        ${(slot.strengthLv ?? 0) > 0 ? `<span class="bag-slot-star">+${slot.strengthLv}</span>` : ''}${slot.awakened ? '<span class="bag-slot-count">觉醒</span>' : ''}</button>`;
    }).join('');
    grid.querySelectorAll('.bag-slot:not(.empty)').forEach((btn) => btn.addEventListener('click', () => { audio.playClickCard(); this.selectedIndex = Number(btn.dataset.index); this.refresh(root, { rebuildToolbar:false }); }));
  }

  itemIcon(item) {
    if (!item) return '📦';
    if (item.showType.includes('碎片')) return '🧩';
    if (item.showType.includes('礼盒') || item.showType.includes('礼包')) return '🎁';
    if (item.type === 3) return '✦';
    return '📦';
  }

  renderItemDetail(root) {
    const detail = root.querySelector('#bag-detail'), slot = this.inventory.getSlots()[this.selectedIndex]; if (!slot) return;
    const item = this.itemDb.getById(slot.itemId); if (!item) return;
    const q = item.qualityInfo, canUse = this.itemUse.isUsable(item);
    detail.className = 'bag-detail';
    detail.innerHTML = `<div class="bag-detail-icon" style="--quality:${q.color}">${this.itemIcon(item)}</div><h2 style="color:${q.color}">${item.name}</h2><p class="bag-detail-meta">${item.showType || '物品'} · ${q.name}</p><p class="bag-detail-desc">${item.desc || '暂无描述'}</p><p class="bag-detail-count">数量：<b>${slot.count}</b> / 堆叠上限 ${item.maxStack}</p><p class="bag-detail-sell">出售价格：${item.sellPrice} 金币</p><div class="bag-detail-actions"><button type="button" id="bag-use" class="bag-action primary" ${canUse ? '' : 'disabled'}>${canUse ? '打开/使用' : '不可使用'}</button><button type="button" id="bag-sell" class="bag-action">出售</button><button type="button" id="bag-drop" class="bag-action danger">丢弃 1 个</button></div>`;
    detail.querySelector('#bag-use').addEventListener('click', () => {
      if (!canUse) return;
      const res = this.itemUse.use(item, this.selectedIndex, this.inventory, this.cardInventory, this.player);
      if (res.picker) { this._showCardPicker(item.id, this.selectedIndex, item, root, res.multi ?? 1); return; }
      if (res.ok) { this.onPlayerUpdate?.(); if (!this.inventory.getSlots()[this.selectedIndex]) this.selectedIndex = -1; this.refresh(root); }
      this.toast(root, res.message ?? res.error ?? '完成');
    });
    detail.querySelector('#bag-sell').addEventListener('click', () => { const gain = item.sellPrice; this.inventory.removeAt(this.selectedIndex,1); this.player.gold += gain; this.onPlayerUpdate?.(); if (!this.inventory.getSlots()[this.selectedIndex]) this.selectedIndex=-1; this.refresh(root); this.toast(root, `出售获得 ${gain} 金币`); });
    detail.querySelector('#bag-drop').addEventListener('click', () => { this.inventory.removeAt(this.selectedIndex,1); if (!this.inventory.getSlots()[this.selectedIndex]) this.selectedIndex=-1; this.refresh(root); this.toast(root,'已丢弃 1 个'); });
  }

  renderCardDetail(root) {
    const detail = root.querySelector('#bag-detail'), slot = this.cardInventory.getSlots()[this.selectedIndex]; if (!slot) return;
    const card = this.cardDb.getById(slot.cardId); if (!card) return;
    const q = card.qualityInfo, cq = resolveCraftQuality(slot.craftQuality), name = instanceName(slot, card), displayName = formatCraftCardName(slot.craftQuality, name);
    const stats = calculateCardStats(card, slot.craftQuality, slot.strengthLv, slot.attributeRoll);
    const roll = slot.attributeRoll ?? { atk:0,hp:0,cd:0 };
    const owned = this.cardInventory.getOwnershipMap().get(card.id) ?? 1;
    detail.className = 'bag-detail';
    detail.innerHTML = `<div class="bag-detail-card-thumb" style="--quality:${cq.color}"><img src="/sprites/cards/${card.spriteRes}.png" alt="" /></div>
      <h2 style="color:${cq.color}">${displayName}${slot.awakened ? ' · 觉醒' : ''}</h2>
      <p class="bag-detail-meta">#${card.id} · ${card.typeLabel} · 卡牌品质 ${q.name} · ${cq.name} · 强化+${slot.strengthLv ?? 0} · 经验 ${slot.exp ?? 0}</p>
      <dl class="bag-card-stats"><div><dt>攻击</dt><dd>${stats.atk}</dd></div><div><dt>生命</dt><dd>${stats.hp}</dd></div><div><dt>费用</dt><dd>${card.cost}</dd></div><div><dt>冷却</dt><dd>${stats.cd}s</dd></div></dl>
      <p class="bag-detail-meta">洗练：攻击 ${roll.atk >= 0 ? '+' : ''}${roll.atk}% · 生命 ${roll.hp >= 0 ? '+' : ''}${roll.hp}% · 冷却优化 ${roll.cd >= 0 ? '+' : ''}${roll.cd}%</p>
      <p class="bag-detail-desc">${card.desc || '暂无描述'}</p><p class="bag-detail-count">背包内拥有 <b>${owned}</b> 张</p>
      <div class="bag-detail-actions"><button type="button" id="bag-deck-go" class="bag-action primary">编辑卡组</button><button type="button" id="bag-strengthen" class="bag-action">去强化</button><button type="button" id="bag-decompose" class="bag-action">去分解</button><button type="button" id="bag-card-drop" class="bag-action danger">移除 1 张</button></div>`;
    detail.querySelector('#bag-deck-go').addEventListener('click', () => { audio.playSfx('click'); this.onNavigate?.('battle'); });
    detail.querySelector('#bag-strengthen').addEventListener('click', () => { audio.playSfx('click'); this.onNavigate?.('smithy',{tab:'strengthen',cardIndex:this.selectedIndex}); });
    detail.querySelector('#bag-decompose').addEventListener('click', () => { audio.playSfx('click'); this.onNavigate?.('smithy',{tab:'decompose',cardIndex:this.selectedIndex}); });
    detail.querySelector('#bag-card-drop').addEventListener('click', () => { this.cardInventory.removeAt(this.selectedIndex); this.selectedIndex=-1; this.refresh(root); this.toast(root,`已移除 1 张「${displayName}」`); });
  }

  _showCardPicker(itemId, itemSlotIndex, item, root, needed = 1) {
    const entries = this.cardInventory.getSlots().map((slot,index) => ({slot,index})).filter(({slot}) => slot?.cardId);
    const descMap = {
      80:'选择一张卡牌，重新洗练制作品质。',81:'选择一张卡牌，重新生成攻击/生命/冷却属性词条。',82:'选择一张卡牌，制作品质提升一级（最高完美）。',83:'选择一张卡牌，进入觉醒状态并提升到完美制作品质。',88:'选择一张卡牌，强化清零并返还该实例实际消耗的强化粉。',89:'依次选择“经验来源卡”和“经验接收卡”。',90:'选择卡牌并输入新的自定义名称。'
    };
    document.getElementById('card-picker-overlay')?.remove();
    const overlay = document.createElement('div'); overlay.id='card-picker-overlay'; overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.66);z-index:99999;display:flex;align-items:center;justify-content:center;';
    const cards = entries.map(({slot,index}) => { const card=this.cardDb.getById(slot.cardId), cq=resolveCraftQuality(slot.craftQuality), label=formatCraftCardName(slot.craftQuality,instanceName(slot,card)); return `<button type="button" class="picker-card-slot" data-index="${index}" style="width:82px;height:96px;background:#182338;border:2px solid ${cq.color};border-radius:7px;color:#fff;overflow:hidden;cursor:pointer"><img src="/sprites/cards/${card.spriteRes}.png" style="width:52px;height:52px;object-fit:contain"><span style="display:block;font-size:10px">${label}</span><small>+${slot.strengthLv ?? 0} · EXP ${slot.exp ?? 0}</small></button>`; }).join('');
    overlay.innerHTML = `<div style="width:min(860px,92vw);max-height:82vh;background:#151a29;border:2px solid #8b6914;border-radius:10px;color:#fff;display:flex;flex-direction:column"><header style="padding:12px 16px;display:flex;justify-content:space-between;background:#242b40"><b>使用「${item.name}」</b><button id="picker-close">✕</button></header><p style="padding:0 16px;color:#c9c9c9">${descMap[itemId] || '选择卡牌'}${needed > 1 ? `（需要${needed}张）` : ''}</p>${itemId===90?'<label style="padding:0 16px">新名称 <input id="picker-name-input" maxlength="20" placeholder="1~20个字符"></label>':''}<div style="padding:12px;display:flex;gap:7px;flex-wrap:wrap;overflow:auto">${cards}</div><div id="picker-msg" style="min-height:22px;color:#ffd36b;text-align:center"></div><footer style="padding:10px 16px;display:flex;justify-content:flex-end;gap:10px"><button id="picker-cancel">取消</button><button id="picker-confirm">确认使用</button></footer></div>`;
    document.body.appendChild(overlay);
    const selected = [];
    overlay.querySelectorAll('.picker-card-slot').forEach((btn) => btn.addEventListener('click', () => {
      const index = Number(btn.dataset.index), at = selected.indexOf(index);
      if (at >= 0) selected.splice(at,1); else if (selected.length < needed) selected.push(index); else selected[selected.length-1] = index;
      overlay.querySelectorAll('.picker-card-slot').forEach((b) => { b.style.boxShadow = selected.includes(Number(b.dataset.index)) ? '0 0 14px #ffd65c' : ''; });
      overlay.querySelector('#picker-msg').textContent = needed === 2 ? `来源：${selected[0] ?? '未选'}；接收：${selected[1] ?? '未选'}` : `已选择卡牌槽 ${selected[0] ?? '未选'}`;
    }));
    const close=()=>overlay.remove(); overlay.querySelector('#picker-close').onclick=close; overlay.querySelector('#picker-cancel').onclick=close;
    overlay.querySelector('#picker-confirm').onclick=()=>{
      if (selected.length < needed) { overlay.querySelector('#picker-msg').textContent=`请选满 ${needed} 张不同卡牌`; return; }
      const first=this.cardInventory.getSlots()[selected[0]], second=needed===2?this.cardInventory.getSlots()[selected[1]]:null;
      if (!first || (needed===2 && !second)) return;
      const card=this.cardDb.getById(first.cardId);
      const result=this._applyCardEffect(itemId,itemSlotIndex,first,card,{second,name:overlay.querySelector('#picker-name-input')?.value?.trim()});
      if (!result.ok) { overlay.querySelector('#picker-msg').textContent=result.error; return; }
      close(); this.onPlayerUpdate?.(); if(!this.inventory.getSlots()[this.selectedIndex])this.selectedIndex=-1; this.refresh(root); this.toast(root,result.message);
    };
  }

  _applyCardEffect(itemId, itemSlotIndex, slot, card, extra = {}) {
    if (!slot || !card) return { ok:false,error:'卡牌不存在' };
    let message='';
    if (itemId===80) {
      const r=Math.random(); slot.craftQuality=r<.08?5:r<.23?4:r<.43?3:r<.68?2:1; message=`「${instanceName(slot,card)}」制作品质洗练为 ${resolveCraftQuality(slot.craftQuality).name}`;
    } else if (itemId===81) {
      slot.attributeRoll=rollAttribute(); const a=slot.attributeRoll; message=`属性洗练完成：攻击 ${a.atk>=0?'+':''}${a.atk}% / 生命 ${a.hp>=0?'+':''}${a.hp}% / 冷却优化 ${a.cd>=0?'+':''}${a.cd}%`;
    } else if (itemId===82) {
      if ((slot.craftQuality??1)>=5) return {ok:false,error:'该卡牌制作品质已达最高'};
      slot.craftQuality=Math.min(5,(slot.craftQuality??1)+1); message=`「${instanceName(slot,card)}」制作品质提升为 ${resolveCraftQuality(slot.craftQuality).name}`;
    } else if (itemId===83) {
      slot.craftQuality=5; slot.awakened=true; message=`「${instanceName(slot,card)}」已完成逆天觉醒`;
    } else if (itemId===88) {
      const spent={...(slot.powderSpent??{})};
      const total=Object.values(spent).reduce((s,n)=>s+(Number(n)||0),0);
      if (total<=0 && (slot.strengthLv??0)<=0) return {ok:false,error:'该卡牌没有可重置的强化记录'};
      const snapshot=JSON.parse(JSON.stringify(this.inventory.state));
      for(const [id,count] of Object.entries(spent)) { if(!this.inventory.addItem(Number(id),Number(count))){this.inventory.state=snapshot;this.inventory.save();return{ok:false,error:'道具背包空间不足，无法安全返还强化粉'};} }
      slot.strengthLv=0; slot.star=0; slot.powderSpent={}; message=`强化已重置，返还 ${total} 个强化粉`;
    } else if (itemId===89) {
      const target=extra.second; if(!target||target===slot)return{ok:false,error:'经验来源和接收卡不能相同'};
      const amount=Math.max(0,Number(slot.exp)||0); if(amount<=0)return{ok:false,error:'来源卡没有可转移经验'};
      target.exp=(Number(target.exp)||0)+amount; slot.exp=0; message=`已转移 ${amount} 点卡牌经验`;
    } else if (itemId===90) {
      const name=String(extra.name||'').trim(); if(!name)return{ok:false,error:'请输入新的卡牌名称'}; if(name.length>20)return{ok:false,error:'名称不能超过20个字符'};
      slot.customName=name; message=`卡牌已更名为「${name}」`;
    } else return {ok:false,error:'该卡牌功能道具尚未实现'};
    if(!this.inventory.consumeAt(itemSlotIndex,1))return{ok:false,error:'功能道具扣除失败'};
    this.cardInventory.save(); return {ok:true,message};
  }

  toast(root,msg) { const el=root.querySelector('#bag-toast'); if(!el)return; el.textContent=msg; el.classList.remove('hidden'); clearTimeout(this._toastTimer); this._toastTimer=setTimeout(()=>el.classList.add('hidden'),2200); }
}

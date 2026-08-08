import {
  HAND_SLOT_COUNT,
  JUNGLE_ASSETS,
  usesFoodCost,
} from '../battle/BattleConfig.js';
import { DeckSelectView } from './DeckSelectView.js';
import { RoomView } from './RoomView.js';

const PATCH_FLAG = Symbol.for('clbwzzz.pvpWildernessRoomRenderFinalFix');
const STORAGE_KEY = 'clbwz_room_decks_v4';
const TABS = ['default', 'team1', 'team2', 'team3'];
const MAPS = [
  { id: '1', label: '野外草原' },
  { id: '4', label: '极寒冰原' },
  { id: '7', label: '熔岩峡谷' },
];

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

function fallbackDeck(view) {
  return cloneDeck(
    DeckSelectView.loadSavedDeck(view.cardInventory, view.db)
      ?? DeckSelectView.defaultDeckSlots(view.cardInventory, view.db),
  );
}

function readState(view) {
  let parsed = null;
  try {
    parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  } catch {}

  const decks = {};
  for (const tab of TABS) {
    const raw = parsed?.decks?.[tab];
    // v4 正式存储是 fingerprint；也兼容旧数组索引。
    decks[tab] = cloneDeck(
      Array.isArray(raw)
        ? raw.map((entry) => typeof entry === 'object' ? entry?.index : entry)
        : [],
    );
  }
  if (!decks.default.length) decks.default = fallbackDeck(view);
  const activeTab = TABS.includes(view._pvpDeckTab)
    ? view._pvpDeckTab
    : TABS.includes(parsed?.activeTab)
      ? parsed.activeTab
      : 'default';
  return { activeTab, decks };
}

function writeState(view) {
  const decks = view._pvpRoomDecks ?? {};
  const inventory = view.cardInventory?.getSlots?.() ?? [];
  const payload = {
    version: 4,
    activeTab: view._pvpDeckTab || 'default',
    decks: {},
    updatedAt: Date.now(),
  };
  for (const tab of TABS) {
    payload.decks[tab] = cloneDeck(decks[tab]).map((index) => {
      const slot = inventory[index];
      return slot ? {
        index,
        cardId: Number(slot.cardId),
        craftQuality: Number(slot.craftQuality ?? 1),
        strengthLv: Number(slot.strengthLv ?? slot.star ?? 0),
      } : null;
    }).filter(Boolean);
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {}
}

function mapInfo(room) {
  const id = String(room?.mapId || '4');
  return MAPS.find((entry) => entry.id === id) ?? MAPS[1];
}

function functionLabel(card) {
  if (card?.isActiveSkill?.() || Number(card?.type) === 4) return '技能';
  if (Number(card?.type) === 3) return '陷阱';
  if (Number(card?.type) === 2) return '辅助';
  if (Number(card?.moveSpeed) > 0) return '突击';
  if (Number(card?.atkStyle) === 1) return '防御';
  if ([2, 3, 14, 17, 18, 19].includes(Number(card?.atkStyle))) return '远程';
  return '攻击';
}

function renderDeckCard(view, bagIndex, slotIndex) {
  const instance = view.cardInventory?.getSlots?.()?.[bagIndex];
  const card = instance ? view.db?.getById?.(instance.cardId) : null;
  if (!instance || !card) {
    return `<div class="pvp-room-card empty" data-slot="${slotIndex}"><span>空</span></div>`;
  }
  const food = usesFoodCost(card);
  return `
    <div class="pvp-room-card quality-${Math.max(1, Math.min(5, Number(card.quality) || 1))}" data-slot="${slotIndex}" title="${escapeHtml(card.name)}">
      <span class="pvp-room-card-bg"></span>
      <span class="pvp-room-card-stars">${Number(instance.strengthLv ?? instance.star ?? 0) > 0 ? '★'.repeat(Math.min(6, Number(instance.strengthLv ?? instance.star ?? 0))) : '·'}</span>
      <img class="pvp-room-card-art" src="/sprites/cards/${escapeHtml(card.spriteRes)}.png" alt="" draggable="false" />
      <span class="pvp-room-card-name">${escapeHtml(card.name)}</span>
      <span class="pvp-room-card-meta">
        <span class="pvp-room-card-resource"><img src="${food ? JUNGLE_ASSETS.resFood : JUNGLE_ASSETS.resSun}" alt="" /><b>${Number(card.cost) || 0}</b></span>
        <span class="pvp-room-card-craft">${escapeHtml(String(instance.craftQuality ?? 1))}</span>
        <span class="pvp-room-card-function"><i></i><em>${functionLabel(card)}</em></span>
      </span>
    </div>`;
}

function renderTeamSlot(member, team, index, meId, isHost) {
  if (!member) {
    return `
      <div class="pvp-player-slot empty team-${team}" data-team="${team}" data-index="${index}">
        <span class="pvp-player-question">?</span><span class="pvp-player-empty-label">等待玩家</span>
      </div>`;
  }
  const isMe = String(member.userId) === String(meId);
  const state = member.connected === false
    ? '断线'
    : member.isHost
      ? '房主'
      : member.ready
        ? '已准备'
        : '未准备';
  const avatar = `/sprites/cards/${Math.max(1, (Number(member.userId) || 1) % 20)}.png`;
  return `
    <div class="pvp-player-slot occupied team-${team} ${isMe ? 'is-me' : ''} ${member.ready ? 'is-ready' : ''}">
      ${isHost && !isMe ? `<button type="button" class="pvp-player-kick" data-kick-user="${member.userId}" title="移出房间">×</button>` : ''}
      <div class="pvp-player-avatar-wrap">
        <img class="pvp-player-avatar" src="${avatar}" alt="" draggable="false" />
        ${member.isHost ? '<span class="pvp-host-crown">房主</span>' : ''}
      </div>
      <div class="pvp-player-copy"><strong>${escapeHtml(member.nickname || '玩家')}</strong><span>Lv.${Number(member.level) || 1}</span><em class="pvp-player-state">${state}</em></div>
    </div>`;
}

function prepareDeckState(view) {
  const state = readState(view);
  view._pvpDeckTab = state.activeTab;
  view._pvpRoomDecks = state.decks;
  view._pvpDeckSlots = cloneDeck(state.decks[state.activeTab]);
  if (!view._pvpDeckSlots.length && state.activeTab === 'default') {
    view._pvpDeckSlots = fallbackDeck(view);
    view._pvpRoomDecks.default = cloneDeck(view._pvpDeckSlots);
  }
}

function closeEditor(view) {
  view._pvpDeckEditorOpen = false;
  view._pvpDeckEditor = null;
  document.body.classList.remove('pvp-room-deck-editor-active');
  view.renderRoomInside();
}

function prepareV3Editor(view, body, editor) {
  const tab = view._pvpDeckTab || 'default';
  editor._deckTab = tab;
  editor._selected = cloneDeck(view._pvpDeckSlots);
  editor._v3Decks ??= {};
  editor._v3Committed ??= {};
  editor._v3Decks[tab] = cloneDeck(editor._selected);
  editor._v3Committed[tab] = cloneDeck(editor._selected);
  editor._activeSwapSlot = null;
  editor._v3Page = 0;
  editor._renderDeckSlots?.(body);
  editor._renderDrawer?.(body);
  document.body.classList.add('pvp-room-deck-editor-active');
  requestAnimationFrame(() => {
    if (!editor._drawerOpen) body.querySelector('#swap-card-btn')?.click();
  });
}

function openDeckEditor(view) {
  const panel = view.root?.querySelector?.('#lobby-room-inside');
  if (!panel) return;
  view._pvpDeckEditorOpen = true;
  panel.className = 'lobby-room-inside pvp-wilderness-room-host pvp-deck-editor-host';
  panel.innerHTML = `
    <div class="pvp-deck-editor-shell">
      <div class="pvp-deck-editor-title">编辑 ${view._pvpDeckTab === 'default' ? '默认战团' : `战团${view._pvpDeckTab.slice(-1)}`}</div>
      <div class="pvp-deck-editor-body"></div>
    </div>`;
  const body = panel.querySelector('.pvp-deck-editor-body');
  const editor = new DeckSelectView();
  view._pvpDeckEditor = editor;
  editor.render(body, {
    db: view.db,
    cardInventory: view.cardInventory,
    deckSlots: cloneDeck(view._pvpDeckSlots),
    stageId: 1,
    stages: view.db.stages?.slice(0, 20) ?? [],
    mode: 'pvp',
    playerName: view.room?.members?.find((member) => String(member.userId) === String(view.currentUserId()))?.nickname || '玩家',
    playerLv: view.room?.members?.find((member) => String(member.userId) === String(view.currentUserId()))?.level || 1,
    isOwner: false,
    onConfirm: (slots) => {
      view._pvpDeckSlots = cloneDeck(slots);
      view._pvpRoomDecks ??= {};
      view._pvpRoomDecks[view._pvpDeckTab || 'default'] = cloneDeck(view._pvpDeckSlots);
      DeckSelectView.saveDeck(view._pvpDeckSlots, view.cardInventory);
      writeState(view);
      closeEditor(view);
    },
    onBack: () => closeEditor(view),
  });
  body.querySelector('.game-room')?.classList.add('pvp-room-deck-editor');
  prepareV3Editor(view, body, editor);

  // V3 控制器的确定/取消最终仍以当前 editor._selected 为准，确保无论底层 patch 是否调用 onConfirm 都能回房间。
  const capture = (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || !body.contains(target)) return;
    const action = target.closest('[data-v3-action]')?.dataset.v3Action;
    if (action === 'confirm') {
      view._pvpDeckSlots = cloneDeck(editor._selected);
      view._pvpRoomDecks ??= {};
      view._pvpRoomDecks[view._pvpDeckTab || 'default'] = cloneDeck(view._pvpDeckSlots);
      DeckSelectView.saveDeck(view._pvpDeckSlots, view.cardInventory);
      writeState(view);
      queueMicrotask(() => closeEditor(view));
    } else if (action === 'cancel' || target.closest('.v3-drawer-close')) {
      queueMicrotask(() => closeEditor(view));
    }
  };
  body.addEventListener('click', capture, true);
}

function bindEvents(view, panel) {
  panel.querySelector('[data-pvp-action="leave"]')?.addEventListener('click', () => view.leaveRoom());
  panel.querySelector('[data-pvp-action="switch-team"]')?.addEventListener('click', () => {
    view.socket.switchTeam().then((room) => view.refreshRoom(room)).catch((error) => view.notice(error.message));
  });
  panel.querySelector('[data-pvp-action="edit-deck"]')?.addEventListener('click', () => openDeckEditor(view));

  panel.querySelectorAll('[data-deck-tab]').forEach((button) => {
    button.addEventListener('click', () => {
      view._pvpRoomDecks ??= {};
      view._pvpRoomDecks[view._pvpDeckTab || 'default'] = cloneDeck(view._pvpDeckSlots);
      view._pvpDeckTab = TABS.includes(button.dataset.deckTab) ? button.dataset.deckTab : 'default';
      view._pvpDeckSlots = cloneDeck(view._pvpRoomDecks[view._pvpDeckTab]);
      if (!view._pvpDeckSlots.length && view._pvpDeckTab === 'default') view._pvpDeckSlots = fallbackDeck(view);
      view._pvpRoomDecks[view._pvpDeckTab] = cloneDeck(view._pvpDeckSlots);
      writeState(view);
      const deckNo = view._pvpDeckTab === 'team2' ? 2 : view._pvpDeckTab === 'team3' ? 3 : 1;
      view.socket.setDeck(deckNo).catch(() => {});
      renderRoom(view);
    });
  });

  panel.querySelector('[data-pvp-action="ready"]')?.addEventListener('click', async () => {
    const members = view.room?.members ?? [];
    const me = members.find((member) => String(member.userId) === String(view.currentUserId()));
    if (!view._pvpDeckSlots?.length) return view.notice('战团至少需要携带1张卡牌');
    try {
      const deckNo = view._pvpDeckTab === 'team2' ? 2 : view._pvpDeckTab === 'team3' ? 3 : 1;
      await view.socket.setDeck(deckNo);
      if (me?.isHost) await view.socket.startGame();
      else view.refreshRoom(await view.socket.setReady(!me?.ready));
    } catch (error) {
      view.notice(error.message);
    }
  });

  panel.querySelector('[data-pvp-action="random-map"]')?.addEventListener('click', () => {
    const current = mapInfo(view.room);
    const index = MAPS.findIndex((entry) => entry.id === current.id);
    const next = MAPS[(index + 1) % MAPS.length];
    view.socket.changeMap(next.id).then((room) => view.refreshRoom(room)).catch((error) => view.notice(error.message));
  });
  panel.querySelector('[data-pvp-action="toggle-rule"]')?.addEventListener('click', () => {
    view.socket.setRule(!view.room?.allowUnbalanced).then((room) => view.refreshRoom(room)).catch((error) => view.notice(error.message));
  });
  panel.querySelectorAll('[data-kick-user]').forEach((button) => {
    button.addEventListener('click', () => {
      view.socket.kick(Number(button.dataset.kickUser)).then((room) => view.refreshRoom(room)).catch((error) => view.notice(error.message));
    });
  });

  const sendChat = () => {
    const input = panel.querySelector('[data-pvp-chat-input]');
    const text = input?.value.trim();
    if (!text) return;
    view.sendText(text);
    input.value = '';
  };
  panel.querySelector('[data-pvp-action="send-chat"]')?.addEventListener('click', sendChat);
  panel.querySelector('[data-pvp-chat-input]')?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') sendChat();
  });
}

function renderRoom(view) {
  const panel = view.root?.querySelector?.('#lobby-room-inside');
  if (!panel || !view.room || view._pvpDeckEditorOpen) return;
  prepareDeckState(view);

  const members = [...(view.room.members ?? [])].sort((a, b) => (a.joinOrder ?? 0) - (b.joinOrder ?? 0));
  const blue = members.filter((member) => member.team === 'blue').slice(0, 3);
  const red = members.filter((member) => member.team === 'red').slice(0, 3);
  const meId = view.currentUserId();
  const me = members.find((member) => String(member.userId) === String(meId));
  const isHost = Boolean(me?.isHost);
  const othersReady = members.filter((member) => !member.isHost).every((member) => member.ready);
  const hasBothTeams = blue.length > 0 && red.length > 0;
  const balanced = blue.length === red.length;
  const canStart = isHost && hasBothTeams && othersReady && (view.room.allowUnbalanced || balanced);
  const map = mapInfo(view.room);
  const deckNo = view._pvpDeckTab === 'team2' ? 2 : view._pvpDeckTab === 'team3' ? 3 : 1;
  const readyLabel = isHost ? '开始战斗' : me?.ready ? '取消准备' : '准备';
  const roomNo = String(view.room.id ?? 1).padStart(3, '0');

  panel.className = 'lobby-room-inside pvp-wilderness-room-host';
  panel.innerHTML = `
    <section class="pvp-wilderness-room" data-room-id="${view.room.id}" data-my-team="${escapeHtml(me?.team || 'blue')}">
      <div class="pvp-wilderness-backdrop" aria-hidden="true"></div>
      <header class="pvp-room-header">
        <div class="pvp-room-title-block"><span class="pvp-room-kicker">PVP 战斗准备</span><h1>${escapeHtml(view.room.name || '对战房间')}</h1><span class="pvp-room-number">房间 ${roomNo}</span></div>
        <div class="pvp-room-map-chip"><span>战斗场地</span><b>${escapeHtml(map.label)}</b></div>
        <div class="pvp-room-rule-chip ${view.room.allowUnbalanced ? 'active' : ''}">${view.room.allowUnbalanced ? '允许不对等' : '双方人数相等'}</div>
        <button type="button" class="pvp-room-exit" data-pvp-action="leave">退出房间</button>
      </header>
      <div class="pvp-room-main">
        <section class="pvp-team-panel blue"><div class="pvp-team-heading"><strong>蓝方</strong><span>${blue.length}/3</span></div><div class="pvp-team-slots">${Array.from({ length: 3 }, (_, index) => renderTeamSlot(blue[index], 'blue', index, meId, isHost)).join('')}</div></section>
        <section class="pvp-room-center"><div class="pvp-vs-mark"><span>V</span><span>S</span></div><div class="pvp-room-balance ${hasBothTeams && (balanced || view.room.allowUnbalanced) ? 'ok' : ''}">${!hasBothTeams ? '等待另一阵营玩家加入' : !balanced && !view.room.allowUnbalanced ? `人数不一致：${blue.length} vs ${red.length}` : othersReady ? '双方就绪，可以开始' : '等待玩家准备'}</div><button type="button" class="pvp-room-switch-team" data-pvp-action="switch-team">切换阵营</button></section>
        <section class="pvp-team-panel red"><div class="pvp-team-heading"><strong>红方</strong><span>${red.length}/3</span></div><div class="pvp-team-slots">${Array.from({ length: 3 }, (_, index) => renderTeamSlot(red[index], 'red', index, meId, isHost)).join('')}</div></section>
      </div>
      <section class="pvp-room-deck-section">
        <div class="pvp-room-deck-head"><div class="pvp-room-deck-title"><span>我的战团</span><small>最多10张，至少1张才能准备</small></div><div class="pvp-room-deck-tabs">${TABS.map((tab) => `<button type="button" class="pvp-room-deck-tab ${tab === view._pvpDeckTab ? 'active' : ''}" data-deck-tab="${tab}">${tab === 'default' ? '默认' : `战团${tab.slice(-1)}`}</button>`).join('')}</div><button type="button" class="pvp-room-edit-deck" data-pvp-action="edit-deck">换卡</button></div>
        <div class="pvp-room-deck-cards">${Array.from({ length: HAND_SLOT_COUNT }, (_, index) => renderDeckCard(view, view._pvpDeckSlots[index], index)).join('')}</div>
      </section>
      <footer class="pvp-room-footer">
        <div class="pvp-room-chat"><div class="pvp-room-chat-log" data-pvp-chat-log>${(view.room.chat ?? []).slice(-6).map((entry) => `<div><b>${escapeHtml(entry.nickname)}：</b>${escapeHtml(entry.text)}</div>`).join('')}</div><div class="pvp-room-chat-input-row"><input type="text" maxlength="200" placeholder="输入房间消息" data-pvp-chat-input /><button type="button" data-pvp-action="send-chat">发送</button></div></div>
        <div class="pvp-room-options">${isHost ? '<button type="button" data-pvp-action="random-map">随机地图</button>' : ''}${isHost ? `<button type="button" class="${view.room.allowUnbalanced ? 'active' : ''}" data-pvp-action="toggle-rule">房间规则</button>` : ''}<button type="button" class="pvp-room-ready ${me?.ready ? 'is-ready' : ''}" data-pvp-action="ready" data-deck-no="${deckNo}" ${isHost && !canStart ? 'disabled' : ''}>${readyLabel}</button></div>
      </footer>
    </section>`;
  bindEvents(view, panel);
}

export function installPvpWildernessRoomRenderFinalFix() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousRenderRoomInside = RoomView.prototype.renderRoomInside;
  RoomView.prototype.renderRoomInside = function renderWildernessPvpRoomFinal() {
    if (this.room?.mode !== 'pvp') return previousRenderRoomInside.call(this);
    if (this._pvpDeckEditorOpen) return undefined;
    renderRoom(this);
    return undefined;
  };

  window.__verifyPvpWildernessRoomRenderFinalFix = () => ({
    enabled: true,
    roomVisible: Boolean(document.querySelector('.pvp-wilderness-room')),
    editorVisible: Boolean(document.querySelector('.pvp-deck-editor-body')),
  });
}

import { CardDatabase } from '../core/CardDatabase.js';
import { CardInventoryStore } from '../core/CardInventoryStore.js';
import { RoomView } from './RoomView.js';
import { BattleView } from './BattleView.js';

const PATCH_FLAG = Symbol.for('clbwzzz.pvpWildernessRoomDiagnostics');

function fixtureRoom() {
  return {
    id: 17,
    name: '野外PVP测试房间',
    mode: 'pvp',
    size: '3v3',
    maxTeamSize: 3,
    mapId: '4',
    allowUnbalanced: false,
    status: 'waiting',
    members: [
      {
        userId: 1,
        nickname: '蓝方房主',
        level: 18,
        team: 'blue',
        ready: false,
        connected: true,
        isHost: true,
        selectedDeckNo: 1,
        joinOrder: 1,
      },
      {
        userId: 2,
        nickname: '红方玩家',
        level: 16,
        team: 'red',
        ready: true,
        connected: true,
        isHost: false,
        selectedDeckNo: 1,
        joinOrder: 2,
      },
    ],
    chat: [{ nickname: '红方玩家', text: '准备完成' }],
  };
}

function createData() {
  const db = new CardDatabase();
  const inventory = new CardInventoryStore(db);
  if (inventory.getUsedCount() === 0) inventory.grantAllCollectibleCards();
  return { db, inventory };
}

function socketStub(room) {
  const handlers = new Map();
  return {
    on(event, handler) {
      handlers.set(event, handler);
      return () => handlers.delete(event);
    },
    setDeck: async () => room,
    setReady: async (ready) => {
      room.members[1].ready = Boolean(ready);
      return room;
    },
    startGame: async () => room,
    switchTeam: async () => room,
    changeMap: async (mapId) => {
      room.mapId = String(mapId);
      return room;
    },
    setRule: async (value) => {
      room.allowUnbalanced = Boolean(value);
      return room;
    },
    kick: async () => room,
    sendChat: async () => ({}),
    sendPvpDeploy: async () => ({ ok: true }),
    leaveRoom: async () => null,
    disconnect() {},
    emitFixture(event, payload) {
      handlers.get(event)?.(payload);
    },
  };
}

function ensureFixtureRoot() {
  document.querySelector('#pvp-wilderness-fixture')?.remove();
  const root = document.createElement('div');
  root.id = 'pvp-wilderness-fixture';
  root.style.cssText = 'position:fixed;inset:0;z-index:10000;background:#102a18;';
  root.innerHTML = '<div id="lobby-room-inside"></div><div id="lobby-battle" class="hidden"></div>';
  document.body.append(root);
  return root;
}

export function installPvpWildernessRoomDiagnostics() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  window.__renderPvpWildernessRoomFixture = () => {
    window.__pvpFixtureBattle?.destroy?.();
    const { db, inventory } = createData();
    const room = fixtureRoom();
    const root = ensureFixtureRoot();
    const view = new RoomView(db, { cardInventory: inventory, onNavigate: () => {} });
    view.root = root;
    view.room = room;
    view.myTeam = 'blue';
    view.currentUserId = () => 1;
    view.socket = socketStub(room);
    view.notice = () => {};
    view.renderRoomInside();
    window.__pvpFixtureView = view;
    return window.__verifyPvpWildernessRoomFinal?.();
  };

  window.__renderPvpWildernessBattleFixture = async () => {
    const { db, inventory } = createData();
    const root = ensureFixtureRoot();
    root.innerHTML = '<div id="battle-fixture-root" style="position:absolute;inset:0"></div>';
    const target = root.querySelector('#battle-fixture-root');
    const room = fixtureRoom();
    const socket = socketStub(room);
    const deckSlots = inventory.getSlots()
      .map((slot, index) => (slot ? index : -1))
      .filter((index) => index >= 0)
      .slice(0, 10);
    const battle = new BattleView(db, {
      cardInventory: inventory,
      heroSkills: null,
      pvp: { roomId: room.id, team: 'blue', socket, deckSlots, mapId: room.mapId },
      onNavigate: () => {},
    });
    await battle.render(target);
    window.__pvpFixtureBattle = battle;
    window.__pvpFixtureSocket = socket;
    return {
      bridge: window.__verifyPvpBattleBridgeFinal?.(),
      enginePvp: battle.engine?.pvp === true,
      waveNumber: battle.engine?.waveNumber ?? null,
      deckCount: battle.engine?.deck?.length ?? 0,
      sharedSocket: battle.pvpSocket === socket,
    };
  };

  window.__destroyPvpWildernessFixture = () => {
    window.__pvpFixtureBattle?.destroy?.();
    window.__pvpFixtureBattle = null;
    window.__pvpFixtureSocket = null;
    if (window.__pvpFixtureView) {
      window.__pvpFixtureView.room = null;
      window.__pvpFixtureView.destroy?.();
    }
    window.__pvpFixtureView = null;
    document.querySelector('#pvp-wilderness-fixture')?.remove();
  };
}

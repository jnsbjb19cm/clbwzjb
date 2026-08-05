import { roomManager } from '../rooms/RoomManager.js';
import { PvpBattle } from '../battle/PvpBattle.js';

const STEP_SECONDS = 0.05;
const BROADCAST_SECONDS = 0.1;
const MAX_CATCHUP_SECONDS = 0.25;
const FINISHED_RETENTION_MS = 30_000;

// roomId -> { battle, timer, lastAt, accumulator, broadcastAccumulator, seq, cleanupTimer }
const authorityBattles = new Map();

function ackOk(ack, data = {}) {
  if (typeof ack === 'function') ack({ ok: true, ...data });
}

function ackError(ack, error) {
  if (typeof ack === 'function') {
    ack({ ok: false, message: error instanceof Error ? error.message : String(error) });
  }
}

function projectileSnapshot(projectile) {
  return {
    id: projectile.id,
    owner: projectile.owner,
    lane: projectile.lane,
    startCol: projectile.startCol,
    hitLane: projectile.hitLane,
    hitCol: projectile.hitCol,
    resolveCol: projectile.resolveCol,
    damage: projectile.damage,
    trajectory: projectile.trajectory,
    color: projectile.color,
    targetUid: projectile.targetUid,
    targetBase: projectile.targetBase,
    sourceUid: projectile.sourceUid,
    sourceRes: projectile.sourceRes,
    icon: projectile.icon,
    progress: projectile.progress,
    flightT: projectile.flightT,
    x: projectile.x,
    y: projectile.y,
    arcOffset: projectile.arcOffset,
    attackerCol: projectile.attackerCol,
    attackerLane: projectile.attackerLane,
    visualOnly: projectile.visualOnly,
    pierce: projectile.pierce,
    launched: projectile.launched,
    done: projectile.done,
  };
}

function unitSnapshot(battle, unit) {
  const base = battle.publicUnit(unit);
  const time = battle.engine.time;
  let state = base.state;
  if (unit.attackingBase || (unit._attackAnimUntil && time < unit._attackAnimUntil)) {
    state = 'attacking';
  } else if (unit._jumpUntil && time < unit._jumpUntil) {
    state = 'jump';
  }
  return {
    ...base,
    state,
    attackingBase: Boolean(unit.attackingBase),
  };
}

function buildSnapshot(entry) {
  const battle = entry.battle;
  const engine = battle.engine;
  const basic = battle.snapshot();
  entry.seq += 1;
  return {
    ...basic,
    protocol: 'server-authoritative-v2',
    seq: entry.seq,
    serverNow: Date.now(),
    heroMaxHp: {
      blue: Math.round(engine.heroMaxHp),
      red: Math.round(engine.enemyHeroMaxHp),
    },
    units: engine.units.filter((unit) => unit.alive).map((unit) => unitSnapshot(battle, unit)),
    projectiles: engine.projectiles.filter((projectile) => !projectile.done).map(projectileSnapshot),
  };
}

function stopAuthorityBattle(roomId) {
  const entry = authorityBattles.get(Number(roomId));
  if (!entry) return;
  clearInterval(entry.timer);
  if (entry.cleanupTimer) clearTimeout(entry.cleanupTimer);
  authorityBattles.delete(Number(roomId));
}

function scheduleFinishedCleanup(roomId, entry) {
  if (entry.cleanupTimer) return;
  entry.cleanupTimer = setTimeout(() => stopAuthorityBattle(roomId), FINISHED_RETENTION_MS);
}

function ensureAuthorityBattle(roomId, io) {
  const numericRoomId = Number(roomId);
  const existing = authorityBattles.get(numericRoomId);
  if (existing) return existing;

  const teams = roomManager.getTeams(numericRoomId);
  if (!teams?.room || teams.room.mode !== 'pvp') throw new Error('PVP房间不存在');
  if (!['starting', 'battling'].includes(teams.room.status)) throw new Error('PVP战斗尚未开始');
  teams.room.status = 'battling';

  const entry = {
    battle: new PvpBattle({
      roomId: numericRoomId,
      teamBlue: teams.teamBlue,
      teamRed: teams.teamRed,
      db: globalThis.__clbwzPvpCardDb,
    }),
    timer: null,
    lastAt: Date.now(),
    accumulator: 0,
    broadcastAccumulator: 0,
    seq: 0,
    cleanupTimer: null,
  };

  // registerSocketHandlers 暴露的卡库不可直接访问；PvpBattle 构造前在下方补齐。
  if (!entry.battle.db) throw new Error('PVP卡牌数据库未初始化');

  entry.timer = setInterval(() => {
    const room = roomManager.getRoom(numericRoomId);
    if (!room) {
      stopAuthorityBattle(numericRoomId);
      return;
    }

    const now = Date.now();
    const elapsed = Math.min(MAX_CATCHUP_SECONDS, Math.max(0, (now - entry.lastAt) / 1000));
    entry.lastAt = now;
    entry.accumulator += elapsed;
    entry.broadcastAccumulator += elapsed;

    while (entry.accumulator >= STEP_SECONDS) {
      entry.battle.tick(STEP_SECONDS);
      entry.accumulator -= STEP_SECONDS;
    }

    if (entry.broadcastAccumulator >= BROADCAST_SECONDS || entry.battle.status !== 'playing') {
      entry.broadcastAccumulator = 0;
      const snapshot = buildSnapshot(entry);
      io.to(`room:${numericRoomId}`).emit('pvp:authority:snapshot', snapshot);
      if (entry.battle.status !== 'playing') {
        io.to(`room:${numericRoomId}`).emit('pvp:authority:finished', snapshot);
        scheduleFinishedCleanup(numericRoomId, entry);
      }
    }
  }, STEP_SECONDS * 1000);

  authorityBattles.set(numericRoomId, entry);
  return entry;
}

/**
 * 注册在普通房间 Socket 处理器之后。
 * 认证中间件和 socket.user 均由 registerSocketHandlers 负责。
 */
export function registerPvpAuthorityHandlers(io, { cardDb }) {
  globalThis.__clbwzPvpCardDb = cardDb;

  io.on('connection', (socket) => {
    socket.on('pvp:authority:join', (_payload = {}, ack) => {
      try {
        const room = roomManager.getRoomByUser(socket.user?.id);
        if (!room) throw new Error('你不在房间中');
        const entry = ensureAuthorityBattle(room.id, io);
        const snapshot = buildSnapshot(entry);
        socket.emit('pvp:authority:snapshot', snapshot);
        ackOk(ack, {
          snapshot,
          team: entry.battle.teamOf(socket.user.id),
          protocol: 'server-authoritative-v2',
        });
      } catch (error) {
        ackError(ack, error);
      }
    });

    socket.on('pvp:authority:deploy', (payload = {}, ack) => {
      try {
        const room = roomManager.getRoomByUser(socket.user?.id);
        if (!room) throw new Error('你不在房间中');
        const entry = ensureAuthorityBattle(room.id, io);
        entry.battle.deploy(socket.user.id, payload);
        const snapshot = buildSnapshot(entry);
        io.to(`room:${room.id}`).emit('pvp:authority:snapshot', snapshot);
        ackOk(ack, { snapshot });
      } catch (error) {
        ackError(ack, error);
      }
    });
  });
}

export function stopAllPvpAuthorityBattles() {
  for (const roomId of authorityBattles.keys()) stopAuthorityBattle(roomId);
}

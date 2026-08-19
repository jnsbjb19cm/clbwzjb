import { roomManager } from '../rooms/RoomManager.js';
import { CoopBossBattle } from '../battle/CoopBossBattle.js';
import { PvpBattle } from '../battle/PvpBattle.js';
import { unitAnimPlayer } from '../../src/battle/UnitAnimPlayer.js';

// 战斗模拟约60Hz，网络全量快照仍20Hz。
// projectile 创建后另外即时发送一次轻量 launch 事件，避免画面必须再等下一份50ms快照；
// 伤害、碰撞、死亡、资源和胜负仍只由服务端权威模拟推进。
const STEP_SECONDS = 0.0166666667;
const BROADCAST_SECONDS = 0.05;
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
    attackPattern: projectile.attackPattern,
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

/**
 * 在一次权威模拟 tick 结束后，把“本 tick 刚创建”的 projectile 立即发给已连接玩家。
 * 这是纯视觉首发提示：后续位置校正和最终命中仍来自服务端 authority snapshot / impact。
 */
export function emitNewProjectileLaunchEvents(io, room, entry) {
  if (!io || !room || !entry?.battle?.engine) return 0;
  entry.launchedProjectileIds ??= new Set();
  const engine = entry.battle.engine;
  let launched = 0;

  for (const projectile of engine.projectiles ?? []) {
    if (!projectile || projectile.done) continue;
    const id = Number(projectile.id);
    if (!Number.isFinite(id) || entry.launchedProjectileIds.has(id)) continue;
    entry.launchedProjectileIds.add(id);
    launched += 1;

    const payload = {
      t: Number(engine.time) || 0,
      serverNow: Date.now(),
      projectile: projectileSnapshot(projectile),
    };
    for (const member of room.members?.values?.() ?? []) {
      if (!member?.socketId) continue;
      io.to(member.socketId).emit('pvp:authority:projectile-spawn', payload);
    }
  }
  return launched;
}

function impactSnapshot(entry, impact) {
  if (!impact.__authorityImpactId) {
    entry.impactSeq = (Number(entry.impactSeq) || 0) + 1;
    impact.__authorityImpactId = entry.impactSeq;
  }
  return {
    id: impact.__authorityImpactId,
    lane: Number(impact.lane),
    col: Number(impact.col),
    amount: Number(impact.amount) || 0,
    res: impact.res != null ? String(impact.res) : null,
    t: Number(impact.t) || 0,
    life: Number(impact.life) || 0,
  };
}

function activeAnimationStart(battle, unit, state, animUntil) {
  const time = Number(battle?.engine?.time) || 0;
  if (state === 'attacking' && Number.isFinite(Number(unit?._attackAnimStartedAt))) {
    return Number(unit._attackAnimStartedAt);
  }
  if (state === 'jump' && Number.isFinite(Number(unit?._jumpStart))) {
    return Number(unit._jumpStart);
  }
  if (unit?._forcedAnimState === state) {
    if (Number.isFinite(Number(unit._forcedAnimStartedAt))) return Number(unit._forcedAnimStartedAt);
    const duration = Math.max(0.001, unitAnimPlayer.resolveAnimationDuration(unit, state, 0.45));
    if (animUntil > 0) return Math.max(0, animUntil - duration);
  }
  return time;
}

function unitSnapshot(battle, unit) {
  const base = battle.publicUnit(unit);
  const time = battle.engine.time;
  let state = base.animState || base.state;
  if (unit.attackingBase || (unit._attackAnimUntil && time < unit._attackAnimUntil)) {
    state = 'attacking';
  } else if (unit._jumpUntil && time < unit._jumpUntil) {
    state = 'jump';
  }
  const animUntil = Number(base.animUntil)
    || Math.max(
      Number(unit._attackAnimUntil) || 0,
      Number(unit._jumpUntil) || 0,
      Number(unit._forcedAnimUntil) || 0,
      Number(unit.stunnedUntil) || 0,
      Number(unit.frozenUntil) || 0,
    );
  return {
    ...base,
    state,
    animState: base.animState || state,
    animUntil,
    animStartedAt: activeAnimationStart(battle, unit, base.animState || state, animUntil),
    // 客户端只用这个时间做“视觉预测”。伤害/碰撞/死亡/资源/胜负仍由本服务端推进。
    attackReadyAt: Number(time) + Math.max(0, Number(unit.atkTimer) || 0),
    firstContactStun: Boolean(unit._firstContactStun),
    attackingBase: Boolean(unit.attackingBase),
  };
}

function buildSnapshot(entry, userId, seq = ++entry.seq) {
  const battle = entry.battle;
  const engine = battle.engine;
  const basic = battle.snapshot();
  const decoratedUnits = new Map((basic.units ?? []).map((unit) => [Number(unit.uid), unit]));
  const team = battle.teamOf(userId);
  const resources = battle.publicResources(userId);
  const skill = battle.publicSkillState(userId);
  return {
    ...basic,
    protocol: battle.mode === 'boss' ? 'server-authoritative-boss-v1' : 'server-authoritative-v4',
    seq,
    serverNow: Date.now(),
    viewerUserId: Number(userId),
    viewerTeam: team,
    resources,
    skill,
    energy: {
      blue: team === 'blue' ? resources.sun : 0,
      red: team === 'red' ? resources.sun : 0,
    },
    heroMaxHp: {
      blue: Math.round(engine.heroMaxHp),
      red: Math.round(engine.enemyHeroMaxHp),
    },
    units: engine.units
      .filter((unit) => unit.alive)
      .map((unit) => ({
        ...(decoratedUnits.get(Number(unit.uid)) ?? {}),
        ...unitSnapshot(battle, unit),
      })),
    projectiles: engine.projectiles.filter((projectile) => !projectile.done).map(projectileSnapshot),
    // 命中是瞬时事件，不能靠“上一包有 projectile、下一包没了”让客户端猜。
    // 直接序列化服务端 BattleEngine 已生成的 impactFx，并给对象分配稳定事件 ID。
    impactEvents: (engine.impactFx ?? []).map((impact) => impactSnapshot(entry, impact)),
  };
}

function emitPersonalized(io, room, entry, eventName) {
  const seq = ++entry.seq;
  for (const member of room.members.values()) {
    if (!member.socketId) continue;
    io.to(member.socketId).emit(eventName, buildSnapshot(entry, member.userId, seq));
  }
}

function broadcastSnapshots(io, room, entry) {
  emitPersonalized(io, room, entry, 'pvp:authority:snapshot');
}

function broadcastFinished(io, room, entry) {
  emitPersonalized(io, room, entry, 'pvp:authority:finished');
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

function createBattle(teams, cardDb) {
  const { room } = teams;
  if (room.mode === 'boss') {
    return new CoopBossBattle({
      roomId: room.id,
      members: [...room.members.values()].map((member) => ({
        userId: member.userId,
        nickname: member.nickname,
      })),
      db: cardDb,
      bossId: room.bossId,
      difficulty: room.difficulty,
    });
  }
  return new PvpBattle({
    roomId: room.id,
    teamBlue: teams.teamBlue,
    teamRed: teams.teamRed,
    db: cardDb,
  });
}

function ensureAuthorityBattle(roomId, io, cardDb) {
  const numericRoomId = Number(roomId);
  const existing = authorityBattles.get(numericRoomId);
  if (existing) return existing;

  const teams = roomManager.getTeams(numericRoomId);
  if (!teams?.room || !['pvp', 'boss'].includes(teams.room.mode)) {
    throw new Error('权威战斗房间不存在');
  }
  if (!['starting', 'battling'].includes(teams.room.status)) {
    throw new Error('战斗尚未开始');
  }
  teams.room.status = 'battling';

  const entry = {
    battle: createBattle(teams, cardDb),
    timer: null,
    lastAt: Date.now(),
    accumulator: 0,
    broadcastAccumulator: 0,
    seq: 0,
    impactSeq: 0,
    launchedProjectileIds: new Set(),
    cleanupTimer: null,
  };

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
      // 新 projectile 不再等到下一份20Hz全量快照才第一次出现在客户端。
      emitNewProjectileLaunchEvents(io, room, entry);
      entry.accumulator -= STEP_SECONDS;
    }

    if (entry.broadcastAccumulator >= BROADCAST_SECONDS || entry.battle.status !== 'playing') {
      entry.broadcastAccumulator = 0;
      broadcastSnapshots(io, room, entry);
      if (entry.battle.status !== 'playing') {
        broadcastFinished(io, room, entry);
        scheduleFinishedCleanup(numericRoomId, entry);
      }
    }
  }, STEP_SECONDS * 1000);

  authorityBattles.set(numericRoomId, entry);
  return entry;
}

function currentRoomAndBattle(socket, io, cardDb) {
  const room = roomManager.getRoomByUser(socket.user?.id);
  if (!room) throw new Error('你不在房间中');
  return {
    room,
    entry: ensureAuthorityBattle(room.id, io, cardDb),
  };
}

/**
 * PVP 与多人 BOSS 共用同一套权威 Socket 协议。
 * 客户端可以预测动画表现，但伤害、治疗、移动、技能、资源和胜负都由服务器推进。
 */
export function registerPvpAuthorityHandlers(io, { cardDb }) {
  io.on('connection', (socket) => {
    socket.on('pvp:authority:join', (payload = {}, ack) => {
      try {
        const { entry } = currentRoomAndBattle(socket, io, cardDb);
        if (Array.isArray(payload.loadout)) {
          entry.battle.setSkillLoadout(socket.user.id, payload.loadout, payload.maxMp);
        }
        const snapshot = buildSnapshot(entry, socket.user.id);
        socket.emit('pvp:authority:snapshot', snapshot);
        ackOk(ack, {
          snapshot,
          userId: Number(socket.user.id),
          team: entry.battle.teamOf(socket.user.id),
          protocol: snapshot.protocol,
        });
      } catch (error) {
        ackError(ack, error);
      }
    });

    socket.on('pvp:authority:set-loadout', (payload = {}, ack) => {
      try {
        const { room, entry } = currentRoomAndBattle(socket, io, cardDb);
        const skill = entry.battle.setSkillLoadout(
          socket.user.id,
          payload.loadout,
          payload.maxMp,
        );
        broadcastSnapshots(io, room, entry);
        ackOk(ack, {
          skill,
          snapshot: buildSnapshot(entry, socket.user.id),
        });
      } catch (error) {
        ackError(ack, error);
      }
    });

    socket.on('pvp:authority:deploy', (payload = {}, ack) => {
      try {
        const { room, entry } = currentRoomAndBattle(socket, io, cardDb);
        const result = entry.battle.deploy(socket.user.id, payload);
        broadcastSnapshots(io, room, entry);
        ackOk(ack, {
          result,
          snapshot: buildSnapshot(entry, socket.user.id),
        });
      } catch (error) {
        ackError(ack, error);
      }
    });

    socket.on('pvp:authority:cast-skill', (payload = {}, ack) => {
      try {
        const { room, entry } = currentRoomAndBattle(socket, io, cardDb);
        const result = entry.battle.castSkill(socket.user.id, payload);
        io.to(`room:${room.id}`).emit('pvp:authority:skill-cast', result);
        broadcastSnapshots(io, room, entry);
        ackOk(ack, {
          result,
          snapshot: buildSnapshot(entry, socket.user.id),
        });
      } catch (error) {
        ackError(ack, error);
      }
    });
  });
}

export function stopAllPvpAuthorityBattles() {
  for (const roomId of authorityBattles.keys()) stopAuthorityBattle(roomId);
}
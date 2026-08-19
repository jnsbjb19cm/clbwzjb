import assert from 'node:assert/strict';
import {
  emitNewProjectileLaunchEvents,
  emitRemovedProjectileEvents,
} from '../server/socket/registerPvpAuthorityHandlers.js';

const sent = [];
const io = {
  to(socketId) {
    return {
      emit(eventName, payload) {
        sent.push({ socketId, eventName, payload });
      },
    };
  },
};

const room = {
  members: new Map([
    [1, { userId: 1, socketId: 'blue-socket' }],
    [2, { userId: 2, socketId: 'red-socket' }],
  ]),
};

const projectile = {
  id: 9001,
  owner: 'player',
  lane: 2,
  startCol: 2,
  hitLane: 2,
  hitCol: 8.25,
  resolveCol: 8.25,
  flightStartCol: 2,
  flightStartLane: 2,
  flightEndCol: 8,
  flightEndLane: 2,
  _arcHeight: 0,
  damage: 10,
  trajectory: 'straight',
  color: '#fff',
  targetUid: null,
  targetBase: 'enemy',
  sourceUid: 7001,
  sourceRes: 1,
  icon: null,
  progress: 0.03,
  flightT: 0.016,
  x: 2.1,
  y: 2,
  arcOffset: 0,
  attackerCol: 2,
  attackerLane: 2,
  visualOnly: false,
  pierce: false,
  launched: true,
  done: false,
  _flightElapsed: 0.016,
  _flightDuration: 1,
};

const entry = {
  launchedProjectileIds: new Set(),
  despawnedProjectileIds: new Set(),
  battle: {
    engine: {
      time: 12.016,
      projectiles: [projectile],
    },
  },
};

const firstCount = emitNewProjectileLaunchEvents(io, room, entry);
assert.equal(firstCount, 1, '一次模拟 tick 中的新 projectile 应产生一个 launch 事件');
assert.equal(sent.length, 2, '新 projectile 应立即发给房间内两个已连接玩家');
assert.ok(sent.every((item) => item.eventName === 'pvp:authority:projectile-spawn'));
assert.ok(sent.every((item) => Number(item.payload?.projectile?.id) === projectile.id));
assert.ok(sent.every((item) => Math.abs(Number(item.payload?.t) - 12.016) < 1e-9));
for (const item of sent) {
  const payload = item.payload;
  assert.ok(Number.isFinite(Number(payload.serverTimeMs)), 'launch 必须携带服务器单调时间');
  assert.ok(Number.isFinite(Number(payload.launchServerTimeMs)), 'launch 必须携带发射服务器时间');
  assert.ok(Number.isFinite(Number(payload.endServerTimeMs)), 'launch 必须携带结束服务器时间');
  assert.ok(Number(payload.endServerTimeMs) > Number(payload.launchServerTimeMs));
  assert.ok(Math.abs(Number(payload.durationMs) - 1000) < 0.01, '轨迹时长必须来自权威 projectile');
  assert.equal(Number(payload.projectile.flightStartCol), 2);
  assert.equal(Number(payload.projectile.flightEndCol), 8);
  assert.notEqual(
    Number(payload.projectile.flightEndCol),
    Number(payload.projectile.hitCol),
    '视觉轨迹终点必须与后续可变 hitCol 分离，不能重新追踪目标',
  );
}

sent.length = 0;
const duplicateCount = emitNewProjectileLaunchEvents(io, room, entry);
assert.equal(duplicateCount, 0, '同一 projectile 后续模拟 tick 不得重复发送 launch 事件');
assert.equal(sent.length, 0);

const second = {
  ...projectile,
  id: 9002,
  x: 2.2,
  flightT: 0.032,
  _flightElapsed: 0.032,
  __authorityLaunchServerTimeMs: undefined,
  __authorityEndServerTimeMs: undefined,
  __authorityDurationMs: undefined,
};
entry.battle.engine.projectiles.push(second);
sent.length = 0;
const secondCount = emitNewProjectileLaunchEvents(io, room, entry);
assert.equal(secondCount, 1, '第二个新 projectile 应独立发送一次 launch 事件');
assert.deepEqual(
  [...new Set(sent.map((item) => Number(item.payload?.projectile?.id)))],
  [9002],
);

const beforeRemoval = new Map([[9002, second]]);
entry.battle.engine.projectiles = [projectile];
sent.length = 0;
const removedCount = emitRemovedProjectileEvents(io, room, entry, beforeRemoval);
assert.equal(removedCount, 1, '权威 projectile 消失应产生一次即时 despawn');
assert.equal(sent.length, 2, 'despawn 应立即送达房间内两个客户端');
assert.ok(sent.every((item) => item.eventName === 'pvp:authority:projectile-despawn'));
assert.ok(sent.every((item) => Number(item.payload?.id) === 9002));
assert.ok(sent.every((item) => Number.isFinite(Number(item.payload?.serverTimeMs))));

sent.length = 0;
assert.equal(
  emitRemovedProjectileEvents(io, room, entry, beforeRemoval),
  0,
  '同一 projectile 的 despawn 不得重复发送',
);
assert.equal(sent.length, 0);

const done = { ...projectile, id: 9003, done: true };
entry.battle.engine.projectiles.push(done);
sent.length = 0;
assert.equal(emitNewProjectileLaunchEvents(io, room, entry), 0, '已完成 projectile 不应再发 launch 事件');
assert.equal(sent.length, 0);

const notLaunched = { ...projectile, id: 9004, launched: false, done: false };
entry.battle.engine.projectiles.push(notLaunched);
sent.length = 0;
assert.equal(
  emitNewProjectileLaunchEvents(io, room, entry),
  0,
  '攻击动画 release 之前不得提前发送 projectile launch',
);
assert.equal(sent.length, 0);

console.log('Authority projectile server-timeline protocol verification passed.');

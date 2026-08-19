import assert from 'node:assert/strict';
import { emitNewProjectileLaunchEvents } from '../server/socket/registerPvpAuthorityHandlers.js';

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
  hitCol: 8,
  resolveCol: 8,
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
};

const entry = {
  launchedProjectileIds: new Set(),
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

sent.length = 0;
const duplicateCount = emitNewProjectileLaunchEvents(io, room, entry);
assert.equal(duplicateCount, 0, '同一 projectile 后续模拟 tick 不得重复发送 launch 事件');
assert.equal(sent.length, 0, '重复 tick 不得再次发同一个 projectile-spawn');

const second = { ...projectile, id: 9002, x: 2.2, flightT: 0.032 };
entry.battle.engine.projectiles.push(second);
sent.length = 0;
const secondCount = emitNewProjectileLaunchEvents(io, room, entry);
assert.equal(secondCount, 1, '第二个新 projectile 应独立发送一次 launch 事件');
assert.deepEqual(
  [...new Set(sent.map((item) => Number(item.payload?.projectile?.id)))],
  [9002],
  '只能发送本 tick 新出现的 projectile',
);

const done = { ...projectile, id: 9003, done: true };
entry.battle.engine.projectiles.push(done);
sent.length = 0;
assert.equal(emitNewProjectileLaunchEvents(io, room, entry), 0, '已完成 projectile 不应再发 launch 事件');
assert.equal(sent.length, 0);

console.log('Immediate authority projectile spawn-event protocol verification passed.');
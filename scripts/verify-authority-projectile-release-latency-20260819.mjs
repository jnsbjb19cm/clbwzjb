import assert from 'node:assert/strict';
import fs from 'node:fs';

const sourceUrl = new URL('../server/socket/registerPvpAuthorityHandlers.js', import.meta.url);
const source = fs.readFileSync(sourceUrl, 'utf8');

function readSeconds(name) {
  const match = source.match(new RegExp(`const\\s+${name}\\s*=\\s*([0-9.]+)\\s*;`));
  assert.ok(match, `找不到 ${name}，无法验证服务端权威战斗时序`);
  return Number(match[1]);
}

const simulationStep = readSeconds('STEP_SECONDS');
const broadcastStep = readSeconds('BROADCAST_SECONDS');

assert.ok(
  simulationStep <= (1 / 60) + 0.0002,
  `权威战斗模拟步长仍为 ${(simulationStep * 1000).toFixed(2)}ms；projectile 创建可能等待过久`,
);
assert.ok(
  broadcastStep >= (1 / 30) - 0.0003 && broadcastStep <= (1 / 30) + 0.0003,
  `世界状态广播应约30Hz，当前 ${(1 / broadcastStep).toFixed(1)}Hz`,
);
assert.notEqual(
  Math.round(1 / broadcastStep),
  20,
  'projectile/世界状态不得继续沿用旧20Hz广播节奏',
);
assert.match(
  source,
  /setInterval\([\s\S]*STEP_SECONDS\s*\*\s*1000\)/,
  '生产权威循环必须实际使用 STEP_SECONDS 驱动模拟',
);
assert.match(source, /pvp:authority:clock-sync/, '必须提供单调服务器时间同步通道');
assert.match(source, /launchServerTimeMs/, 'projectile launch 必须携带服务器发射时间');
assert.match(source, /endServerTimeMs/, 'projectile launch 必须携带服务器结束时间');
assert.match(source, /pvp:authority:projectile-despawn/, 'projectile 命中/消失必须即时通知客户端');

console.log('Authority projectile timeline cadence verification passed:', {
  simulationHz: Math.round(1 / simulationStep),
  worldSnapshotHz: Math.round(1 / broadcastStep),
  projectileVisualMode: 'server-time-contract',
});

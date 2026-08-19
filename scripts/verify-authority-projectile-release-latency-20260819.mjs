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

// 用户反馈“子弹仍有延迟”。视觉插值只能处理 projectile 已经从服务器出现之后的连续性；
// 如果权威模拟本身仍只按 50ms 推进，攻击出手帧 / projectile 创建就可能先等待完整一个 20Hz tick。
// 将模拟提升到约 60Hz，同时保持 snapshot 20Hz，可缩短创建等待而不把伤害权威交给客户端。
assert.ok(
  simulationStep <= (1 / 60) + 0.0002,
  `权威战斗模拟步长仍为 ${(simulationStep * 1000).toFixed(2)}ms；projectile 创建可能先等待一整个 tick`,
);
assert.ok(
  broadcastStep >= 0.049 && broadcastStep <= 0.051,
  `快照广播应继续保持约20Hz(50ms)，当前 ${(broadcastStep * 1000).toFixed(2)}ms`,
);
assert.match(
  source,
  /setInterval\([\s\S]*STEP_SECONDS\s*\*\s*1000\)/,
  '生产权威循环必须实际使用 STEP_SECONDS 驱动模拟',
);

console.log('Authority projectile release cadence verification passed:', {
  simulationHz: Math.round(1 / simulationStep),
  broadcastHz: Math.round(1 / broadcastStep),
  maxSimulationQuantizationMs: Math.round(simulationStep * 1000 * 100) / 100,
});

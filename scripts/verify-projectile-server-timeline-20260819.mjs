import assert from 'node:assert/strict';
import {
  calculateClockSample,
  chooseClockEstimate,
  projectileTimelineState,
} from '../src/ui/PvpServerTimeline20260819.js';

const sample = calculateClockSample({
  clientSendMs: 1000,
  serverReceiveMs: 51040,
  serverSendMs: 51042,
  clientReceiveMs: 1082,
});
assert.ok(sample, '四时间戳样本必须可计算');
assert.ok(Math.abs(sample.offsetMs - 50_000) < 1e-9, 'clock offset 应恢复服务器与客户端的50s偏移');
assert.ok(Math.abs(sample.rttMs - 80) < 1e-9, 'RTT 应扣除服务器处理时间');

const estimate = chooseClockEstimate([
  { offsetMs: 50_009, rttMs: 160 },
  { offsetMs: 50_001, rttMs: 42 },
  { offsetMs: 49_999, rttMs: 44 },
  { offsetMs: 50_000, rttMs: 40 },
  { offsetMs: 49_980, rttMs: 220 },
]);
assert.ok(estimate, '多次时钟样本必须产生估计');
assert.equal(estimate.offsetMs, 50_000, '应优先低RTT样本并取稳健中值');

function makeProjectile() {
  return {
    trajectory: 'straight',
    flightStartCol: 2,
    flightStartLane: 2,
    flightEndCol: 8,
    flightEndLane: 2,
    __serverTimelineProjectile: true,
    __serverTimelineLaunchMs: 50_000,
    __serverTimelineEndMs: 51_000,
    __serverTimelineLastProgress: 0,
    _arcHeight: 0,
  };
}

function sampleAt(projectile, serverNowMs) {
  const state = projectileTimelineState(projectile, serverNowMs);
  assert.ok(state, 'timeline state 必须存在');
  projectile.__serverTimelineLastProgress = state.progress;
  return state;
}

const client30 = makeProjectile();
for (let t = 50_000; t < 50_500; t += 1000 / 30) sampleAt(client30, t);
const at500ms30 = sampleAt(client30, 50_500);

const client144 = makeProjectile();
for (let t = 50_000; t < 50_500; t += 1000 / 144) sampleAt(client144, t);
const at500ms144 = sampleAt(client144, 50_500);

assert.ok(Math.abs(at500ms30.x - 5) < 1e-9, '30FPS客户端在服务器T+500ms应位于中点');
assert.ok(Math.abs(at500ms144.x - 5) < 1e-9, '144FPS客户端在服务器T+500ms应位于同一中点');
assert.ok(
  Math.abs(at500ms30.x - at500ms144.x) < 1e-9,
  '客户端delta/FPS只能改变采样密度，不能改变相同服务器时刻的projectile位置',
);

const delayed = makeProjectile();
const after240ms = sampleAt(delayed, 50_240);
assert.ok(
  Math.abs(after240ms.x - 3.44) < 1e-9,
  'launch包晚到240ms时应直接进入服务器时间轴T+240ms相位，而不是从枪口重跑',
);

const monotonic = makeProjectile();
const forward = [50_100, 50_250, 50_400, 50_550, 50_700].map((t) => sampleAt(monotonic, t).x);
assert.ok(forward.every((x, index) => index === 0 || x >= forward[index - 1]), '服务器时间轴视觉必须单调前进');

// 即使后来误给到较老的服务器时间，已显示进度也不允许回弹。
const beforeOldTime = sampleAt(monotonic, 50_760);
const afterOldTime = sampleAt(monotonic, 50_620);
assert.ok(afterOldTime.x >= beforeOldTime.x, '旧时间/迟包不得让已经显示的projectile回退');

console.log('Projectile server timeline verification passed:', {
  clockOffsetMs: estimate.offsetMs,
  xAt500ms30fps: at500ms30.x,
  xAt500ms144fps: at500ms144.x,
  delayed240msX: after240ms.x,
});

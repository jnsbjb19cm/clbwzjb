import { BattleRenderer } from '../battle/BattleRenderer.js';

const PATCH_FLAG = Symbol.for('clbwzzz.pvpProjectileContinuity20260819');
const EXTRAPOLATE_SEC = 0.12;

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function isLaunchOwnedProjectile(projectile) {
  return projectile?.launched !== false
    && projectile?.done !== true
    && (projectile?.trajectory === 'straight' || projectile?.trajectory === 'parabola')
    && Number.isFinite(Number(projectile?.__authorityReceivedAt));
}

function seedAuthorityVelocity(projectile) {
  let vx = finite(projectile.__authorityVx);
  let vy = finite(projectile.__authorityVy);

  // 首个20Hz快照没有“前一包”可做差分，但 Projectile 在创建时已经根据
  // 发射起点/落点解出了固定飞行速度。直接复用这份视觉速度，避免首包后冻结50ms。
  if (Math.abs(vx) < 1e-6) vx = finite(projectile._flightVx);
  if (Math.abs(vy) < 1e-6) vy = finite(projectile._flightVy);
  projectile.__authorityVx = vx;
  projectile.__authorityVy = vy;
  return { vx, vy };
}

function keepCrossFrameVisualX(projectile, currentX, predictedX, direction) {
  // AuthoritySync 会在 renderer 之前做一次平滑校正。若第一份20Hz快照落后于
  // 已经通过 projectile-spawn + RAF 预测画出去的位置，currentX 在进入本函数前
  // 就可能已经被拉回。必须额外记住“上一绘制帧真正允许到达的最远X”，不能只
  // 比较本帧 currentX/predictedX，否则会出现用户看到的短促回弹。
  const previousVisualX = Number.isFinite(Number(projectile.__continuityVisualX))
    ? Number(projectile.__continuityVisualX)
    : currentX;

  let nextX;
  if (direction > 0) nextX = Math.max(previousVisualX, currentX, predictedX);
  else if (direction < 0) nextX = Math.min(previousVisualX, currentX, predictedX);
  else nextX = predictedX;

  projectile.__continuityVisualX = nextX;
  return nextX;
}

function predictProjectile(projectile, now) {
  if (!isLaunchOwnedProjectile(projectile)) return;

  const { vx, vy } = seedAuthorityVelocity(projectile);
  const receivedAt = finite(projectile.__authorityReceivedAt, now);
  const age = Math.min(EXTRAPOLATE_SEC, Math.max(0, (now - receivedAt) / 1000));
  const baseX = finite(projectile.__authorityTargetX, projectile.x);
  const baseY = finite(projectile.__authorityTargetY, projectile.y);
  let predictedX = baseX + vx * age;
  const predictedY = baseY + vy * age;

  const startX = finite(projectile.flightStartCol, finite(projectile.startCol, projectile.x));
  const endX = finite(projectile.flightEndCol, finite(projectile.hitCol, predictedX));
  const direction = Math.sign(endX - startX) || Math.sign(vx);
  if (direction > 0) predictedX = Math.min(predictedX, endX);
  else if (direction < 0) predictedX = Math.max(predictedX, endX);

  // 服务端快照仍是权威状态；客户端只保护已经展示给玩家的视觉轨迹不倒退。
  // 这里保存跨绘制帧的单调X，所以即使 AuthoritySync 在本帧开始时先把 x 往旧
  // snapshot 拉回，renderer 也会恢复到上一帧已经显示过的最远位置，而不是回弹。
  const currentX = finite(projectile.x, predictedX);
  projectile.x = keepCrossFrameVisualX(projectile, currentX, predictedX, direction);
  projectile.y = predictedY;

  const distance = endX - startX;
  if (Math.abs(distance) > 1e-6) {
    const visualProgress = Math.max(0, Math.min(1, (projectile.x - startX) / distance));
    projectile.__continuityProgress = Math.max(
      finite(projectile.__continuityProgress),
      finite(projectile.progress),
      visualProgress,
    );
    projectile.progress = projectile.__continuityProgress;
  }

  const lastDrawAt = finite(projectile.__continuityLastDrawAt, now);
  const drawDt = Math.max(0, Math.min(0.05, (now - lastDrawAt) / 1000));
  projectile.__continuityLastDrawAt = now;
  projectile.__continuityFlightT = Math.max(
    finite(projectile.__continuityFlightT),
    finite(projectile.flightT),
  ) + drawDt;
  projectile.flightT = projectile.__continuityFlightT;
}

export function installPvpProjectileContinuity20260819() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousDrawProjectiles = BattleRenderer.prototype.drawProjectiles;
  BattleRenderer.prototype.drawProjectiles = function drawAuthorityProjectilesContinuously(ctx, engine) {
    const now = performance.now();
    for (const projectile of engine?.projectiles ?? []) predictProjectile(projectile, now);
    return previousDrawProjectiles.call(this, ctx, engine);
  };

  globalThis.__verifyPvpProjectileContinuity20260819 = () => ({
    enabled: true,
    extrapolateSec: EXTRAPOLATE_SEC,
    firstSnapshotUsesLaunchVelocity: true,
    snapshotsCannotPullNormalProjectileBackward: true,
    crossFrameVisualXIsMonotonic: true,
    serverDamageRemainsAuthoritative: true,
  });
}

export function schedulePvpProjectileContinuity20260819() {
  // 其他 projectile renderer 补丁也可能在启动期排 microtask；排在 main 最后，
  // 确保这里只包裹最终 renderer，而不是随后又被旧 drawProjectiles 覆盖。
  queueMicrotask(() => installPvpProjectileContinuity20260819());
}

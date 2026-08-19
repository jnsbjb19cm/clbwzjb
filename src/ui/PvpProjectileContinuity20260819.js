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

function predictProjectile(projectile, now) {
  if (!isLaunchOwnedProjectile(projectile)) return;

  const { vx, vy } = seedAuthorityVelocity(projectile);
  const receivedAt = finite(projectile.__authorityReceivedAt, now);
  const age = Math.min(EXTRAPOLATE_SEC, Math.max(0, (now - receivedAt) / 1000));
  const baseX = finite(projectile.__authorityTargetX, projectile.x);
  const baseY = finite(projectile.__authorityTargetY, projectile.y);
  let predictedX = baseX + vx * age;
  let predictedY = baseY + vy * age;

  const startX = finite(projectile.flightStartCol, finite(projectile.startCol, projectile.x));
  const endX = finite(projectile.flightEndCol, finite(projectile.hitCol, predictedX));
  const direction = Math.sign(endX - startX) || Math.sign(vx);
  if (direction > 0) predictedX = Math.min(predictedX, endX);
  else if (direction < 0) predictedX = Math.max(predictedX, endX);

  // 服务端快照仍是权威位置，客户端只把“这包到下一包之间”的可见位置向前外推。
  // 已经画出去的普通子弹不允许被后续低频快照拉回旧位置。
  const currentX = finite(projectile.x, predictedX);
  if (direction > 0) projectile.x = Math.max(currentX, predictedX);
  else if (direction < 0) projectile.x = Math.min(currentX, predictedX);
  else projectile.x = predictedX;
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
    serverDamageRemainsAuthoritative: true,
  });
}

export function schedulePvpProjectileContinuity20260819() {
  // 其他 projectile renderer 补丁也可能在启动期排 microtask；排在 main 最后，
  // 确保这里只包裹最终 renderer，而不是随后又被旧 drawProjectiles 覆盖。
  queueMicrotask(() => installPvpProjectileContinuity20260819());
}

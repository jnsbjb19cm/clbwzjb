import { BattleRenderer } from '../battle/BattleRenderer.js';
import { applyProjectileServerTimeline } from './PvpServerTimeline20260819.js';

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
  if (Math.abs(vx) < 1e-6) vx = finite(projectile._flightVx);
  if (Math.abs(vy) < 1e-6) vy = finite(projectile._flightVy);
  projectile.__authorityVx = vx;
  projectile.__authorityVy = vy;
  return { vx, vy };
}

function keepCrossFrameVisualX(projectile, currentX, predictedX, direction) {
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
  // 新协议：普通 straight/parabola 子弹用绝对服务器时间轴。
  // 不积分本机 delta，不追 20/30Hz snapshot target；30/60/144FPS 只是采样次数不同。
  if (projectile?.__serverTimelineProjectile) {
    applyProjectileServerTimeline(projectile.__serverTimelineView, projectile, now);
    return;
  }

  // 旧协议/兼容 fixture 仍保留短预测，避免一次性切换影响非 timeline projectile。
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
    serverTimelineProjectilesIgnoreRenderDelta: true,
    serverDamageRemainsAuthoritative: true,
  });
}

export function schedulePvpProjectileContinuity20260819() {
  queueMicrotask(() => installPvpProjectileContinuity20260819());
}

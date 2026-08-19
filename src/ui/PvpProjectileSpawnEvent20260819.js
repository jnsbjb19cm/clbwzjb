import { BattleView } from './BattleView.js';
import { Projectile } from '../battle/Projectile.js';

const PATCH_FLAG = Symbol.for('clbwzzz.pvpProjectileSpawnEvent20260819');
const COLS = 12;

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function isRedPerspective(view) {
  return String(view?.pvp?.team || 'blue') === 'red';
}

function localTeam(view, canonicalTeam) {
  if (canonicalTeam === 'neutral') return 'neutral';
  if (!isRedPerspective(view)) return canonicalTeam;
  return canonicalTeam === 'player' ? 'enemy' : canonicalTeam === 'enemy' ? 'player' : canonicalTeam;
}

function localCol(view, canonicalCol) {
  const col = finite(canonicalCol);
  return isRedPerspective(view) ? COLS - 1 - col : col;
}

function localBase(view, canonicalBase) {
  if (!isRedPerspective(view)) return canonicalBase;
  if (canonicalBase === 'player') return 'enemy';
  if (canonicalBase === 'enemy') return 'player';
  return canonicalBase;
}

function latestSnapshotAlreadyRemoved(view, payload, projectileId) {
  const eventT = finite(payload?.t, Number.POSITIVE_INFINITY);
  const snapshotT = finite(view.__pvpAuthoritySnapshotTime, Number.NEGATIVE_INFINITY);
  if (snapshotT + 1e-6 < eventT) return false;
  return !(view.__pvpLatestSnapshot?.projectiles ?? []).some(
    (entry) => Number(entry?.id) === projectileId,
  );
}

function createImmediateProjectile(view, payload) {
  const data = payload?.projectile;
  const engine = view?.engine;
  if (!data || !engine || data.done) return null;
  const id = Number(data.id);
  if (!Number.isFinite(id)) return null;

  const existing = (engine.projectiles ?? []).find((entry) => Number(entry?.id) === id);
  if (existing) return existing;
  // Socket.IO 同连接有序，但仍防御旧 launch 在“已命中且更新快照”之后被重放。
  if (latestSnapshotAlreadyRemoved(view, payload, id)) return null;

  const startCol = localCol(view, data.startCol);
  const hitCol = localCol(view, data.hitCol);
  const resolveCol = localCol(view, data.resolveCol ?? data.hitCol);
  const attackerCol = localCol(view, data.attackerCol ?? data.startCol);
  const targetX = localCol(view, data.x ?? data.startCol);
  const targetY = finite(data.y, data.lane);
  const owner = localTeam(view, data.owner);

  const projectile = new Projectile({
    owner,
    lane: finite(data.lane),
    startCol,
    hitLane: finite(data.hitLane, data.lane),
    hitCol,
    resolveCol,
    damage: finite(data.damage),
    trajectory: data.trajectory,
    color: data.color,
    targetUid: data.targetUid,
    targetBase: localBase(view, data.targetBase),
    sourceUid: data.sourceUid,
    sourceRes: data.sourceRes,
    icon: data.icon,
    attackPattern: data.attackPattern,
    attackerCol,
    attackerLane: finite(data.attackerLane, data.lane),
    visualOnly: Boolean(data.visualOnly),
    pierce: Boolean(data.pierce),
  });

  projectile.id = id;
  projectile.owner = owner;
  projectile.lane = finite(data.lane);
  projectile.startCol = startCol;
  projectile.hitLane = finite(data.hitLane, data.lane);
  projectile.hitCol = hitCol;
  projectile.resolveCol = resolveCol;
  projectile.targetBase = localBase(view, data.targetBase);
  projectile.attackerCol = attackerCol;
  projectile.attackerLane = finite(data.attackerLane, data.lane);
  projectile.progress = finite(data.progress);
  projectile.flightT = finite(data.flightT);
  projectile.arcOffset = finite(data.arcOffset);
  projectile.launched = data.launched !== false;
  projectile.done = false;
  projectile.x = targetX;
  projectile.y = targetY;
  projectile.__authorityTargetX = targetX;
  projectile.__authorityTargetY = targetY;
  projectile.__authorityReceivedAt = performance.now();

  const launchOwnedTrajectory = projectile.trajectory === 'straight' || projectile.trajectory === 'parabola';
  projectile.__authorityVx = launchOwnedTrajectory && projectile.launched
    ? finite(projectile._flightVx)
    : 0;
  projectile.__authorityVy = launchOwnedTrajectory && projectile.launched
    ? finite(projectile._flightVy)
    : 0;

  engine.projectiles ??= [];
  engine.projectiles.push(projectile);
  view.renderer?.requestBullet?.(data.sourceRes);
  return projectile;
}

function installForView(view) {
  if (!view?.pvp || !view.pvpSocket?.on || view.__pvpProjectileSpawnEventUnsub) return;
  view.__pvpProjectileSpawnEventUnsub = view.pvpSocket.on(
    'pvp:authority:projectile-spawn',
    (payload) => createImmediateProjectile(view, payload),
  );
}

function cleanupForView(view) {
  view.__pvpProjectileSpawnEventUnsub?.();
  view.__pvpProjectileSpawnEventUnsub = null;
}

export function installPvpProjectileSpawnEvent20260819() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousRenderBattle = BattleView.prototype.renderBattle;
  BattleView.prototype.renderBattle = async function renderWithImmediateProjectileSpawn(root) {
    const result = await previousRenderBattle.call(this, root);
    installForView(this);
    return result;
  };

  const previousDestroy = BattleView.prototype.destroy;
  BattleView.prototype.destroy = function destroyImmediateProjectileSpawn(...args) {
    cleanupForView(this);
    return previousDestroy.apply(this, args);
  };
}

import { unitAnimPlayer } from '../battle/UnitAnimPlayer.js';
import { BattleView } from './BattleView.js';

const PATCH_FLAG = Symbol.for('clbwzzz.pvpAnimationContinuityFinal');
const SPECIAL_STATES = new Set([
  'underMoving',
  'secondAttackStatus',
  'jump',
  'flying',
  'toGround',
  'stun',
]);

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function applyAnimationContinuity(view, snapshot) {
  if (!view.engine || !snapshot?.units) return;
  const units = new Map((view.engine.units ?? []).map((unit) => [Number(unit.uid), unit]));
  const now = finite(view.engine.time);

  for (const data of snapshot.units) {
    const unit = units.get(Number(data.uid));
    if (!unit || data.neutral) continue;
    const state = data.animState || data.state || 'default';

    if (state === 'attacking') {
      const token = Number(data.attackToken) || 0;
      const duration = Math.max(0.18, unitAnimPlayer.resolveAttackDuration(unit));
      unit._attackAnimUntil = Math.max(
        finite(unit._attackAnimUntil),
        finite(data.animUntil),
        now + duration,
      );
      if (token && token !== unit.__pvpContinuityAttackToken) {
        unit.__pvpContinuityAttackToken = token;
        unitAnimPlayer.resetClock(unit);
      }
      continue;
    }

    if (SPECIAL_STATES.has(state)) {
      const token = Number(data.jumpToken || data.forcedToken) || 0;
      const duration = Math.max(0.18, unitAnimPlayer.resolveAnimationDuration(unit, state, 0.45));
      unit._forcedAnimState = state;
      unit._forcedAnimUntil = Math.max(
        finite(unit._forcedAnimUntil),
        finite(data.animUntil),
        now + duration,
      );
      if (state === 'jump') unit._jumpUntil = unit._forcedAnimUntil;
      if (state === 'stun') unit.stunnedUntil = unit._forcedAnimUntil;
      if (token && token !== unit.__pvpContinuitySpecialToken) {
        unit.__pvpContinuitySpecialToken = token;
        unitAnimPlayer.resetClock(unit);
      }
      continue;
    }

    if (state === 'moving' || state === 'default') {
      if (finite(unit._forcedAnimUntil) <= now) {
        unit._forcedAnimState = null;
        unit._forcedAnimUntil = 0;
      }
    }
  }
}

function installForView(view) {
  if (!view.pvp || view.__pvpAnimationContinuityInstalled) return;
  view.__pvpAnimationContinuityInstalled = true;
  if (view.pvpSocket?.on) {
    view.__pvpAnimationSnapshotUnsub = view.pvpSocket.on('pvp:authority:snapshot', (snapshot) => {
      queueMicrotask(() => applyAnimationContinuity(view, snapshot));
    });
    view.__pvpAnimationFinishedUnsub = view.pvpSocket.on('pvp:authority:finished', (snapshot) => {
      queueMicrotask(() => applyAnimationContinuity(view, snapshot));
    });
  }
  requestAnimationFrame(() => applyAnimationContinuity(view, view.__pvpLatestSnapshot));
}

function cleanupForView(view) {
  view.__pvpAnimationSnapshotUnsub?.();
  view.__pvpAnimationFinishedUnsub?.();
  view.__pvpAnimationSnapshotUnsub = null;
  view.__pvpAnimationFinishedUnsub = null;
  view.__pvpAnimationContinuityInstalled = false;
}

export function installPvpAnimationContinuityFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousRenderBattle = BattleView.prototype.renderBattle;
  BattleView.prototype.renderBattle = async function renderPvpAnimationContinuity(root) {
    const result = await previousRenderBattle.call(this, root);
    if (this.pvp) installForView(this);
    return result;
  };

  const previousDestroy = BattleView.prototype.destroy;
  BattleView.prototype.destroy = function destroyPvpAnimationContinuity() {
    cleanupForView(this);
    return previousDestroy.call(this);
  };
}

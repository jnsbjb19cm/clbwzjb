import { BattleView } from './BattleView.js';
import { calculateCardStats } from '../battle/CardStatFormula.js';

const PATCH_FLAG = Symbol.for('clbwzzz.pvpAuthorityResourceFinal');
const COLS = 12;

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function applyResources(view, snapshot) {
  if (!view?.pvp || !view.engine || !snapshot) return;
  const resources = snapshot.resources;
  if (!resources) return;
  view.engine.sunlight = Math.max(0, finite(resources.sun, view.engine.sunlight));
  view.engine.food = Math.max(0, finite(resources.food, view.engine.food));
  view.lastHandKey = '';
  view.lastInfoKey = '';
  if (view.viewRoot) {
    view.renderHand(view.viewRoot);
    view.renderCardInfo(view.viewRoot);
    view.syncHud(view.viewRoot);
  }
}

function installResourceSync(view) {
  if (!view.pvp || !view.__pvpAuthorityActive || view.__pvpResourceSyncInstalled) return;
  view.__pvpResourceSyncInstalled = true;

  if (view.pvpSocket?.on) {
    view.__pvpResourceSnapshotUnsub = view.pvpSocket.on('pvp:authority:snapshot', (snapshot) => {
      applyResources(view, snapshot);
    });
    view.__pvpResourceFinishedUnsub = view.pvpSocket.on('pvp:authority:finished', (snapshot) => {
      applyResources(view, snapshot);
    });
  }

  requestAnimationFrame(() => applyResources(view, view.__pvpLatestSnapshot));
  setTimeout(() => applyResources(view, view.__pvpLatestSnapshot), 150);
}

function cleanupResourceSync(view) {
  view.__pvpResourceSnapshotUnsub?.();
  view.__pvpResourceFinishedUnsub?.();
  view.__pvpResourceSnapshotUnsub = null;
  view.__pvpResourceFinishedUnsub = null;
  view.__pvpResourceSyncInstalled = false;
}

export function installPvpAuthorityResourceFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousRenderBattle = BattleView.prototype.renderBattle;
  BattleView.prototype.renderBattle = async function renderPvpResourceSync(root) {
    const result = await previousRenderBattle.call(this, root);
    if (this.pvp) installResourceSync(this);
    return result;
  };

  const previousCanDragCard = BattleView.prototype.canDragCard;
  BattleView.prototype.canDragCard = function canDragWithPersonalResources(handIndex) {
    if (!this.pvp || !this.__pvpAuthorityActive) {
      return previousCanDragCard.call(this, handIndex);
    }
    const entry = this.engine?.deck?.[handIndex];
    const card = entry?.card;
    if (!card) return false;
    const cost = this.engine.getDeployCost(card);
    return this.engine.status === 'playing'
      && this.engine.sunlight >= cost.sun
      && this.engine.food >= cost.food
      && finite(this.engine.cooldowns?.[handIndex]) <= 0
      && !this.__pvpDeployPending;
  };

  const previousTryDeployAt = BattleView.prototype.tryDeployAt;
  BattleView.prototype.tryDeployAt = async function deployWithPersonalResources(
    root,
    lane,
    col,
    handIndex = this.engine?.selectedHandIndex,
  ) {
    if (!this.pvp || !this.__pvpAuthorityActive || !this.pvpSocket?.emitAck) {
      return previousTryDeployAt.call(this, root, lane, col, handIndex);
    }
    if (this.__pvpDeployPending || !Number.isInteger(handIndex) || handIndex < 0) return false;

    const entry = this.engine?.deck?.[handIndex];
    const card = entry?.card;
    if (!card) return false;
    const cost = this.engine.getDeployCost(card);
    if (this.engine.sunlight < cost.sun || this.engine.food < cost.food) {
      this.engine.lastDeployError = '资源不足';
      this.lastInfoKey = '';
      this.renderCardInfo(root);
      return false;
    }

    this.__pvpDeployPending = true;
    try {
      const canonicalCol = String(this.pvp?.team || 'blue') === 'red'
        ? COLS - 1 - Number(col)
        : Number(col);
      const instance = entry.instance ?? {};
      const response = await this.pvpSocket.emitAck('pvp:authority:deploy', {
        cardId: card.id,
        lane: Number(lane),
        col: canonicalCol,
        craftQuality: Number(instance.craftQuality ?? 1),
        strengthLv: Number(instance.strengthLv ?? instance.star ?? 0),
      });
      applyResources(this, response?.snapshot ?? this.__pvpLatestSnapshot);

      const stats = calculateCardStats(
        card,
        instance.craftQuality ?? 1,
        instance.star ?? instance.strengthLv ?? 0,
      );
      this.engine.cooldowns[handIndex] = Math.max(0, finite(stats.cd));
      this.engine.cancelPlacing();
      this.renderer?.setHover?.(-1, -1);
      this.renderer?.requestSprite?.(card.spriteRes);
      this.renderer?.requestBullet?.(card.spriteRes);
      this.lastHandKey = '';
      this.lastInfoKey = '';
      this.renderHand(root);
      this.renderCardInfo(root);
      this.syncPlaceGridOverlay(root);
      return true;
    } catch (error) {
      this.engine.lastDeployError = error?.message || '服务器拒绝放置';
      this.lastInfoKey = '';
      this.renderCardInfo(root);
      return false;
    } finally {
      this.__pvpDeployPending = false;
    }
  };

  const previousDestroy = BattleView.prototype.destroy;
  BattleView.prototype.destroy = function destroyPvpResourceSync() {
    cleanupResourceSync(this);
    return previousDestroy.call(this);
  };
}

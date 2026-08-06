import { BattleRenderer } from '../battle/BattleRenderer.js';
import {
  COLS,
  FIELD_H,
  FIELD_W,
  LANES,
  cellCenterY,
  formatBattleDelta,
  fracColToCenterX,
} from '../battle/BattleConfig.js';
import { BattleView } from './BattleView.js';

const PATCH_FLAG = Symbol.for('clbwzzz.pvpRound3ReferenceFinal');
const FLOAT_DURATION = 0.82;
const FLOAT_RISE_PX = 14;

const SCENES = Object.freeze({
  default: {
    key: 'default',
    base: '/battle/background/grassbg.jpg',
    map: '/battle/background/grassbg.jpg',
    left: '/battle/background/leftcolumn1.png',
    right: '/battle/background/rightcolumn1.png',
  },
  ice: {
    key: 'ice',
    base: '/battle/background/backice.png',
    map: '/battle/background/backice.png',
    left: '/battle/background/leftice.png',
    right: '/battle/background/rightice.png',
  },
  rock: {
    key: 'rock',
    base: '/battle/background/backrock.png',
    map: '/battle/background/backrock.png',
    left: '/battle/background/leftrock.png',
    right: '/battle/background/rightrock.png',
  },
  bossDot: {
    key: 'boss-dot',
    base: '/battle/background/grassbg.jpg',
    map: '/battle/background/grassbg.jpg',
    left: '/battle/background/leftcolumn1.png',
    right: '/battle/background/rightcolumn1.png',
  },
  bossGravo: {
    key: 'boss-gravo',
    base: '/battle/background/backrock.png',
    map: '/battle/background/backrock.png',
    // 用户指定格拉沃左右均使用 leftrock；右侧在 CSS 中镜像。
    left: '/battle/background/leftrock.png',
    right: '/battle/background/leftrock.png',
  },
});

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function resolveBossId(view, snapshot = null) {
  return String(
    snapshot?.boss?.id
    || view?.pvp?.bossId
    || view?.pvp?.room?.bossId
    || '',
  );
}

function resolveScene(view, snapshot = null) {
  const bossId = resolveBossId(view, snapshot);
  const bossName = String(snapshot?.boss?.name || view?.pvp?.room?.name || '');
  if (bossId === 'boss_dot' || bossName.includes('痴情的多特')) return SCENES.bossDot;
  if (bossId === 'boss_gravo' || bossName.includes('愤怒的格拉沃')) return SCENES.bossGravo;

  const mapId = String(snapshot?.mapId || view?.pvp?.mapId || view?.pvp?.room?.mapId || '');
  if (mapId === '4') return SCENES.ice;
  if (mapId === '7') return SCENES.rock;
  return SCENES.default;
}

function setBackgroundImage(element, url) {
  if (!(element instanceof HTMLElement)) return;
  element.style.setProperty('background-image', `url('${url}')`, 'important');
}

function applyScene(view, snapshot = null) {
  if (!view?.pvp) return;
  const wrap = view.viewRoot?.querySelector?.('.battle-game-wrap');
  const game = view.viewRoot?.querySelector?.('.game-container');
  if (!(wrap instanceof HTMLElement) || !(game instanceof HTMLElement)) return;
  const scene = resolveScene(view, snapshot);

  wrap.dataset.round3Scene = scene.key;
  game.dataset.round3Scene = scene.key;
  for (const root of [wrap, game]) {
    root.style.setProperty('--bg-base', `url('${scene.base}')`);
    root.style.setProperty('--bg-grass', `url('${scene.base}')`);
    root.style.setProperty('--bg-map', `url('${scene.map}')`);
    root.style.setProperty('--bg-left', `url('${scene.left}')`);
    root.style.setProperty('--bg-right', `url('${scene.right}')`);
  }

  setBackgroundImage(game.querySelector('.bg-layer-base'), scene.base);
  setBackgroundImage(game.querySelector('.bg-layer-map'), scene.map);
  setBackgroundImage(wrap.querySelector('.bg-layer-left-column'), scene.left);
  setBackgroundImage(wrap.querySelector('.bg-layer-right-column'), scene.right);
  setBackgroundImage(wrap.querySelector('.pvp-authority-column.left'), scene.left);
  setBackgroundImage(wrap.querySelector('.pvp-authority-column.right'), scene.right);
}

function fitReferenceBattlefield(view, root) {
  const field = root?.querySelector?.('.battlefield-wrap');
  const canvas = root?.querySelector?.('#battle-canvas');
  const overlay = root?.querySelector?.('#place-grid-overlay');
  const obstacle = root?.querySelector?.('.battle-obstacle-layer');
  const wrap = root?.querySelector?.('.battle-game-wrap');
  const game = root?.querySelector?.('.game-container');
  if (!field || !canvas || !wrap || !game) return;

  wrap.style.transform = 'none';
  game.style.transform = 'none';
  game.style.setProperty('--battle-scale', '1');

  // 逻辑 Canvas 固定为 BattleConfig 尺寸，CSS 只负责把棋盘段裁切到参考图矩形。
  if (canvas.width !== FIELD_W) canvas.width = FIELD_W;
  if (canvas.height !== FIELD_H) canvas.height = FIELD_H;
  if (view.renderer) {
    view.renderer.fieldScale = 1;
    view.renderer.fieldOffsetX = 0;
    view.renderer.fieldOffsetY = 0;
  }

  field.dataset.pvpRound3Reference = 'true';
  field.style.removeProperty('transform');
  field.style.removeProperty('transform-origin');

  for (const layer of [overlay, obstacle]) {
    if (!(layer instanceof HTMLElement)) continue;
    layer.style.setProperty('left', '0px', 'important');
    layer.style.setProperty('top', '0px', 'important');
    layer.style.setProperty('width', '100%', 'important');
    layer.style.setProperty('height', '100%', 'important');
    layer.style.setProperty('transform', 'none', 'important');
  }
  applyScene(view, view.__pvpLatestSnapshot);
}

function pointerToReferenceCell(event, root) {
  const field = root?.querySelector?.('.battlefield-wrap');
  if (!field) return { lane: -1, col: -1 };
  const rect = field.getBoundingClientRect();
  if (!rect.width || !rect.height) return { lane: -1, col: -1 };
  const x = (event.clientX - rect.left) / rect.width;
  const y = (event.clientY - rect.top) / rect.height;
  if (x < 0 || x >= 1 || y < 0 || y >= 1) return { lane: -1, col: -1 };
  return {
    col: Math.max(0, Math.min(COLS - 1, Math.floor(x * COLS))),
    lane: Math.max(0, Math.min(LANES - 1, Math.floor(y * LANES))),
  };
}

function drawAuthorityFloats(renderer, ctx, engine) {
  const now = performance.now();
  const queue = (engine.__pvpAuthorityFloats ?? []).filter((item) =>
    (now - finite(item.bornAt, now)) / 1000 < FLOAT_DURATION);
  engine.__pvpAuthorityFloats = queue;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 16px "Microsoft YaHei", sans-serif';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  for (const item of queue) {
    const age = Math.max(0, (now - finite(item.bornAt, now)) / 1000);
    const progress = Math.max(0, Math.min(1, age / FLOAT_DURATION));
    const eased = 1 - (1 - progress) * (1 - progress);
    const alpha = progress < 0.68 ? 1 : Math.max(0, (1 - progress) / 0.32);
    const x = fracColToCenterX(finite(item.col));
    const y = cellCenterY(finite(item.lane, 2)) - eased * FLOAT_RISE_PX;
    const text = formatBattleDelta(finite(item.amount));
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = 'rgba(24, 20, 17, 0.86)';
    ctx.fillStyle = item.amount > 0 ? '#70f58a' : '#ff6b66';
    ctx.strokeText(text, x, y);
    ctx.fillText(text, x, y);
  }
  ctx.restore();
}

function installForView(view) {
  if (!view.pvp || view.__pvpRound3ReferenceInstalled) return;
  view.__pvpRound3ReferenceInstalled = true;

  if (view.pvpSocket?.on) {
    view.__pvpRound3SnapshotUnsub = view.pvpSocket.on('pvp:authority:snapshot', (snapshot) => {
      queueMicrotask(() => {
        applyScene(view, snapshot);
        fitReferenceBattlefield(view, view.viewRoot);
      });
    });
    view.__pvpRound3FinishedUnsub = view.pvpSocket.on('pvp:authority:finished', (snapshot) => {
      queueMicrotask(() => applyScene(view, snapshot));
    });
  }

  requestAnimationFrame(() => {
    fitReferenceBattlefield(view, view.viewRoot);
    requestAnimationFrame(() => fitReferenceBattlefield(view, view.viewRoot));
  });
}

function cleanupForView(view) {
  view.__pvpRound3SnapshotUnsub?.();
  view.__pvpRound3FinishedUnsub?.();
  view.__pvpRound3SnapshotUnsub = null;
  view.__pvpRound3FinishedUnsub = null;
  view.__pvpRound3ReferenceInstalled = false;
}

export function installPvpRound3ReferenceFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousFitBattleScale = BattleView.prototype.fitBattleScale;
  BattleView.prototype.fitBattleScale = function fitRound3Reference(root) {
    if (!this.pvp) return previousFitBattleScale.call(this, root);
    return fitReferenceBattlefield(this, root);
  };

  BattleView.prototype.pointerToCell = function pointerToRound3Reference(event) {
    if (!this.pvp) {
      const canvas = this.viewRoot?.querySelector?.('#battle-canvas');
      if (!canvas) return { lane: -1, col: -1 };
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) * (canvas.width / Math.max(1, rect.width));
      const y = (event.clientY - rect.top) * (canvas.height / Math.max(1, rect.height));
      return {
        col: Math.max(0, Math.min(COLS - 1, Math.floor((x / FIELD_W) * COLS))),
        lane: Math.max(0, Math.min(LANES - 1, Math.floor((y / FIELD_H) * LANES))),
      };
    }
    return pointerToReferenceCell(event, this.viewRoot);
  };

  const previousDrawFloats = BattleRenderer.prototype.drawFloats;
  BattleRenderer.prototype.drawFloats = function drawRound3PositionFloats(ctx, engine) {
    if (!engine?.__pvpAuthorityFloats) {
      return previousDrawFloats.call(this, ctx, engine);
    }
    const queue = engine.__pvpAuthorityFloats;
    engine.__pvpAuthorityFloats = [];
    try {
      // 保留本地非权威飘字；权威飘字在下面按真实命中点单独绘制。
      previousDrawFloats.call(this, ctx, engine);
    } finally {
      engine.__pvpAuthorityFloats = queue;
    }
    drawAuthorityFloats(this, ctx, engine);
  };

  const previousRenderBattle = BattleView.prototype.renderBattle;
  BattleView.prototype.renderBattle = async function renderRound3Reference(root) {
    const result = await previousRenderBattle.call(this, root);
    if (this.pvp) installForView(this);
    return result;
  };

  const previousDestroy = BattleView.prototype.destroy;
  BattleView.prototype.destroy = function destroyRound3Reference() {
    cleanupForView(this);
    return previousDestroy.call(this);
  };

  window.__verifyPvpRound3ReferenceFinal = () => {
    const field = document.querySelector('.pvp-wilderness-battle .battlefield-wrap, .coop-boss-battle .battlefield-wrap');
    const rect = field?.getBoundingClientRect?.();
    const wrap = document.querySelector('.pvp-wilderness-battle .battle-game-wrap, .coop-boss-battle .battle-game-wrap');
    return {
      enabled: true,
      aligned: field?.dataset.pvpRound3Reference === 'true',
      rect: rect ? {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      } : null,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      scene: wrap?.dataset.round3Scene ?? null,
      gridCells: field?.querySelectorAll?.('.place-grid-cell')?.length ?? 0,
      floatDuration: FLOAT_DURATION,
      floatRisePx: FLOAT_RISE_PX,
    };
  };
}

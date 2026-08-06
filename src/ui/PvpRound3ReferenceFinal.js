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
const REFERENCE_RECT = Object.freeze({ left: 0.092, top: 0.233, width: 0.78, height: 0.613 });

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

function setImportantPx(element, property, value) {
  element.style.setProperty(property, `${finite(value).toFixed(4)}px`, 'important');
}

function desiredReferenceRect() {
  return {
    left: window.innerWidth * REFERENCE_RECT.left,
    top: window.innerHeight * REFERENCE_RECT.top,
    width: window.innerWidth * REFERENCE_RECT.width,
    height: window.innerHeight * REFERENCE_RECT.height,
  };
}

function neutralizeFieldAncestors(field) {
  // 旧版全屏适配在中间父层留下 transform/filter/perspective，position:fixed 会因此
  // 改为相对该父层而不是相对视口。只清理战斗根到 field 之间的几何包含属性。
  let ancestor = field.parentElement;
  while (ancestor && ancestor !== document.body && ancestor !== document.documentElement) {
    const style = getComputedStyle(ancestor);
    if (style.transform !== 'none') ancestor.style.setProperty('transform', 'none', 'important');
    if (style.perspective !== 'none') ancestor.style.setProperty('perspective', 'none', 'important');
    if (style.filter !== 'none') ancestor.style.setProperty('filter', 'none', 'important');
    if (style.backdropFilter && style.backdropFilter !== 'none') {
      ancestor.style.setProperty('backdrop-filter', 'none', 'important');
    }
    ancestor = ancestor.parentElement;
  }
}

function placeFieldInViewport(field) {
  const desired = desiredReferenceRect();
  neutralizeFieldAncestors(field);

  field.style.setProperty('position', 'fixed', 'important');
  field.style.setProperty('inset', 'auto', 'important');
  field.style.setProperty('right', 'auto', 'important');
  field.style.setProperty('bottom', 'auto', 'important');
  field.style.setProperty('transform', 'none', 'important');
  field.style.setProperty('transform-origin', '0 0', 'important');

  // 先写入期望值，再读取最终矩形。若仍有无法清除的包含块缩放，则反解其比例和原点。
  setImportantPx(field, 'left', desired.left);
  setImportantPx(field, 'top', desired.top);
  setImportantPx(field, 'width', desired.width);
  setImportantPx(field, 'height', desired.height);
  let rect = field.getBoundingClientRect();

  const scaleX = rect.width > 0 ? rect.width / desired.width : 1;
  const scaleY = rect.height > 0 ? rect.height / desired.height : 1;
  const originX = rect.left - desired.left * scaleX;
  const originY = rect.top - desired.top * scaleY;
  let cssLeft = (desired.left - originX) / Math.max(0.001, scaleX);
  let cssTop = (desired.top - originY) / Math.max(0.001, scaleY);
  let cssWidth = desired.width / Math.max(0.001, scaleX);
  let cssHeight = desired.height / Math.max(0.001, scaleY);

  setImportantPx(field, 'left', cssLeft);
  setImportantPx(field, 'top', cssTop);
  setImportantPx(field, 'width', cssWidth);
  setImportantPx(field, 'height', cssHeight);
  rect = field.getBoundingClientRect();

  // 最后一遍消除浏览器小数像素、边框和旧父层原点产生的残差。
  const residualScaleX = rect.width > 0 ? rect.width / cssWidth : 1;
  const residualScaleY = rect.height > 0 ? rect.height / cssHeight : 1;
  cssLeft += (desired.left - rect.left) / Math.max(0.001, residualScaleX);
  cssTop += (desired.top - rect.top) / Math.max(0.001, residualScaleY);
  cssWidth *= desired.width / Math.max(0.001, rect.width);
  cssHeight *= desired.height / Math.max(0.001, rect.height);
  setImportantPx(field, 'left', cssLeft);
  setImportantPx(field, 'top', cssTop);
  setImportantPx(field, 'width', cssWidth);
  setImportantPx(field, 'height', cssHeight);

  const finalRect = field.getBoundingClientRect();
  field.dataset.pvpRound3TargetLeft = desired.left.toFixed(3);
  field.dataset.pvpRound3TargetTop = desired.top.toFixed(3);
  field.dataset.pvpRound3TargetWidth = desired.width.toFixed(3);
  field.dataset.pvpRound3TargetHeight = desired.height.toFixed(3);
  field.dataset.pvpRound3ActualLeft = finalRect.left.toFixed(3);
  field.dataset.pvpRound3ActualTop = finalRect.top.toFixed(3);
  field.dataset.pvpRound3ActualWidth = finalRect.width.toFixed(3);
  field.dataset.pvpRound3ActualHeight = finalRect.height.toFixed(3);
}

function fitReferenceBattlefield(view, root) {
  const field = root?.querySelector?.('.battlefield-wrap');
  const canvas = root?.querySelector?.('#battle-canvas');
  const overlay = root?.querySelector?.('#place-grid-overlay');
  const obstacle = root?.querySelector?.('.battle-obstacle-layer');
  const wrap = root?.querySelector?.('.battle-game-wrap');
  const game = root?.querySelector?.('.game-container');
  if (!field || !canvas || !wrap || !game) return;

  wrap.style.setProperty('transform', 'none', 'important');
  game.style.setProperty('transform', 'none', 'important');
  game.style.setProperty('--battle-scale', '1');
  placeFieldInViewport(field);

  // 逻辑 Canvas 固定为 BattleConfig 尺寸，CSS 只负责把棋盘段裁切到参考图矩形。
  if (canvas.width !== FIELD_W) canvas.width = FIELD_W;
  if (canvas.height !== FIELD_H) canvas.height = FIELD_H;
  if (view.renderer) {
    view.renderer.fieldScale = 1;
    view.renderer.fieldOffsetX = 0;
    view.renderer.fieldOffsetY = 0;
  }

  field.dataset.pvpRound3Reference = 'true';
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

  view.__pvpRound3ResizeHandler = () => fitReferenceBattlefield(view, view.viewRoot);
  window.addEventListener('resize', view.__pvpRound3ResizeHandler, { passive: true });
  requestAnimationFrame(() => {
    fitReferenceBattlefield(view, view.viewRoot);
    requestAnimationFrame(() => {
      fitReferenceBattlefield(view, view.viewRoot);
      requestAnimationFrame(() => fitReferenceBattlefield(view, view.viewRoot));
    });
  });
}

function cleanupForView(view) {
  view.__pvpRound3SnapshotUnsub?.();
  view.__pvpRound3FinishedUnsub?.();
  view.__pvpRound3SnapshotUnsub = null;
  view.__pvpRound3FinishedUnsub = null;
  if (view.__pvpRound3ResizeHandler) {
    window.removeEventListener('resize', view.__pvpRound3ResizeHandler);
  }
  view.__pvpRound3ResizeHandler = null;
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
      target: field ? {
        left: Number(field.dataset.pvpRound3TargetLeft),
        top: Number(field.dataset.pvpRound3TargetTop),
        width: Number(field.dataset.pvpRound3TargetWidth),
        height: Number(field.dataset.pvpRound3TargetHeight),
      } : null,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      scene: wrap?.dataset.round3Scene ?? null,
      gridCells: field?.querySelectorAll?.('.place-grid-cell')?.length ?? 0,
      floatDuration: FLOAT_DURATION,
      floatRisePx: FLOAT_RISE_PX,
    };
  };
}

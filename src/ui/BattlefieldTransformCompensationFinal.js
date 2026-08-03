import { BattleView } from './BattleView.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battlefieldTransformCompensationFinal');

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function centerOf(rect) {
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
}

/*
 * position:fixed 会在 transformed ancestor 下退化为“相对该祖先固定”。
 * 拖拽幽灵仍留在战斗 DOM 内，因此测量它的局部坐标系后反算 client 坐标。
 */
function measureElementCoordinateSystem(element) {
  const oldLeft = element.style.getPropertyValue('left');
  const oldTop = element.style.getPropertyValue('top');
  const oldRight = element.style.getPropertyValue('right');
  const oldBottom = element.style.getPropertyValue('bottom');

  element.style.setProperty('right', 'auto', 'important');
  element.style.setProperty('bottom', 'auto', 'important');
  element.style.setProperty('left', '0px', 'important');
  element.style.setProperty('top', '0px', 'important');
  const origin = centerOf(element.getBoundingClientRect());

  element.style.setProperty('left', '100px', 'important');
  const movedX = centerOf(element.getBoundingClientRect());

  element.style.setProperty('left', '0px', 'important');
  element.style.setProperty('top', '100px', 'important');
  const movedY = centerOf(element.getBoundingClientRect());

  if (oldLeft) element.style.setProperty('left', oldLeft, 'important');
  else element.style.removeProperty('left');
  if (oldTop) element.style.setProperty('top', oldTop, 'important');
  else element.style.removeProperty('top');
  if (oldRight) element.style.setProperty('right', oldRight, 'important');
  else element.style.removeProperty('right');
  if (oldBottom) element.style.setProperty('bottom', oldBottom, 'important');
  else element.style.removeProperty('bottom');

  return {
    originX: origin.x,
    originY: origin.y,
    scaleX: Math.max(0.001, Math.abs(movedX.x - origin.x) / 100),
    scaleY: Math.max(0.001, Math.abs(movedY.y - origin.y) / 100),
  };
}

function placeGhostAtClientPoint(ghost, clientX, clientY) {
  if (!ghost) return;
  ghost.style.setProperty('position', 'fixed', 'important');
  ghost.style.setProperty('right', 'auto', 'important');
  ghost.style.setProperty('bottom', 'auto', 'important');
  ghost.style.setProperty('transform', 'translate(-50%, -50%)', 'important');

  const map = measureElementCoordinateSystem(ghost);
  let localX = (finite(clientX) - map.originX) / map.scaleX;
  let localY = (finite(clientY) - map.originY) / map.scaleY;
  ghost.style.setProperty('left', `${localX}px`, 'important');
  ghost.style.setProperty('top', `${localY}px`, 'important');

  const rect = ghost.getBoundingClientRect();
  const center = centerOf(rect);
  localX += (finite(clientX) - center.x) / map.scaleX;
  localY += (finite(clientY) - center.y) / map.scaleY;
  ghost.style.setProperty('left', `${localX}px`, 'important');
  ghost.style.setProperty('top', `${localY}px`, 'important');
  ghost.dataset.pointerX = String(clientX);
  ghost.dataset.pointerY = String(clientY);
}

function removePortalColumns(view) {
  for (const column of view.__viewportColumnNodes ?? []) {
    column?.remove?.();
  }
  view.__viewportColumnNodes = [];
}

function captureColumnVisual(column) {
  const computed = getComputedStyle(column);
  const rect = column.getBoundingClientRect();
  return {
    width: Math.max(1, rect.width || Number.parseFloat(computed.width) || 240),
    backgroundImage: computed.backgroundImage,
    backgroundSize: computed.backgroundSize,
    backgroundPosition: computed.backgroundPosition,
    backgroundRepeat: computed.backgroundRepeat,
  };
}

function portalColumn(column, side) {
  if (!column) return null;

  const visual = captureColumnVisual(column);
  column.dataset.battleViewportPortal = side;
  column.dataset.viewportBaseWidth = String(visual.width);

  /*
   * 柱子的背景 URL 原本来自 battle-game-wrap 上的 CSS 变量。
   * 移到 body 前先固化计算后的背景值，避免离开原父级后变量丢失。
   */
  column.style.setProperty('background-image', visual.backgroundImage, 'important');
  column.style.setProperty('background-size', '100% 100%', 'important');
  column.style.setProperty('background-position', visual.backgroundPosition || 'center top', 'important');
  column.style.setProperty('background-repeat', visual.backgroundRepeat || 'no-repeat', 'important');

  document.body.appendChild(column);
  return column;
}

function alignPortalColumn(column, side) {
  if (!column) return;
  const width = Math.max(1, Number.parseFloat(column.dataset.viewportBaseWidth) || 240);
  const height = Math.max(1, window.innerHeight);

  /*
   * 柱子必须是浏览器视口装饰，而不是战斗页子元素。
   * 挂到 body 后，battle-page/game-container 的任何 transform 都不会再缩短柱子。
   */
  column.style.setProperty('position', 'fixed', 'important');
  column.style.setProperty('top', '0px', 'important');
  column.style.setProperty('bottom', 'auto', 'important');
  column.style.setProperty('height', `${height}px`, 'important');
  column.style.setProperty('width', `${width}px`, 'important');
  column.style.setProperty('transform', 'none', 'important');
  column.style.setProperty('opacity', '1', 'important');
  column.style.setProperty('overflow', 'visible', 'important');
  column.style.setProperty('clip-path', 'none', 'important');
  column.style.setProperty('pointer-events', 'none', 'important');
  column.style.setProperty('z-index', '8', 'important');
  column.style.setProperty('display', 'block', 'important');

  if (side === 'right') {
    column.style.setProperty('right', '0px', 'important');
    column.style.setProperty('left', 'auto', 'important');
  } else {
    column.style.setProperty('left', '0px', 'important');
    column.style.setProperty('right', 'auto', 'important');
  }
}

function portalAndAlignColumns(view) {
  const wrap = view.viewRoot?.querySelector?.('.battle-game-wrap')
    ?? document.querySelector('.battle-game-wrap');
  if (!wrap) return;

  /* renderBattle 可能在同一个 BattleView 上重建 DOM，先清理上一场遗留的 body portal。 */
  removePortalColumns(view);

  const left = portalColumn(wrap.querySelector('.bg-layer-left-column'), 'left');
  const right = portalColumn(wrap.querySelector('.bg-layer-right-column'), 'right');
  view.__viewportColumnNodes = [left, right].filter(Boolean);

  alignPortalColumn(left, 'left');
  alignPortalColumn(right, 'right');
}

function alignExistingPortalColumns(view) {
  for (const column of view.__viewportColumnNodes ?? []) {
    alignPortalColumn(column, column.dataset.battleViewportPortal || 'left');
  }
}

function scheduleColumnAlignment(view) {
  alignExistingPortalColumns(view);
  requestAnimationFrame(() => {
    alignExistingPortalColumns(view);
    requestAnimationFrame(() => alignExistingPortalColumns(view));
  });
}

function installForView(view) {
  if (view.__transformCompDragHandler) {
    document.removeEventListener('dragover', view.__transformCompDragHandler);
  }
  const dragHandler = (event) => {
    if (view.dragHandIndex == null) return;
    placeGhostAtClientPoint(document.querySelector('#drag-ghost'), event.clientX, event.clientY);
  };
  document.addEventListener('dragover', dragHandler);
  view.__transformCompDragHandler = dragHandler;

  portalAndAlignColumns(view);

  if (view.__transformCompResizeHandler) {
    window.removeEventListener('resize', view.__transformCompResizeHandler);
  }
  const resizeHandler = () => scheduleColumnAlignment(view);
  window.addEventListener('resize', resizeHandler);
  view.__transformCompResizeHandler = resizeHandler;

  scheduleColumnAlignment(view);
}

export function installBattlefieldTransformCompensationFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousBindEvents = BattleView.prototype.bindEvents;
  BattleView.prototype.bindEvents = function bindEventsWithTransformCompensation(root) {
    const result = previousBindEvents.call(this, root);
    installForView(this);
    return result;
  };

  const previousDestroy = BattleView.prototype.destroy;
  BattleView.prototype.destroy = function destroyTransformCompensation() {
    if (this.__transformCompDragHandler) {
      document.removeEventListener('dragover', this.__transformCompDragHandler);
      this.__transformCompDragHandler = null;
    }
    if (this.__transformCompResizeHandler) {
      window.removeEventListener('resize', this.__transformCompResizeHandler);
      this.__transformCompResizeHandler = null;
    }
    removePortalColumns(this);
    return previousDestroy.call(this);
  };

  window.__verifyBattlefieldTransformCompensationFinal = () => {
    const ghost = document.querySelector('#drag-ghost')?.getBoundingClientRect();
    const left = document.querySelector('.bg-layer-left-column')?.getBoundingClientRect();
    const right = document.querySelector('.bg-layer-right-column')?.getBoundingClientRect();
    return {
      enabled: true,
      ghost: ghost ? centerOf(ghost) : null,
      left: left ? { left: left.left, top: left.top, bottom: left.bottom } : null,
      right: right ? { right: right.right, top: right.top, bottom: right.bottom } : null,
      viewport: { width: window.innerWidth, height: window.innerHeight },
    };
  };
}

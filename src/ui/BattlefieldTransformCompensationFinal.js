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
 * 不猜祖先是哪一层，直接测量元素的 100 CSS px 在屏幕上移动了多少像素，
 * 再把 clientX/clientY 反算回元素实际使用的局部坐标。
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

function alignColumnToViewport(column, side) {
  if (!column) return;
  const computed = getComputedStyle(column);
  if (!column.dataset.viewportBaseWidth) {
    column.dataset.viewportBaseWidth = String(
      Math.max(1, Number.parseFloat(computed.width) || column.offsetWidth || 240),
    );
  }
  const baseWidth = Math.max(1, Number.parseFloat(column.dataset.viewportBaseWidth) || 240);
  const targetHeight = Math.max(1, window.innerHeight);

  column.style.setProperty('position', 'fixed', 'important');
  column.style.setProperty('right', 'auto', 'important');
  column.style.setProperty('bottom', 'auto', 'important');
  column.style.setProperty('transform', 'none', 'important');
  column.style.setProperty('width', `${baseWidth}px`, 'important');
  column.style.setProperty('height', `${targetHeight}px`, 'important');
  column.style.setProperty('left', '0px', 'important');
  column.style.setProperty('top', '0px', 'important');

  /*
   * 直接用元素自身屏幕尺寸反推真实缩放，不再依赖寻找 transformed ancestor。
   * 例如页面被 scale(.91) 后，864 CSS px 实际只显示 786.24 px；这里会测得 .91，
   * 再把 CSS 高度补偿到 864/.91，使最终屏幕高度仍为 864。
   */
  let rect = column.getBoundingClientRect();
  const screenScaleX = Math.max(0.001, rect.width / baseWidth);
  const screenScaleY = Math.max(0.001, rect.height / targetHeight);
  column.style.setProperty('width', `${baseWidth / screenScaleX}px`, 'important');
  column.style.setProperty('height', `${targetHeight / screenScaleY}px`, 'important');

  const map = measureElementCoordinateSystem(column);
  rect = column.getBoundingClientRect();
  let localLeft = side === 'right'
    ? (window.innerWidth - rect.right) / map.scaleX
    : -rect.left / map.scaleX;
  let localTop = -rect.top / map.scaleY;
  column.style.setProperty('left', `${localLeft}px`, 'important');
  column.style.setProperty('top', `${localTop}px`, 'important');

  /* 屏幕空间闭环，吸收亚像素、边框和复合缩放误差。 */
  rect = column.getBoundingClientRect();
  localLeft += side === 'right'
    ? (window.innerWidth - rect.right) / map.scaleX
    : -rect.left / map.scaleX;
  localTop += -rect.top / map.scaleY;
  column.style.setProperty('left', `${localLeft}px`, 'important');
  column.style.setProperty('top', `${localTop}px`, 'important');
}

function alignColumns() {
  alignColumnToViewport(document.querySelector('.bg-layer-left-column'), 'left');
  alignColumnToViewport(document.querySelector('.bg-layer-right-column'), 'right');
}

function scheduleColumnAlignment() {
  /* MutationObserver 比测试/浏览器下一帧更早执行；先同步对齐，再做两帧兜底。 */
  alignColumns();
  requestAnimationFrame(() => {
    alignColumns();
    requestAnimationFrame(alignColumns);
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

  if (view.__transformCompResizeHandler) {
    window.removeEventListener('resize', view.__transformCompResizeHandler);
  }
  window.addEventListener('resize', scheduleColumnAlignment);
  view.__transformCompResizeHandler = scheduleColumnAlignment;

  view.__transformCompObserver?.disconnect();
  const pageRoot = document.querySelector('.battle-page');
  if (pageRoot) {
    const observer = new MutationObserver(scheduleColumnAlignment);
    observer.observe(pageRoot, {
      attributes: true,
      attributeFilter: ['style', 'class'],
    });
    view.__transformCompObserver = observer;
  }

  scheduleColumnAlignment();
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
    this.__transformCompObserver?.disconnect();
    this.__transformCompObserver = null;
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

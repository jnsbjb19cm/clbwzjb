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

  /* 一次屏幕空间闭环修正，吸收边框、transform-origin 和亚像素误差。 */
  const rect = ghost.getBoundingClientRect();
  const center = centerOf(rect);
  localX += (finite(clientX) - center.x) / map.scaleX;
  localY += (finite(clientY) - center.y) / map.scaleY;
  ghost.style.setProperty('left', `${localX}px`, 'important');
  ghost.style.setProperty('top', `${localY}px`, 'important');
  ghost.dataset.pointerX = String(clientX);
  ghost.dataset.pointerY = String(clientY);
}

function transformedAncestorScale(element) {
  let scaleX = 1;
  let scaleY = 1;
  let node = element?.parentElement;
  while (node && node !== document.body) {
    const style = getComputedStyle(node);
    if (style.transform && style.transform !== 'none') {
      const rect = node.getBoundingClientRect();
      const width = Math.max(1, node.offsetWidth || node.clientWidth || rect.width);
      const height = Math.max(1, node.offsetHeight || node.clientHeight || rect.height);
      scaleX *= Math.max(0.001, rect.width / width);
      scaleY *= Math.max(0.001, rect.height / height);
    }
    node = node.parentElement;
  }
  return { scaleX, scaleY };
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
  const { scaleX, scaleY } = transformedAncestorScale(column);

  column.style.setProperty('position', 'fixed', 'important');
  column.style.setProperty('right', 'auto', 'important');
  column.style.setProperty('bottom', 'auto', 'important');
  column.style.setProperty('width', `${baseWidth / scaleX}px`, 'important');
  column.style.setProperty('height', `${window.innerHeight / scaleY}px`, 'important');
  column.style.setProperty('left', '0px', 'important');
  column.style.setProperty('top', '0px', 'important');

  let rect = column.getBoundingClientRect();
  let left = (side === 'right' ? window.innerWidth - rect.right : -rect.left) / scaleX;
  let top = -rect.top / scaleY;
  column.style.setProperty('left', `${left}px`, 'important');
  column.style.setProperty('top', `${top}px`, 'important');

  /* 二次闭环，确保 transformed ancestor 和小数缩放下仍贴 0/viewport 边。 */
  rect = column.getBoundingClientRect();
  left += (side === 'right' ? window.innerWidth - rect.right : -rect.left) / scaleX;
  top += -rect.top / scaleY;
  column.style.setProperty('left', `${left}px`, 'important');
  column.style.setProperty('top', `${top}px`, 'important');
}

function alignColumns() {
  alignColumnToViewport(document.querySelector('.bg-layer-left-column'), 'left');
  alignColumnToViewport(document.querySelector('.bg-layer-right-column'), 'right');
}

function scheduleColumnAlignment() {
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
  const resizeHandler = scheduleColumnAlignment;
  window.addEventListener('resize', resizeHandler);
  view.__transformCompResizeHandler = resizeHandler;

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

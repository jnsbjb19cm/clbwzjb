import { BattleView } from './BattleView.js';

const PATCH_FLAG = Symbol.for('clbwzzz.pvpReferenceGeometryFinalFix');
const REFERENCE_RECT = Object.freeze({
  left: 0.092,
  top: 0.233,
  width: 0.78,
  height: 0.613,
});

function setPx(element, property, value) {
  element.style.setProperty(property, `${Number(value).toFixed(4)}px`, 'important');
}

function applyReferenceRect(view, root = view?.viewRoot) {
  if (!view?.pvp) return null;
  const field = root?.querySelector?.('.battlefield-wrap');
  if (!(field instanceof HTMLElement)) return null;

  const width = window.innerWidth * REFERENCE_RECT.width;
  const height = window.innerHeight * REFERENCE_RECT.height;
  const left = window.innerWidth * REFERENCE_RECT.left;
  const top = window.innerHeight * REFERENCE_RECT.top;

  /*
   * 12x5 是逻辑网格，不再为了“单格必须正方形”把整张棋盘重新 contain/居中。
   * 参考图给的是完整矩形：9.2% / 23.3% / 78% / 61.3%。
   * 旧 Round3 desiredReferenceRect() 会先取 min(width/12,height/5)，再把较短的一边
   * 居中，因此 1600x900 时 top 从 209.7px 漂成 225.55px (25.06%)。
   */
  field.style.setProperty('position', 'fixed', 'important');
  field.style.setProperty('inset', 'auto', 'important');
  field.style.setProperty('right', 'auto', 'important');
  field.style.setProperty('bottom', 'auto', 'important');
  field.style.setProperty('transform', 'none', 'important');
  field.style.setProperty('transform-origin', '0 0', 'important');
  setPx(field, 'left', left);
  setPx(field, 'top', top);
  setPx(field, 'width', width);
  setPx(field, 'height', height);

  const rect = field.getBoundingClientRect();
  field.dataset.pvpExactReference = 'true';
  field.dataset.pvpExactLeft = rect.left.toFixed(3);
  field.dataset.pvpExactTop = rect.top.toFixed(3);
  field.dataset.pvpExactWidth = rect.width.toFixed(3);
  field.dataset.pvpExactHeight = rect.height.toFixed(3);
  return rect;
}

function scheduleFinalReferenceFit(view, root = view?.viewRoot) {
  if (!view?.pvp) return;
  if (view.__pvpExactReferenceRaf) cancelAnimationFrame(view.__pvpExactReferenceRaf);
  view.__pvpExactReferenceRaf = requestAnimationFrame(() => {
    view.__pvpExactReferenceRaf = requestAnimationFrame(() => {
      view.__pvpExactReferenceRaf = requestAnimationFrame(() => {
        view.__pvpExactReferenceRaf = null;
        applyReferenceRect(view, root);
      });
    });
  });
}

function installForView(view, root) {
  if (!view?.pvp) return;
  applyReferenceRect(view, root);
  scheduleFinalReferenceFit(view, root);
  if (view.__pvpExactReferenceHandler) return;

  view.__pvpExactReferenceHandler = () => scheduleFinalReferenceFit(view, view.viewRoot);
  window.addEventListener('resize', view.__pvpExactReferenceHandler, { passive: true });
  window.addEventListener('orientationchange', view.__pvpExactReferenceHandler, { passive: true });
  document.addEventListener('fullscreenchange', view.__pvpExactReferenceHandler);
  window.visualViewport?.addEventListener?.('resize', view.__pvpExactReferenceHandler, { passive: true });
}

function cleanupForView(view) {
  if (view.__pvpExactReferenceRaf) cancelAnimationFrame(view.__pvpExactReferenceRaf);
  view.__pvpExactReferenceRaf = null;
  const handler = view.__pvpExactReferenceHandler;
  if (!handler) return;
  window.removeEventListener('resize', handler);
  window.removeEventListener('orientationchange', handler);
  document.removeEventListener('fullscreenchange', handler);
  window.visualViewport?.removeEventListener?.('resize', handler);
  view.__pvpExactReferenceHandler = null;
}

export function installPvpReferenceGeometryFinalFix() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousRenderBattle = BattleView.prototype.renderBattle;
  BattleView.prototype.renderBattle = async function renderBattleWithExactPvpReference(root) {
    const result = await previousRenderBattle.call(this, root);
    installForView(this, root);
    return result;
  };

  const previousFitBattleScale = BattleView.prototype.fitBattleScale;
  BattleView.prototype.fitBattleScale = function fitBattleScaleWithExactPvpReference(root) {
    const result = previousFitBattleScale.call(this, root);
    if (this.pvp) {
      applyReferenceRect(this, root);
      scheduleFinalReferenceFit(this, root);
    }
    return result;
  };

  const previousDestroy = BattleView.prototype.destroy;
  BattleView.prototype.destroy = function destroyExactPvpReference() {
    cleanupForView(this);
    return previousDestroy.call(this);
  };

  window.__verifyPvpReferenceGeometryFinalFix = () => {
    const field = document.querySelector('.pvp-wilderness-battle .battlefield-wrap')
      ?? document.querySelector('.battlefield-wrap');
    const rect = field?.getBoundingClientRect?.();
    return {
      enabled: Boolean(field?.dataset?.pvpExactReference === 'true'),
      target: { ...REFERENCE_RECT },
      actual: rect ? {
        left: rect.left / Math.max(1, window.innerWidth),
        top: rect.top / Math.max(1, window.innerHeight),
        width: rect.width / Math.max(1, window.innerWidth),
        height: rect.height / Math.max(1, window.innerHeight),
      } : null,
    };
  };
}

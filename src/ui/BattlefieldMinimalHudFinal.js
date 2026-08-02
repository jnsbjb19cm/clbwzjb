import { audio } from '../core/AudioManager.js';
import { BattleView } from './BattleView.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battlefieldMinimalHudFinal');

function updatePlaceButton(view, root) {
  const button = root?.querySelector?.('#battle-place');
  if (!(button instanceof HTMLButtonElement)) return;

  const placing = Boolean(
    view.engine?.status === 'playing'
      && view.engine?.placingActive
      && Number.isInteger(view.engine?.selectedHandIndex),
  );

  button.classList.toggle('active', placing);
  button.setAttribute('aria-pressed', placing ? 'true' : 'false');
  button.title = placing
    ? '已进入放置模式：点击蓝色目标格放置卡牌'
    : '先选择上方卡牌，再点击战场格子放置';
}

function installMinimalHud(view, root) {
  const fab = root?.querySelector?.('.battle-fab');
  const settingsButton = root?.querySelector?.('#battle-settings');
  if (!(fab instanceof HTMLElement)) return;

  let placeButton = root.querySelector('#battle-place');
  if (!placeButton && settingsButton instanceof HTMLButtonElement) {
    placeButton = settingsButton.cloneNode(true);
    placeButton.id = 'battle-place';
    placeButton.textContent = '放置';
    placeButton.removeAttribute('aria-expanded');
    settingsButton.replaceWith(placeButton);

    placeButton.addEventListener('click', () => {
      audio.playSfx('click');
      if (!view.engine || view.engine.status !== 'playing') return;

      if (
        view.engine.placingActive
        && Number.isInteger(view.engine.selectedHandIndex)
      ) {
        view.engine.lastDeployError = '';
        view.syncPlaceGridOverlay(root);
        updatePlaceButton(view, root);
        return;
      }

      view.engine.lastDeployError = '请先选择上方卡牌，再点击战场格子放置';
      view.lastInfoKey = '';
      view.renderCardInfo(root);
      updatePlaceButton(view, root);
    });
  }

  const exitButton = root.querySelector('#battle-back');
  const skillButton = root.querySelector('#battle-skill');
  placeButton = root.querySelector('#battle-place');

  /* 参考战斗画面只保留：退出、技能、放置。移动节点不会丢失原按钮监听。 */
  for (const button of [exitButton, skillButton, placeButton]) {
    if (button) fab.append(button);
  }

  root.querySelector('#settings-panel')?.classList.add('hidden');
  root.querySelector('.battle-immersive-page')?.classList.add('battle-minimal-hud-ready');
  updatePlaceButton(view, root);
}

export function installBattlefieldMinimalHudFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const originalRenderBattle = BattleView.prototype.renderBattle;
  BattleView.prototype.renderBattle = async function renderBattleWithMinimalHud(root) {
    const result = await originalRenderBattle.call(this, root);
    installMinimalHud(this, root);
    requestAnimationFrame(() => installMinimalHud(this, root));
    return result;
  };

  const originalSyncPlaceGridOverlay = BattleView.prototype.syncPlaceGridOverlay;
  BattleView.prototype.syncPlaceGridOverlay = function syncGridWithPlaceButton(root) {
    const result = originalSyncPlaceGridOverlay.call(this, root);
    updatePlaceButton(this, root);
    return result;
  };

  const originalRenderHand = BattleView.prototype.renderHand;
  BattleView.prototype.renderHand = function renderHandWithPlaceButton(root) {
    const result = originalRenderHand.call(this, root);
    updatePlaceButton(this, root);
    return result;
  };

  window.__verifyBattlefieldMinimalHudFinal = () => ({
    bottomNavHidden: getComputedStyle(document.querySelector('.bottom-nav')).display === 'none',
    placeButton: Boolean(document.querySelector('#battle-place')),
    settingsButtonRemoved: !document.querySelector('#battle-settings'),
    actions: [...document.querySelectorAll('.battle-fab > button')].map((button) => button.textContent.trim()),
    leftColumn: document.querySelector('.bg-layer-left-column')?.getBoundingClientRect?.() ?? null,
    rightColumn: document.querySelector('.bg-layer-right-column')?.getBoundingClientRect?.() ?? null,
  });
}

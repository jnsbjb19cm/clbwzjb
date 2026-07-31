import { audio } from '../core/AudioManager.js';
import { App } from './App.js';
import { BagView } from './BagView.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battleRoomPolish');
const ROOM_SELECTOR = '.game-room.room-rebuild';

let currentApp = null;

function syncRoomMode(room) {
  const pveLike = Boolean(room.querySelector('.room-right-side .question-mark'));
  room.classList.add('room-polish');
  room.classList.toggle('room-pve-like', pveLike);
  room.classList.toggle('room-pvp-like', !pveLike);
}

function verifyPolish(room = document.querySelector(ROOM_SELECTOR)) {
  if (!(room instanceof HTMLElement)) {
    return { ok: false, errors: ['未找到准备房'] };
  }

  const errors = [];
  const roomRect = room.getBoundingClientRect();
  const left = room.querySelector('.room-left-side')?.getBoundingClientRect();
  const right = room.querySelector('.room-right-side')?.getBoundingClientRect();
  const vs = room.querySelector('.room-vs')?.getBoundingClientRect();
  const fontSize = Number.parseFloat(getComputedStyle(room).fontSize || '0');

  if (fontSize < 12) errors.push(`准备房基础字号过小：${fontSize}px`);
  if (left && right && Math.abs(left.width - right.width) > 4) {
    errors.push(`左右阵营宽度不一致：${left.width.toFixed(1)} / ${right.width.toFixed(1)}`);
  }
  if (vs) {
    const roomCenter = roomRect.left + roomRect.width / 2;
    const vsCenter = vs.left + vs.width / 2;
    if (Math.abs(roomCenter - vsCenter) > roomRect.width * 0.025) {
      errors.push(`VS 未居中：偏差 ${Math.round(vsCenter - roomCenter)}px`);
    }
  }
  if (room.classList.contains('room-pve-like')) {
    const teamButton = room.querySelector('.team-btn');
    if (teamButton && getComputedStyle(teamButton).display !== 'none') {
      errors.push('PVE/BOSS 房间仍显示换队按钮');
    }
  }

  const more = room.querySelector('.more-dropdown');
  if (more && getComputedStyle(more).display !== 'none') {
    const moreRect = more.getBoundingClientRect();
    if (moreRect.height > roomRect.height * 0.16) {
      errors.push(`设置菜单异常过高：${moreRect.height.toFixed(1)}px`);
    }
  }

  const result = { ok: errors.length === 0, errors };
  room.dataset.roomPolishVerify = result.ok ? 'pass' : 'fail';
  if (!result.ok) console.warn('[RoomPolishVerify]', ...errors);
  return result;
}

function closeRoomToolOverlay(room) {
  const overlay = room?.querySelector('.room-tool-overlay');
  overlay?.remove();
  room?.classList.remove('room-tool-open');
}

function openBagOverlay(app) {
  const room = document.querySelector(ROOM_SELECTOR);
  if (!app || !(room instanceof HTMLElement)) return;

  closeRoomToolOverlay(room);
  audio.playSfx('click');

  const overlay = document.createElement('section');
  overlay.className = 'room-tool-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', '背包');
  overlay.innerHTML = `
    <div class="room-tool-window">
      <button type="button" class="room-tool-close" aria-label="关闭背包">×</button>
      <div class="room-tool-content"></div>
    </div>
  `;
  room.appendChild(overlay);
  room.classList.add('room-tool-open');

  const close = () => closeRoomToolOverlay(room);
  overlay.querySelector('.room-tool-close')?.addEventListener('click', close);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });

  const content = overlay.querySelector('.room-tool-content');
  const bag = new BagView(
    app.itemDb,
    app.inventory,
    app.db,
    app.cardInventory,
    app.player,
    {
      onPlayerUpdate: () => app.updatePlayerDisplay(),
      onNavigate: (route, options) => {
        close();
        app.navigate(route, options);
      },
    },
  );
  bag.render(content);
  requestAnimationFrame(() => verifyPolish(room));
}

function scanRooms() {
  document.querySelectorAll(ROOM_SELECTOR).forEach((room) => {
    syncRoomMode(room);
    requestAnimationFrame(() => verifyPolish(room));
  });
}

export function installBattleRoomPolish() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const originalMount = App.prototype.mount;
  App.prototype.mount = function mountWithRoomPolish(...args) {
    currentApp = this;
    return originalMount.apply(this, args);
  };

  /* 捕获阶段拦截背包按钮，阻止 DeckSelectView 的旧页面跳转监听器执行。 */
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const bagButton = target?.closest(`${ROOM_SELECTOR} .bottom-btn[data-action="bag"]`);
    if (!bagButton) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    openBagOverlay(currentApp);
  }, true);

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const room = document.querySelector(ROOM_SELECTOR);
    if (room?.querySelector('.room-tool-overlay')) {
      event.preventDefault();
      closeRoomToolOverlay(room);
    }
  });

  let scheduled = false;
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      scanRooms();
    });
  };

  const observer = new MutationObserver(schedule);
  const start = () => {
    scanRooms();
    observer.observe(document.documentElement, { childList: true, subtree: true });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }

  window.__verifyBattleRoomPolish = () => verifyPolish();
}

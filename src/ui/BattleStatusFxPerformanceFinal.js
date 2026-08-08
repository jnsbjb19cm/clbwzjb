import { unitAnimPlayer } from '../battle/UnitAnimPlayer.js';
import { BattleRenderer } from '../battle/BattleRenderer.js';
import { installBattlefieldViewportFxFinal } from './BattlefieldViewportFxFinal.js';
import { installUnitAnimationViewportFinal } from './UnitAnimationViewportFinal.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battleStatusFxPerformanceFinal');
const MAX_MASK_CACHE = 16;
const cacheByRenderer = new WeakMap();
let allocations = 0;
let reuses = 0;

const STATUS_PALETTE = Object.freeze({
  frozen: Object.freeze({ tint: '#2878d8', rim: '#bdeaff', alpha: 0.9 }),
  slowed: Object.freeze({ tint: '#6fa6c5', rim: '#d5efff', alpha: 0.42 }),
  poisoned: Object.freeze({ tint: '#66743a', rim: '#9a9b58', alpha: 0.68 }),
  burning: Object.freeze({ tint: '#b65a32', rim: '#ff9b52', alpha: 0.42 }),
  stunned: Object.freeze({ tint: '#e9c84f', rim: '#fff1a2', alpha: 0.9 }),
});

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function getMaskCanvas(renderer, width, height) {
  let cache = cacheByRenderer.get(renderer);
  if (!cache) {
    cache = new Map();
    cacheByRenderer.set(renderer, cache);
  }
  const key = `${width}x${height}`;
  let canvas = cache.get(key);
  if (canvas) {
    reuses += 1;
    // LRU：最近使用的尺寸移到末尾。
    cache.delete(key);
    cache.set(key, canvas);
    return canvas;
  }

  canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  cache.set(key, canvas);
  allocations += 1;

  while (cache.size > MAX_MASK_CACHE) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
  return canvas;
}

/**
 * 用单位当前动画帧做精确轮廓染色。
 * source-atop 保留眼睛、纹理和明暗，避免旧版 source-in 把单位压成一整块无细节纯色。
 */
function drawUnitTint(renderer, ctx, unit, engine, layout, color, tintAlpha, drawAlpha = 1) {
  const { portraitX, portraitY, portraitW, portraitH, flipX } = layout;
  const width = Math.max(8, Math.ceil(portraitW));
  const height = Math.max(8, Math.ceil(portraitH));
  const canvas = getMaskCanvas(renderer, width, height);
  const offscreen = canvas.getContext('2d');

  offscreen.setTransform(1, 0, 0, 1, 0, 0);
  offscreen.globalAlpha = 1;
  offscreen.globalCompositeOperation = 'source-over';
  offscreen.clearRect(0, 0, width, height);
  unitAnimPlayer.draw(offscreen, unit, engine, 0, 0, width, height, {
    flipX,
    advanceClock: false,
  });
  offscreen.globalCompositeOperation = 'source-atop';
  offscreen.globalAlpha = Math.max(0, Math.min(1, tintAlpha));
  offscreen.fillStyle = color;
  offscreen.fillRect(0, 0, width, height);
  offscreen.globalAlpha = 1;
  offscreen.globalCompositeOperation = 'source-over';

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, drawAlpha));
  ctx.drawImage(canvas, portraitX, portraitY, portraitW, portraitH);
  ctx.restore();
}

function drawFallbackCircle(ctx, cx, cy, radius, color, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStatusRing(ctx, cx, cy, rx, ry, color, alpha, width = 2) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawIceAccent(ctx, cx, footY, circleSize) {
  const palette = STATUS_PALETTE.frozen;
  drawStatusRing(ctx, cx, footY - circleSize * 0.08, circleSize * 0.58, circleSize * 0.25, palette.rim, 0.78, 2.4);
  ctx.save();
  ctx.globalAlpha = 0.72;
  ctx.strokeStyle = '#dff7ff';
  ctx.lineWidth = 2;
  for (let i = -2; i <= 2; i++) {
    const x = cx + i * circleSize * 0.19;
    const top = footY - circleSize * (0.28 + (Math.abs(i) % 2) * 0.1);
    ctx.beginPath();
    ctx.moveTo(x, footY - circleSize * 0.02);
    ctx.lineTo(x - circleSize * 0.055, top + circleSize * 0.08);
    ctx.lineTo(x, top);
    ctx.lineTo(x + circleSize * 0.055, top + circleSize * 0.08);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPoisonCloud(ctx, cx, footY, circleSize, phase) {
  const palette = STATUS_PALETTE.poisoned;
  const wobble = Math.sin(phase * 3.2) * circleSize * 0.04;
  const puffs = [
    [-0.34, -0.2, 0.23],
    [-0.08, -0.31, 0.28],
    [0.22, -0.2, 0.24],
    [0.38, -0.08, 0.18],
  ];
  for (const [ox, oy, scale] of puffs) {
    drawFallbackCircle(
      ctx,
      cx + ox * circleSize + wobble,
      footY + oy * circleSize,
      circleSize * scale,
      palette.tint,
      0.16,
    );
  }
  drawStatusRing(
    ctx,
    cx,
    footY - circleSize * 0.04,
    circleSize * 0.55,
    circleSize * 0.22,
    palette.rim,
    0.58,
    2,
  );
}

function drawBurnAccent(ctx, cx, footY, circleSize, phase) {
  const palette = STATUS_PALETTE.burning;
  const pulse = 0.85 + Math.sin(phase * 7) * 0.12;
  for (let i = -1; i <= 1; i++) {
    const x = cx + i * circleSize * 0.2;
    const r = circleSize * (0.16 + (i === 0 ? 0.05 : 0)) * pulse;
    drawFallbackCircle(ctx, x, footY - circleSize * 0.18, r, palette.tint, 0.13);
    drawStatusRing(ctx, x, footY - circleSize * 0.18, r * 0.72, r, palette.rim, 0.55, 1.6);
  }
}

function drawStunFallback(ctx, cx, cellTop, circleSize, phase) {
  const palette = STATUS_PALETTE.stunned;
  const cy = cellTop + circleSize * 0.16;
  const rot = phase * 4.5;
  drawStatusRing(ctx, cx, cy, circleSize * 0.45, circleSize * 0.15, palette.rim, 0.78, 2.2);
  ctx.save();
  ctx.fillStyle = palette.tint;
  for (let i = 0; i < 3; i++) {
    const angle = rot + i * Math.PI * 2 / 3;
    ctx.globalAlpha = 0.84;
    ctx.beginPath();
    ctx.arc(
      cx + Math.cos(angle) * circleSize * 0.39,
      cy + Math.sin(angle) * circleSize * 0.12,
      Math.max(2.2, circleSize * 0.045),
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();
}

function activeDotKinds(unit, now) {
  return (Array.isArray(unit?.dots) ? unit.dots : [])
    .filter((dot) => finite(dot?.until, -Infinity) > now)
    .map((dot) => String(dot?.kind ?? ''));
}

function drawStatusEffectsCached(ctx, unit, engine, layout) {
  const { cellTop, cx, footY, circleSize } = layout;
  const now = finite(engine?.time);
  const frozen = Boolean(unit.frozenUntil && now < unit.frozenUntil);
  const stunned = Boolean(unit.stunnedUntil && now < unit.stunnedUntil);
  const slowed = Boolean(unit.slowedUntil && now < unit.slowedUntil);
  const dotKinds = activeDotKinds(unit, now);
  // 旧实现把 swallow / abduct / burn 等所有 DOT 都当成“中毒”画成荧光绿，这是错误的。
  const poisoned = dotKinds.includes('poison');
  const burning = dotKinds.includes('burn');

  this._statusFxAudit = {
    frozen,
    stunned,
    slowed,
    poisoned,
    burning,
    dotKinds: [...dotKinds],
    palette: STATUS_PALETTE,
    freezeUsesSkeletonFx: false,
  };

  if (frozen) {
    // 冰冻：单位整体显著蓝化，再叠原始 freeze 骨骼和冰晶边缘。
    drawUnitTint(this, ctx, unit, engine, layout, STATUS_PALETTE.frozen.tint, STATUS_PALETTE.frozen.alpha, 1);
    const drewFreeze = this.drawGlobalFxPack(
      ctx,
      'freeze',
      cx,
      footY - circleSize * 0.48,
      circleSize * 1.72,
      now,
    );
    this._statusFxAudit.freezeUsesSkeletonFx = Boolean(drewFreeze);
    drawIceAccent(ctx, cx, footY, circleSize);
  } else if (slowed) {
    // 减速只做浅蓝冷色覆盖，不能与“完全冰冻”混为同一种视觉。
    drawUnitTint(this, ctx, unit, engine, layout, STATUS_PALETTE.slowed.tint, STATUS_PALETTE.slowed.alpha, 0.88);
    drawStatusRing(
      ctx,
      cx,
      footY - circleSize * 0.03,
      circleSize * 0.48,
      circleSize * 0.18,
      STATUS_PALETTE.slowed.rim,
      0.45,
      1.5,
    );
  }

  if (poisoned) {
    // 中毒：土/苔绿色，不再使用旧版鲜亮荧光绿和 emoji。
    if (!frozen) {
      drawUnitTint(this, ctx, unit, engine, layout, STATUS_PALETTE.poisoned.tint, STATUS_PALETTE.poisoned.alpha, 0.9);
    }
    drawPoisonCloud(ctx, cx, footY, circleSize, now);
  }

  if (burning) {
    // 灼烧与中毒分开表现；不能再因为“都是 DOT”被误画成毒绿色。
    if (!frozen && !poisoned) {
      drawUnitTint(this, ctx, unit, engine, layout, STATUS_PALETTE.burning.tint, STATUS_PALETTE.burning.alpha, 0.86);
    }
    drawBurnAccent(ctx, cx, footY, circleSize, now);
  }

  if (stunned) {
    if (!this.drawGlobalFxPack(ctx, 'vertigo', cx, cellTop + 8, circleSize * 1.9, now)) {
      drawStunFallback(ctx, cx, cellTop, circleSize, now);
    }
  }
}

export function installBattleStatusFxPerformanceFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  // 最终视觉补丁都在 CoordinateAuthorityFinal 之后安装：
  // 1) 全屏技能覆盖整个战斗视口；2) 攻击动画允许越过 12x5 逻辑网格边界。
  installBattlefieldViewportFxFinal();
  installUnitAnimationViewportFinal();
  BattleRenderer.prototype.drawStatusEffects = drawStatusEffectsCached;

  window.__verifyBattleStatusFxPerformanceFinal = () => {
    const field = document.querySelector('.battlefield-wrap');
    const view = field?.__battleView ?? document.querySelector('.game-container')?.__battleView;
    return {
      enabled: true,
      allocations,
      reuses,
      maxCachedSizesPerRenderer: MAX_MASK_CACHE,
      resizesEveryFrame: false,
      palette: STATUS_PALETTE,
      lastAudit: view?.renderer?._statusFxAudit ?? null,
    };
  };
}

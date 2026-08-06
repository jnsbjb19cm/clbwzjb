import { unitAnimPlayer } from '../battle/UnitAnimPlayer.js';
import { BattleRenderer } from '../battle/BattleRenderer.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battleStatusFxPerformanceFinal');
const MAX_MASK_CACHE = 16;
const cacheByRenderer = new WeakMap();
let allocations = 0;
let reuses = 0;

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

function drawUnitMask(renderer, ctx, unit, engine, layout, alpha) {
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
  offscreen.globalCompositeOperation = 'source-in';
  offscreen.fillStyle = '#143c8c';
  offscreen.fillRect(0, 0, width, height);
  offscreen.globalCompositeOperation = 'source-over';

  ctx.save();
  ctx.globalAlpha = alpha;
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

function drawStatusEffectsCached(ctx, unit, engine, layout) {
  const { cellTop, cx, footY, circleSize } = layout;
  const now = engine.time;
  const frozen = unit.frozenUntil && now < unit.frozenUntil;
  const stunned = unit.stunnedUntil && now < unit.stunnedUntil;
  const slowed = unit.slowedUntil && now < unit.slowedUntil;
  const poisoned = Array.isArray(unit.dots) && unit.dots.some((dot) => dot.until > now);

  if (frozen) {
    drawUnitMask(this, ctx, unit, engine, layout, 0.5);
    if (!this.drawGlobalFxPack(ctx, 'freeze', cx, footY - circleSize * 0.5, circleSize * 1.5, now)) {
      drawFallbackCircle(ctx, cx, footY - circleSize * 0.1, circleSize * 0.62, '#7fd4ff', 0.32);
      ctx.fillStyle = '#eaf8ff';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('❄', cx, cellTop + 16);
    }
  } else if (slowed) {
    drawUnitMask(this, ctx, unit, engine, layout, 0.3);
    ctx.fillStyle = '#cfe3ee';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('❄', cx, cellTop + 16);
  }

  if (stunned) {
    if (!this.drawGlobalFxPack(ctx, 'vertigo', cx, cellTop + 8, circleSize * 1.9, now)) {
      drawFallbackCircle(ctx, cx, footY - circleSize * 0.1, circleSize * 0.62, '#ffd94d', 0.3);
      ctx.fillStyle = '#ffe27a';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('💫', cx, cellTop + 16);
    }
  }

  if (poisoned) {
    drawFallbackCircle(ctx, cx, footY - circleSize * 0.1, circleSize * 0.5, '#7fe06a', 0.3);
    ctx.fillStyle = '#b6f2a0';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('☠', cx, cellTop + 16);
  }
}

export function installBattleStatusFxPerformanceFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  BattleRenderer.prototype.drawStatusEffects = drawStatusEffectsCached;

  window.__verifyBattleStatusFxPerformanceFinal = () => ({
    enabled: true,
    allocations,
    reuses,
    maxCachedSizesPerRenderer: MAX_MASK_CACHE,
    resizesEveryFrame: false,
  });
}

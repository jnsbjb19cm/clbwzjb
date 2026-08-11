import {
  isEffectivelyFlying,
  unitAnimPlayer,
} from '../battle/UnitAnimPlayer.js';
import {
  drawOffsetYForUnit,
  FOOT_ANCHOR_RES,
  resNum,
} from '../battle/unitDisplayTuning.js';
import {
  isAttackAnimationState,
  isOverflowAnimationState,
} from '../battle/AnimationViewportPolicy.js';
import { installBattlefieldVisibleGridMapFinal } from './BattlefieldVisibleGridMapFinal.js';

const PATCH_FLAG = Symbol.for('clbwzzz.unitAnimationViewportFinal');
const ACTION_MIN_FRAME_RATE = 24;

export function isOverflowActionState(state) {
  return isOverflowAnimationState(state);
}

function frameRateForState(anim, state) {
  const nativeRate = Math.max(1, Number(anim?.frameRate) || 12);
  if (isAttackAnimationState(state) || state === 'secondAttackStatus') {
    return Math.max(ACTION_MIN_FRAME_RATE, nativeRate);
  }
  return nativeRate;
}

function footFracFor(pack, state) {
  const drawFootY = pack?.meta?.drawFootY;
  if (drawFootY) {
    const exact = Number(drawFootY[state]);
    if (Number.isFinite(exact)) return exact;
    const idle = Number(drawFootY.default);
    if (Number.isFinite(idle)) return idle;
    const flying = Number(drawFootY.flying);
    if (Number.isFinite(flying)) return flying;
  }
  const bounds = pack?.meta?.uniformBounds;
  const frameH = Number(pack?.meta?.frameH) || 1;
  return bounds ? (bounds.bottom + 1) / frameH : 0.88;
}

function transformedDestination(ctx, dx, dy, dw, dh) {
  const matrix = ctx?.getTransform?.();
  const a = Number(matrix?.a);
  const d = Number(matrix?.d);
  const e = Number(matrix?.e);
  const f = Number(matrix?.f);
  const sx = Number.isFinite(a) ? a : 1;
  const sy = Number.isFinite(d) ? d : 1;
  const tx = Number.isFinite(e) ? e : 0;
  const ty = Number.isFinite(f) ? f : 0;
  const x1 = dx * sx + tx;
  const x2 = (dx + dw) * sx + tx;
  const y1 = dy * sy + ty;
  const y2 = (dy + dh) * sy + ty;
  return {
    left: Math.min(x1, x2),
    right: Math.max(x1, x2),
    top: Math.min(y1, y2),
    bottom: Math.max(y1, y2),
  };
}

/**
 * 所有单位动画统一采用“完整 source frame + 稳定人物锚点”。
 * uniformBounds 只负责人物本体缩放和脚点锚定；真正绘制永远取完整 frame。
 */
function drawFullSourceFrame(player, ctx, unit, engine, pack, state, boxX, boxY, boxW, boxH, {
  flipX = false,
  footY = null,
  advanceClock = true,
} = {}) {
  const anim = pack?.meta?.animations?.[state];
  if (!anim?.frames?.length) return false;

  const frameRate = frameRateForState(anim, state);
  const frameDuration = 1 / frameRate;
  const clockKey = `${unit.uid}:${state}`;
  let clock = player.clocks.get(clockKey) ?? 0;

  if (advanceClock) {
    const now = Number(engine?.time) || 0;
    const previous = player.lastDrawTimes.get(unit.uid);
    let delta = previous == null ? 0 : Math.max(0, now - previous);
    player.lastDrawTimes.set(unit.uid, now);

    if (state === 'death' && unit._deathAnimStartedAt != null && unit._deathUntil) {
      const visibleDuration = Math.max(0.001, unit._deathUntil - unit._deathAnimStartedAt);
      const sourceDuration = Math.max(0.001, anim.frames.length / frameRate);
      delta *= sourceDuration / visibleDuration;
    }

    clock += delta;
    player.clocks.set(clockKey, clock);
  }

  const frameCount = anim.frames.length;
  const frameIndex = anim.loop
    ? Math.floor(clock / frameDuration) % frameCount
    : Math.min(frameCount - 1, Math.max(0, Math.floor(clock / frameDuration)));
  const frame = anim.frames[frameIndex];
  if (!frame) return false;

  const frameW = Number(frame.w ?? pack.meta.frameW) || 1;
  const frameH = Number(frame.h ?? pack.meta.frameH) || 1;
  const scaleBounds = pack.meta.uniformBounds ?? {
    left: 0,
    top: 0,
    right: frameW - 1,
    bottom: frameH - 1,
  };
  const scaleW = Math.max(1, scaleBounds.right - scaleBounds.left + 1);
  const scaleH = Math.max(1, scaleBounds.bottom - scaleBounds.top + 1);
  const flying = isEffectivelyFlying(unit);
  const boost = Number(pack.meta.scaleBoost) || 1.12;
  const margin = flying ? 0.94 : 0.98;
  const scale = Math.min(boxW / scaleW, boxH / scaleH) * margin * boost;

  const stableLeft = boxX + (boxW - scaleW * scale) / 2;
  const stableTop = boxY + (boxH - scaleH * scale) / 2;
  const mirroredBoundsLeft = frameW - 1 - scaleBounds.right;
  const sourceBodyLeft = flipX ? mirroredBoundsLeft : scaleBounds.left;
  let dx = stableLeft - sourceBodyLeft * scale;
  let dy = stableTop - scaleBounds.top * scale;

  const footAnchored = FOOT_ANCHOR_RES.has(resNum(unit));
  const offsetY = drawOffsetYForUnit(unit, boxH, { footAnchored, flying });
  const footPad = Number(pack.meta.footOpaqueInset) || 0;
  dy += offsetY;
  if (footY != null) {
    dy = footY
      - footFracFor(pack, state) * frameH * scale
      + offsetY
      + footPad * scale;
  }

  if (!Number.isFinite(dx)) dx = boxX;
  if (!Number.isFinite(dy)) dy = boxY;

  let alpha = 1;
  if (unit._spawnFadeDur) {
    if (unit._spawnFadeStart == null) unit._spawnFadeStart = Number(engine?.time) || 0;
    alpha = Math.min(1, Math.max(
      0,
      ((Number(engine?.time) || 0) - unit._spawnFadeStart) / unit._spawnFadeDur,
    ));
    if (alpha <= 0) return false;
  }

  const srcX = frame.x;
  const srcY = frame.y;
  const dw = frameW * scale;
  const dh = frameH * scale;
  const screenDest = transformedDestination(ctx, dx, dy, dw, dh);
  const canvasW = Number(ctx?.canvas?.width) || 0;
  const canvasH = Number(ctx?.canvas?.height) || 0;
  const viewportContainsDestination = canvasW > 0 && canvasH > 0
    && screenDest.left >= -0.5
    && screenDest.top >= -0.5
    && screenDest.right <= canvasW + 0.5
    && screenDest.bottom <= canvasH + 0.5;

  ctx.save();
  ctx.globalAlpha *= alpha;
  if (flipX) {
    ctx.translate(dx + dw, dy);
    ctx.scale(-1, 1);
    ctx.drawImage(pack.sheet, srcX, srcY, frameW, frameH, 0, 0, dw, dh);
  } else {
    ctx.drawImage(pack.sheet, srcX, srcY, frameW, frameH, dx, dy, dw, dh);
  }
  ctx.restore();

  player.__viewportAttackAudit = {
    res: Number(unit.res),
    state,
    frameIndex,
    frameW,
    frameH,
    sourceW: frameW,
    sourceH: frameH,
    scaleBounds: { ...scaleBounds },
    dx,
    dy,
    dw,
    dh,
    flipX,
    usesFullSourceFrame: true,
    clampsToLogicalGrid: false,
    canvasW,
    canvasH,
    screenDest,
    viewportContainsDestination,
  };
  return true;
}

export function installUnitAnimationViewportFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const originalDraw = unitAnimPlayer.draw.bind(unitAnimPlayer);
  unitAnimPlayer.draw = function drawViewportSafeFullFrame(
    ctx,
    unit,
    engine,
    boxX,
    boxY,
    boxW,
    boxH,
    options = {},
  ) {
    const key = String(unit?.res ?? '');
    const pack = this.ready.get(key);
    if (!pack) return originalDraw(ctx, unit, engine, boxX, boxY, boxW, boxH, options);

    const picked = this.pickDrawState(pack, unit, engine);
    if (!picked?.state || !isOverflowAnimationState(picked.state)) {
      return originalDraw(ctx, unit, engine, boxX, boxY, boxW, boxH, options);
    }

    return drawFullSourceFrame(
      this,
      ctx,
      unit,
      engine,
      pack,
      picked.state,
      boxX,
      boxY,
      boxW,
      boxH,
      options,
    );
  };

  installBattlefieldVisibleGridMapFinal();

  window.__verifyUnitAnimationViewportFinal = () => ({
    enabled: true,
    attackMinFrameRate: ACTION_MIN_FRAME_RATE,
    fullSourceFrameForAllStates: true,
    fullSourceFrameForAttacks: true,
    fullSourceFrameForFirstSpecial: true,
    scaleUsesUniformBounds: true,
    logicalGridClampRemoved: true,
    recognizesHpAttackState: isAttackAnimationState('attacking_100'),
    recognizesAttackAlias: isAttackAnimationState('attack_60'),
    recognizesFlyShoeFirstSpecial: isOverflowAnimationState('secondAttackStatus'),
    supportsIdleOverflow: isOverflowAnimationState('default_100'),
    supportsMovingOverflow: isOverflowAnimationState('moving'),
    supportsDeathOverflow: isOverflowAnimationState('death'),
    lastAttack: unitAnimPlayer.__viewportAttackAudit ?? null,
  });
}

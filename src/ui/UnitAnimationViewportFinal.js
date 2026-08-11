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

/**
 * 所有单位动画统一采用“完整 source frame + 稳定人物锚点”。
 *
 * 过去只有 attacking / secondAttackStatus 走完整源帧；default、moving、stun、death
 * 等状态仍会把 uniformBounds / per-frame bounds 当 source clip，于是同一张卡只要某个状态
 * 的法阵、武器、尾迹或肢体越过人物本体边界，就会出现矩形切断。
 *
 * 现在 uniformBounds 只负责人物本体缩放和脚点锚定；真正绘制永远取完整 frame。
 * 这样不是给蘑菇仙人加特判，而是把所有卡牌的裁切策略统一掉。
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

    // 保留 UnitAnimPlayer 原本的死亡可见时长校准：full-source 修复不能改变死亡节奏。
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
    flipX,
    usesFullSourceFrame: true,
    clampsToLogicalGrid: false,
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

  // 最终可见网格映射必须在全部旧 renderer patch 后安装；完整 source frame 可以越过
  // 12x5 逻辑格，但真正裁剪边界仍然只是整个战斗 viewport canvas。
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
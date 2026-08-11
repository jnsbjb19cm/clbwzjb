import {
  isEffectivelyFlying,
  unitAnimPlayer,
} from '../battle/UnitAnimPlayer.js';
import {
  drawOffsetYForUnit,
  FOOT_ANCHOR_RES,
  resNum,
} from '../battle/unitDisplayTuning.js';
import { installBattlefieldVisibleGridMapFinal } from './BattlefieldVisibleGridMapFinal.js';

const PATCH_FLAG = Symbol.for('clbwzzz.unitAnimationViewportFinal');
const ACTION_MIN_FRAME_RATE = 24;

function isAttackVisualState(state) {
  const key = String(state ?? '');
  return key === 'attacking'
    || key.startsWith('attacking_')
    || key.startsWith('attack_');
}

// Exported for the regression harness. This does not change runtime behaviour;
// it lets the test exercise the exact state gate that decides whether a frame
// may escape the character bounds.
export function isOverflowActionState(state) {
  const key = String(state ?? '');
  return isAttackVisualState(key)
    || key === 'secondAttackStatus';
}

function actionFrameRate(anim) {
  return Math.max(ACTION_MIN_FRAME_RATE, Number(anim?.frameRate) || 12);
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
 * 攻击/首次特殊攻击的可见区域与人物缩放区域必须解耦：
 * - source/draw bounds：完整源帧，保证法杖、法阵、飞鞋怪首次攻击等不再被人物框裁掉；
 * - scale bounds：仍然使用 uniformBounds，人物本体尺寸不会因为大 Debug/安全画布而缩小；
 * - 坐标：允许出现负的 FIELD 坐标。真正裁剪边界是整个战斗视口 Canvas，
 *   12x5 网格的 x=0/y=0 不再是视觉裁剪边界。
 */
function drawOverflowActionFrame(player, ctx, unit, engine, pack, state, boxX, boxY, boxW, boxH, {
  flipX = false,
  footY = null,
  advanceClock = true,
} = {}) {
  const anim = pack?.meta?.animations?.[state];
  if (!anim?.frames?.length) return false;

  const frameRate = actionFrameRate(anim);
  const frameDuration = 1 / frameRate;
  const clockKey = `${unit.uid}:${state}`;
  let clock = player.clocks.get(clockKey) ?? 0;

  if (advanceClock) {
    const now = Number(engine?.time) || 0;
    const previous = player.lastDrawTimes.get(unit.uid);
    const delta = previous == null ? 0 : Math.max(0, now - previous);
    player.lastDrawTimes.set(unit.uid, now);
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
  unitAnimPlayer.draw = function drawOverflowAwareAction(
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
    if (!picked?.state || !isOverflowActionState(picked.state)) {
      return originalDraw(ctx, unit, engine, boxX, boxY, boxW, boxH, options);
    }

    return drawOverflowActionFrame(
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

  // 这个 installer 在 main.js 中最后执行；可见网格映射必须在全部旧 renderer
  // patch 之后安装，才能成为单位/子弹/技能/命中/鼠标的最终坐标来源。
  installBattlefieldVisibleGridMapFinal();

  window.__verifyUnitAnimationViewportFinal = () => ({
    enabled: true,
    attackMinFrameRate: ACTION_MIN_FRAME_RATE,
    fullSourceFrameForAttacks: true,
    fullSourceFrameForFirstSpecial: true,
    scaleUsesUniformBounds: true,
    logicalGridClampRemoved: true,
    recognizesHpAttackState: isAttackVisualState('attacking_100'),
    recognizesAttackAlias: isAttackVisualState('attack_60'),
    recognizesFlyShoeFirstSpecial: isOverflowActionState('secondAttackStatus'),
    ignoresIdleFallback: !isOverflowActionState('default_100'),
    lastAttack: unitAnimPlayer.__viewportAttackAudit ?? null,
  });
}
import {
  CELL_W,
  FIELD_H,
  FIELD_W,
  cellCenterX,
  cellCenterY,
  colFracToX,
  laneFracToY,
} from '../battle/BattleConfig.js';
import { BattleRenderer } from '../battle/BattleRenderer.js';
import { isEffectivelyFlying, unitAnimPlayer } from '../battle/UnitAnimPlayer.js';
import { isDeferredTopLayerUnit, resNum } from '../battle/unitDisplayTuning.js';
import { SpriteAtlas } from '../core/SpriteAtlas.js';
import { skillAnimPlayer } from '../battle/SkillAnimPlayer.js';
import skillPosData from '../data/skillPosition.json' with { type: 'json' };
import { BattleView } from './BattleView.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battlefieldAlignmentAuditFinal');
const UNIT_SCALE = 2.08;
const TOP_LANE_SCALE = 1.94;
const FLYING_SCALE = 1.98;
const LARGE_RES = new Set([35, 55, 56, 57, 114]);
const CACTUS_BULLET_RES = new Set([4, 25]);
const SKILL_POSITION = new Map();
for (const row of skillPosData ?? []) {
  if (row?.position != null) SKILL_POSITION.set(Number(row.cardId), Number(row.position));
}

function displayCompensation(renderer) {
  const canvas = renderer?.canvas;
  const rect = canvas?.getBoundingClientRect?.();
  if (!canvas || !rect?.width || !rect?.height || !canvas.width || !canvas.height) return 1;
  const scaleX = rect.width / canvas.width;
  const scaleY = rect.height / canvas.height;
  return scaleX > 0 ? scaleY / scaleX : 1;
}

function withUndistortedScale(renderer, x, y, scale, draw) {
  const ctx = renderer.ctx;
  const compensateX = displayCompensation(renderer);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(compensateX * scale, scale);
  ctx.translate(-x, -y);
  try {
    return draw();
  } finally {
    ctx.restore();
  }
}

function unitScale(unit, layout) {
  const res = resNum(unit);
  if (layout?.flying || isEffectivelyFlying(unit)) return FLYING_SCALE;
  if (LARGE_RES.has(Number(res))) return 1.86;
  if (Number(unit?.lane) === 0) return TOP_LANE_SCALE;
  return UNIT_SCALE;
}

function recordVisualBounds(renderer, unit, layout, scale) {
  renderer._alignmentAudit ??= [];
  if (renderer._alignmentAudit.length > 240) renderer._alignmentAudit.length = 0;
  const anchorX = layout.cx;
  const anchorY = layout.footY;
  const left = anchorX + (layout.portraitX - anchorX) * scale;
  const top = anchorY + (layout.portraitY - anchorY) * scale;
  const right = left + layout.portraitW * scale;
  const bottom = top + layout.portraitH * scale;
  renderer._alignmentAudit.push({
    uid: unit.uid,
    res: unit.res,
    lane: unit.lane,
    col: unit.col,
    left,
    top,
    right,
    bottom,
    exceedsLogicalField: left < 0 || top < 0 || right > FIELD_W || bottom > FIELD_H,
  });
}

function drawUnitSpriteUndistorted(renderer, ctx, engine, unit, layout, { advanceClock = true } = {}) {
  if (!layout) return false;
  const scale = unitScale(unit, layout);
  recordVisualBounds(renderer, unit, layout, scale);
  return withUndistortedScale(renderer, layout.cx, layout.footY, scale, () => unitAnimPlayer.draw(
    ctx,
    unit,
    engine,
    layout.portraitX,
    layout.portraitY,
    layout.portraitW,
    layout.portraitH,
    {
      flipX: layout.flipX,
      footY: layout.flying ? layout.footY : layout.laneFootY,
      advanceClock,
    },
  ));
}

function sortUnits(units) {
  return [...units].sort((a, b) =>
    a.lane - b.lane
    || a.col - b.col
    || (a.team === 'player' ? 0 : 1) - (b.team === 'player' ? 0 : 1)
    || a.uid - b.uid);
}

function drawUnitsWithVisibleFinalPass(ctx, engine) {
  this._alignmentAudit = [];
  const alive = engine.units.filter(
    (unit) => unit.alive || (unit._deathUntil && engine.time < unit._deathUntil),
  );
  const layouts = new Map();
  for (const unit of alive) {
    const layout = this.computeUnitLayout(engine, unit);
    if (layout) layouts.set(unit, layout);
  }

  const normalGround = sortUnits(alive.filter(
    (unit) => !isEffectivelyFlying(unit) && !isDeferredTopLayerUnit(unit),
  ));
  const aerial = sortUnits(alive.filter((unit) => isEffectivelyFlying(unit)));
  const foreground = sortUnits(alive.filter(
    (unit) => !isEffectivelyFlying(unit) && isDeferredTopLayerUnit(unit),
  ));

  for (const unit of alive) {
    const layout = layouts.get(unit);
    if (layout) this.drawUnitHalo(ctx, unit, layout);
  }
  for (const unit of normalGround) {
    const layout = layouts.get(unit);
    if (layout) this.drawUnitSprite(ctx, engine, unit, layout);
  }

  this.drawProjectiles(ctx, engine);

  for (const unit of aerial) {
    const layout = layouts.get(unit);
    if (layout) this.drawUnitSprite(ctx, engine, unit, layout);
  }
  for (const unit of foreground) {
    const layout = layouts.get(unit);
    if (layout) this.drawUnitSprite(ctx, engine, unit, layout);
  }

  /* 名称、血条和状态最后统一绘制，不再被飞行/前景单位盖住。 */
  for (const unit of alive) {
    const layout = layouts.get(unit);
    if (!layout) continue;
    this.drawUnitCardFace(ctx, unit, layout, engine);
    this.drawUnitUi(ctx, unit, layout, engine);
    unit._prevRenderX = unit.col;
  }
}

function drawProjectilesInSourceLane(ctx, engine) {
  for (const projectile of engine.projectiles ?? []) {
    if (!projectile.launched) continue;
    const drawX = colFracToX(projectile.x);
    const sourceLane = Number.isFinite(Number(projectile.lane))
      ? Number(projectile.lane)
      : Number(projectile.y) || 0;
    const drawY = laneFracToY(sourceLane, projectile.arcOffset ?? 0);
    const visualScale = projectile.trajectory === 'parabola' ? 1.24 : 1.14;

    withUndistortedScale(this, drawX, drawY, visualScale, () => {
      if (projectile.sourceRes != null) {
        const pack = this.bulletAnims.get(String(projectile.sourceRes));
        if (pack?.meta?.animations?.yidong) {
          const size = projectile.trajectory === 'parabola' ? 30 : 24;
          this.drawBulletAnimFrame(
            ctx,
            pack,
            'yidong',
            drawX,
            drawY,
            size,
            projectile.flightT ?? 0,
            projectile.owner === 'enemy',
          );
          return;
        }
        void this.requestBulletAnim(projectile.sourceRes);
      }

      const image = (projectile.sourceRes != null
        ? this.bulletCache.get(projectile.sourceRes)
        : null) ?? this.bulletCache.get('default');
      const size = projectile.trajectory === 'parabola' ? 28 : 22;
      if (image) {
        ctx.save();
        const bulletRes = projectile.sourceRes != null ? Number(projectile.sourceRes) : null;
        let angle;
        if (bulletRes != null && CACTUS_BULLET_RES.has(bulletRes) && projectile.trajectory === 'straight') {
          angle = projectile.owner === 'player' ? 0 : Math.PI;
        } else {
          angle = Math.atan2(projectile.hitCol - projectile.startCol, 0.35);
        }
        ctx.translate(drawX, drawY);
        ctx.rotate(angle);
        SpriteAtlas.draw(ctx, image, -size / 2, -size / 2, size, size);
        ctx.restore();
        return;
      }

      ctx.beginPath();
      ctx.arc(drawX, drawY, 8, 0, Math.PI * 2);
      ctx.fillStyle = projectile.color;
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  }
}

function resolveSkillTarget(effect) {
  const target = effect?.target ?? effect?.targetCell ?? {};
  const lane = Number(
    effect?.targetLane
    ?? effect?.lane
    ?? target?.lane
    ?? target?.row
    ?? 2,
  );
  const col = Number(
    effect?.targetCol
    ?? effect?.col
    ?? target?.col
    ?? target?.column
    ?? 5.5,
  );
  return {
    lane: Number.isFinite(lane) ? lane : 2,
    col: Number.isFinite(col) ? col : 5.5,
  };
}

function drawSkillsAtDeclaredTarget(ctx, engine) {
  for (const effect of engine.skillFx ?? engine.skillEffects ?? []) {
    const target = resolveSkillTarget(effect);
    const positionType = SKILL_POSITION.get(Number(effect.skillId));
    const remain = 1 - effect.t / Math.max(0.001, effect.duration || 1);
    const alpha = effect.t < 0.05 ? effect.t / 0.05 : Math.min(1, remain * 4);
    const fullScreen = effect.fullScreen || positionType === 2;

    if (fullScreen) {
      skillAnimPlayer.drawCover(
        ctx,
        effect.skillId,
        0,
        0,
        FIELD_W,
        FIELD_H,
        effect.t,
        alpha * 0.92,
        effect.loop === true,
      );
      continue;
    }

    let cx = cellCenterX(target.col);
    let cy = cellCenterY(target.lane);
    if (positionType === 5) {
      if (effect.targetBase === 'player' || effect.side === 'player') cx = 4;
      else if (effect.targetBase === 'enemy' || effect.side === 'enemy') cx = FIELD_W - 4;
    } else if (positionType === 6 && Number.isFinite(Number(effect.fixedX))) {
      cx = Number(effect.fixedX);
    }

    const size = CELL_W * Math.max(1.35, 1.35 + (Number(effect.radius) || 0) * 1.35);
    if (positionType === 4) {
      withUndistortedScale(this, cx, cy, 1, () => {
        skillAnimPlayer.draw(ctx, effect.skillId, cx - CELL_W * 0.85, cy, size * 0.9, effect.t, alpha, effect.loop === true);
        skillAnimPlayer.draw(ctx, effect.skillId, cx + CELL_W * 0.85, cy, size * 0.9, effect.t, alpha, effect.loop === true);
      });
      continue;
    }

    withUndistortedScale(this, cx, cy, 1, () => {
      skillAnimPlayer.draw(ctx, effect.skillId, cx, cy, size, effect.t, alpha, effect.loop === true);
    });
  }
}

function alignBaseBars(root) {
  const viewport = root?.querySelector?.('.battle-game-wrap');
  const topUi = root?.querySelector?.('.top-ui');
  const player = root?.querySelector?.('.base-hp-slot.player');
  const enemy = root?.querySelector?.('.base-hp-slot.enemy');
  if (!(viewport instanceof HTMLElement) || !(topUi instanceof HTMLElement)) return;

  const viewportRect = viewport.getBoundingClientRect();
  const topRect = topUi.getBoundingClientRect();
  const leftGap = Math.max(190, Math.min(430, topRect.left - viewportRect.left));
  const rightGap = Math.max(190, Math.min(430, viewportRect.right - topRect.right));

  if (player instanceof HTMLElement) {
    if (player.parentElement !== viewport) viewport.append(player);
    player.style.setProperty('left', '0px', 'important');
    player.style.setProperty('right', 'auto', 'important');
    player.style.setProperty('top', '0px', 'important');
    player.style.setProperty('width', `${leftGap.toFixed(2)}px`, 'important');
  }
  if (enemy instanceof HTMLElement) {
    if (enemy.parentElement !== viewport) viewport.append(enemy);
    enemy.style.setProperty('right', '0px', 'important');
    enemy.style.setProperty('left', 'auto', 'important');
    enemy.style.setProperty('top', '0px', 'important');
    enemy.style.setProperty('width', `${rightGap.toFixed(2)}px`, 'important');
  }
}

export function installBattlefieldAlignmentAuditFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  BattleRenderer.prototype.drawUnitSprite = function drawUnitSpriteFinal(
    ctx,
    engine,
    unit,
    layout,
    options,
  ) {
    return drawUnitSpriteUndistorted(this, ctx, engine, unit, layout, options);
  };
  BattleRenderer.prototype.drawUnits = drawUnitsWithVisibleFinalPass;
  BattleRenderer.prototype.drawProjectiles = drawProjectilesInSourceLane;
  BattleRenderer.prototype.drawSkillFx = drawSkillsAtDeclaredTarget;

  /* RuntimeAudit 生成的额外 skill 圆环没有使用 Canvas 战场变换，会造成重复且错位；只保留正式 skillFx。 */
  const previousDraw = BattleRenderer.prototype.draw;
  BattleRenderer.prototype.draw = function drawWithoutMisplacedDuplicateSkills(engine) {
    const originalRuntimeEffects = engine?._battleVisualEffects;
    if (Array.isArray(originalRuntimeEffects)) {
      engine._battleVisualEffects = originalRuntimeEffects.filter((effect) => effect?.kind !== 'skill');
    }
    try {
      return previousDraw.call(this, engine);
    } finally {
      if (Array.isArray(originalRuntimeEffects)) engine._battleVisualEffects = originalRuntimeEffects;
    }
  };

  const previousRenderBattle = BattleView.prototype.renderBattle;
  BattleView.prototype.renderBattle = async function renderBattleWithFinalAlignment(root) {
    const result = await previousRenderBattle.call(this, root);
    root.querySelector('.game-container')?.classList.add('battle-alignment-audited-final');
    alignBaseBars(root);
    requestAnimationFrame(() => alignBaseBars(root));
    return result;
  };

  const previousFit = BattleView.prototype.fitBattleScale;
  BattleView.prototype.fitBattleScale = function fitBattleScaleWithFinalAlignment(root) {
    const result = previousFit.call(this, root);
    alignBaseBars(root);
    return result;
  };

  const previousSyncHud = BattleView.prototype.syncHud;
  BattleView.prototype.syncHud = function syncHudWithFinalAlignment(root) {
    const result = previousSyncHud.call(this, root);
    alignBaseBars(root);
    return result;
  };

  window.__auditBattlefieldAlignmentFinal = () => {
    const canvas = document.querySelector('#battle-canvas');
    const renderer = document.querySelector('.battlefield-wrap')?.__battleView?.renderer;
    const entries = renderer?._alignmentAudit ?? [];
    return {
      enabled: Boolean(document.querySelector('.battle-alignment-audited-final')),
      canvas: canvas?.getBoundingClientRect?.() ?? null,
      intrinsic: canvas ? `${canvas.width}x${canvas.height}` : null,
      unitCount: entries.length,
      logicalOverflowUnits: entries.filter((entry) => entry.exceedsLogicalField),
      bulletsLockedToSourceLane: true,
      skillRuntimeDuplicateSuppressed: true,
    };
  };
}

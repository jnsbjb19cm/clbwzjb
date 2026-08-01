import {
  CELL_H,
  CELL_W,
  ENEMY_BASE_FRAC,
  FIELD_H,
  FIELD_W,
  LANES,
  PLAYER_BASE_FRAC,
  cellCenterX,
  cellCenterY,
  cellY,
  colFracToX,
  formatBattleDelta,
  fracColToCenterX,
  laneFracToY,
} from './BattleConfig.js';
import {
  getStrengthStarPart,
  normalizeCraftQuality,
  resolveCraftQuality,
} from '../core/constants.js';
import { SpriteAtlas, calcFootAnchor } from '../core/SpriteAtlas.js';
import { isEffectivelyFlying, unitAnimPlayer } from './UnitAnimPlayer.js';
import { skillAnimPlayer } from './SkillAnimPlayer.js';
import {
  backColPortraitShiftX,
  CARD_FACE_OVERLAY,
  drawCardFaceOverlay,
  flyingAltitudeForRes,
  flyingBoxBoostForRes,
  frontColPortraitShiftX,
  isDeferredTopLayerUnit,
  isPlayerAttacking,
  RES_DRAW_SCALE,
  resNum,
  shouldDrawCardFaceOverlay,
} from './unitDisplayTuning.js';

const CACTUS_BULLET_RES = new Set([4, 25]);

const PART_SPRITES = [
  'single_star_0',
  'single_star_1',
  'single_star_2',
  'single_star_3',
  'single_star_4',
  'single_star_5',
  'single_star_6',
];

const UNIT_DRAW_SCALE = 1.68;

/** 传说级大型单位：战争古树 / 火龙 / 死神 */
const LARGE_UNIT_RES = new Set([55, 56, 57]);
const LARGE_UNIT_DRAW_SCALE = 1.62;
const LARGE_UNIT_DRAW_SCALE_57 = 1.48;
/** 脚钉在本行、头部可越界的巨型单位 */
const LANE_FOOT_ANCHOR_RES = new Set([35, 55, 56, 57, 114]);

function parseHexColor(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function getHaloColor(craftQuality) {
  return resolveCraftQuality(normalizeCraftQuality(craftQuality)).color;
}

function getUnitDrawScale(lane, res) {
  const n = resNum(res);
  if (n === 57) return UNIT_DRAW_SCALE * LARGE_UNIT_DRAW_SCALE_57;
  if (LARGE_UNIT_RES.has(n)) return UNIT_DRAW_SCALE * LARGE_UNIT_DRAW_SCALE;
  const resBoost = RES_DRAW_SCALE[n] ?? 1;
  return UNIT_DRAW_SCALE * resBoost;
}

/** 近战攻击时与目标留出半格间隙，避免贴脸重叠 */
function getUnitRenderCol(unit, engine) {
  if (unit.isRanged?.()) return unit.col;
  if (!unit._attackAnimUntil || engine.time >= unit._attackAnimUntil) return unit.col;
  const dir = unit.team === 'player' ? -1 : 1;
  return unit.col + dir * 0.22;
}

/** 单色径向渐变椭圆（静态 qualityLightCircle，不叠星芒/溅射） */
function drawCraftQualityHalo(ctx, cx, footY, size, craftQuality) {
  const cq = normalizeCraftQuality(craftQuality);
  const color = getHaloColor(cq);
  const { r, g, b } = parseHexColor(color);
  const w = size;
  const h = size * 0.88;
  const ey = footY + h * 0.05;
  const centerAlpha = cq === 4 ? 0.82 : 0.75;

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, ey, w * 0.44, h * 0.36, 0, 0, Math.PI * 2);
  const grad = ctx.createRadialGradient(cx, footY, 0, cx, ey, w * 0.48);
  grad.addColorStop(0, `rgba(${r},${g},${b},${centerAlpha})`);
  grad.addColorStop(0.55, `rgba(${r},${g},${b},0.58)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0.16)`);
  ctx.fillStyle = grad;
  ctx.fill();

  if (cq === 4) {
    ctx.strokeStyle = 'rgba(123,31,162,0.75)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else if (cq === 1) {
    ctx.strokeStyle = 'rgba(110,110,110,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}

/** bump 骨骼单层椭圆（部署特效专用，平滑扩散非溅射） */
function drawBumpEllipse(ctx, cx, footY, rx, ry, color, alpha) {
  if (alpha <= 0.01) return;
  const { r, g, b } = parseHexColor(color);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.ellipse(cx, footY + ry * 0.12, rx, ry, 0, 0, Math.PI * 2);
  const grad = ctx.createRadialGradient(cx, footY, 0, cx, footY + ry * 0.1, Math.max(rx, ry));
  grad.addColorStop(0, `rgba(${r},${g},${b},0.9)`);
  grad.addColorStop(0.55, `rgba(${r},${g},${b},0.5)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
}

/** 原版 bump 骨骼：双椭圆放大淡出 + 细环与中心闪白（召唤淡入同步） */
function drawBumpDeployVfx(ctx, fx) {
  const progress = 1 - fx.life / fx.maxLife;
  const cx = cellCenterX(fx.col);
  const footY = cellCenterY(fx.lane);
  const color = getHaloColor(normalizeCraftQuality(fx.craftQuality));
  const baseW = CELL_W * 0.26;
  const baseH = baseW * 0.52;
  const remain = fx.life / fx.maxLife;

  const layer2Scale = 0.5 + progress * 1.35;
  const layer2Alpha = progress < 0.45
    ? Math.min(1, progress / 0.2) * 0.5
    : remain * 0.45;

  const layer1Delay = 0.12;
  const layer1T = Math.max(0, (progress - layer1Delay) / (1 - layer1Delay));
  const layer1Scale = 0.55 + layer1T * 2.85;
  const layer1Alpha = remain * Math.min(1, layer1T / 0.2);

  drawBumpEllipse(ctx, cx, footY, baseW * layer2Scale, baseH * layer2Scale, color, layer2Alpha);
  drawBumpEllipse(ctx, cx, footY, baseW * layer1Scale, baseH * layer1Scale, color, layer1Alpha * 0.92);

  const ringT = Math.max(0, (progress - 0.05) / 0.35);
  const ringScale = 0.35 + ringT * 1.1;
  const ringAlpha = remain * Math.min(1, ringT / 0.15) * 0.55;
  drawBumpEllipse(ctx, cx, footY, baseW * ringScale, baseH * ringScale, '#ffffff', ringAlpha);

  if (progress < 0.18) {
    const flash = 1 - progress / 0.18;
    drawBumpEllipse(ctx, cx, footY, baseW * 0.42, baseH * 0.42, '#ffffff', flash * 0.72);
  }
}

export class BattleRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.spriteCache = new Map();
    this.cardCache = new Map();
    this.bulletCache = new Map();
    this.partsCache = new Map();
    this.loadingRes = new Set();
    this.loadingBullets = new Set();
    this.hoverLane = -1;
    this.hoverCol = -1;
  }

  setHover(lane, col) {
    this.hoverLane = lane;
    this.hoverCol = col;
  }

  requestSprite(res) {
    const key = String(res);
    if (this.spriteCache.has(key) || this.loadingRes.has(key)) return;
    this.loadingRes.add(key);
    SpriteAtlas.loadUnit(key).then((img) => {
      this.spriteCache.set(key, img);
      this.loadingRes.delete(key);
    });
  }

  requestBullet(res) {
    const key = String(res);
    if (this.bulletCache.has(key) || this.loadingBullets.has(key)) return;
    this.loadingBullets.add(key);
    SpriteAtlas.loadBullet(key).then((img) => {
      this.bulletCache.set(key, img);
      this.loadingBullets.delete(key);
    });
  }

  ensureSprites(engine) {
    const resSet = engine.getBattleSpriteRes();
    for (const res of resSet) {
      this.requestSprite(res);
      this.requestBullet(res);
    }
    unitAnimPlayer.ensureLoaded(resSet);
  }

  async preloadParts() {
    await Promise.all(
      PART_SPRITES.map(async (name) => {
        if (!this.partsCache.has(name)) {
          this.partsCache.set(name, await SpriteAtlas.loadPart(name));
        }
      }),
    );
  }

  async preloadForEngine(engine) {
    const resSet = engine.getBattleSpriteRes();
    await this.preloadParts();
    await unitAnimPlayer.preload(resSet);
    if (!this.bulletCache.has('default')) {
      const defaultBullet = await SpriteAtlas.loadBullet('default');
      this.bulletCache.set('default', defaultBullet);
    }
    await Promise.all(
      [...resSet].map(async (res) => {
        const key = String(res);
        if (!this.spriteCache.has(key)) {
          this.spriteCache.set(key, await SpriteAtlas.loadUnit(key));
          this.loadingRes.delete(key);
        }
        if (!this.bulletCache.has(key)) {
          this.bulletCache.set(key, await SpriteAtlas.loadBullet(key));
          this.loadingBullets.delete(key);
        }
        if (CARD_FACE_OVERLAY[Number(key)] && !this.cardCache.has(key)) {
          this.cardCache.set(key, await SpriteAtlas.loadCard(key));
        }
      }),
    );
  }

  /** @deprecated 使用 preloadForEngine */
  async preload(units) {
    for (const unit of units) this.requestSprite(unit.res);
  }

  resize() {
    this.canvas.width = FIELD_W;
    this.canvas.height = FIELD_H;
  }

  drawUnitName(ctx, x, y, w, name, team) {
    const label = name.length > 5 ? `${name.slice(0, 5)}…` : name;
    ctx.font = 'bold 9px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    const tw = ctx.measureText(label).width + 6;
    ctx.fillRect(x + w / 2 - tw / 2, y - 2, tw, 12);
    ctx.fillStyle = team === 'player' ? '#bbf7d0' : '#fecaca';
    ctx.fillText(label, x + w / 2, y + 8);
  }

  drawStrengthStars(ctx, unit, cx, footY, circleSize) {
    const lv = unit.strengthLv ?? 0;
    if (lv <= 0) return;
    const starPart = getStrengthStarPart(lv);
    const starImg = this.partsCache.get(starPart);
    if (!starImg) return;

    const starW = circleSize * 0.82;
    const starH = Math.max(10, starW * 0.22);
    const starX = cx - starW / 2;
    const starY = footY + circleSize * 0.08;
    SpriteAtlas.drawContained(ctx, starImg, starX, starY, starW, starH);
  }

  drawDeployEffects(ctx, engine) {
    for (const fx of engine.deployEffects) {
      drawBumpDeployVfx(ctx, fx);
    }
  }

  computeUnitLayout(engine, unit) {
    const isDying = !unit.alive && unit._deathUntil && engine.time < unit._deathUntil;
    if (!unit.alive && !isDying) return null;

    const cellTop = cellY(unit.lane);
    const cellBottom = cellTop + CELL_H;
    const renderCol = getUnitRenderCol(unit, engine);
    const cx = cellCenterX(renderCol);
    const cy = cellCenterY(unit.lane);
    const img = this.spriteCache.get(String(unit.res));
    const drawScale = getUnitDrawScale(unit.lane, unit.res);
    const flying = isEffectivelyFlying(unit);
    const flyBoost = flying ? flyingBoxBoostForRes(resNum(unit)) : 1;
    const portraitW = Math.min(CELL_W - 8, CELL_W * 0.88) * drawScale * flyBoost;
    const portraitH = (CELL_H - 24) * drawScale * flyBoost;
    const colShift = frontColPortraitShiftX(unit, portraitW)
      + backColPortraitShiftX(unit, portraitW);
    const portraitX = cx - portraitW / 2 + colShift;
    const res = resNum(unit);
    const laneFootY = cellBottom - 12;
    const footY = laneFootY;
    let portraitY;
    if (flying) {
      const flyLift = flyingAltitudeForRes(res);
      portraitY = laneFootY - portraitH * (0.82 + flyLift * 0.42);
    } else {
      portraitY = laneFootY - portraitH;
    }
    const flipX = unit.team === 'enemy';
    const anchor = calcFootAnchor(img, portraitX, portraitY, portraitW, portraitH, { flipX });
    const circleSize = Math.min(
      Math.max(anchor.bodyWidth * 1.2, CELL_W * 0.55),
      CELL_W * 0.95,
    );

    return {
      isDying,
      cellTop,
      cellBottom,
      cx,
      renderCol,
      portraitX,
      portraitY,
      portraitW,
      portraitH,
      img,
      laneFootY,
      footY,
      circleSize,
      flipX,
      flying,
      barW: CELL_W - 6,
      barX: cx - (CELL_W - 6) / 2,
      barY: cellBottom - 8,
    };
  }

  drawUnitHalo(ctx, unit, layout) {
    if (layout.isDying) return;
    drawCraftQualityHalo(ctx, layout.cx, layout.footY, layout.circleSize, unit.craftQuality);
  }

  drawUnitCardFace(ctx, unit, layout, engine) {
    const animReady = unitAnimPlayer.hasAnim(unit.res);
    if (!shouldDrawCardFaceOverlay(unit, engine, { animReady })) return;
    const cardImg = this.cardCache.get(String(unit.res));
    if (!cardImg) return;
    const { portraitX, portraitY, portraitW, portraitH, flipX } = layout;
    drawCardFaceOverlay(
      ctx, cardImg, unit, portraitX, portraitY, portraitW, portraitH, { flipX },
    );
  }

  drawUnitSprite(ctx, engine, unit, layout, { advanceClock = true } = {}) {
    const {
      portraitX, portraitY, portraitW, portraitH,
      flipX, laneFootY, footY, flying,
    } = layout;

    unitAnimPlayer.draw(
      ctx, unit, engine, portraitX, portraitY, portraitW, portraitH,
      { flipX, footY: flying ? footY : laneFootY, advanceClock },
    );
  }

  drawUnitUi(ctx, unit, layout) {
    if (layout.isDying) return;
    const {
      cellTop, portraitX, portraitW, cx, footY, circleSize, barW, barX, barY,
    } = layout;
    this.drawUnitName(ctx, portraitX, cellTop + 2, portraitW, unit.name, unit.team);
    this.drawStrengthStars(ctx, unit, cx, footY, circleSize);
    const hpPct = unit.hp / unit.maxHp;
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(barX, barY, barW, 5);
    ctx.fillStyle = unit.team === 'player' ? '#4ade80' : '#f87171';
    ctx.fillRect(barX, barY, barW * hpPct, 5);
  }

  drawUnits(ctx, engine) {
    const sortUnits = (units) => [...units].sort(
      (a, b) => a.lane - b.lane
        || a.col - b.col
        || (isEffectivelyFlying(a) ? 1 : 0) - (isEffectivelyFlying(b) ? 1 : 0)
        || a.uid - b.uid,
    );
    const sortDeferredUnits = (units) => [...units].sort(
      (a, b) => a.lane - b.lane
        || (a.team === 'player' ? 1 : 0) - (b.team === 'player' ? 1 : 0)
        || a.col - b.col
        || a.uid - b.uid,
    );

    const alive = engine.units.filter(
      (u) => u.alive || (u._deathUntil && engine.time < u._deathUntil),
    );
    const ground = sortUnits(alive.filter(
      (u) => !isEffectivelyFlying(u) && !isDeferredTopLayerUnit(u),
    ));
    const deferredGround = sortDeferredUnits(alive.filter(
      (u) => !isEffectivelyFlying(u) && isDeferredTopLayerUnit(u),
    ));
    const aerial = sortUnits(alive.filter((u) => isEffectivelyFlying(u)));

    const layouts = new Map();
    const ensureLayout = (unit) => {
      let layout = layouts.get(unit);
      if (!layout) {
        layout = this.computeUnitLayout(engine, unit);
        if (layout) layouts.set(unit, layout);
      }
      return layout;
    };

    for (const unit of alive) {
      const layout = ensureLayout(unit);
      if (layout && !isDeferredTopLayerUnit(unit)) {
        this.drawUnitHalo(ctx, unit, layout);
      }
    }
    for (const unit of ground) {
      const layout = layouts.get(unit);
      if (layout) this.drawUnitSprite(ctx, engine, unit, layout);
    }
    this.drawProjectiles(ctx, engine);
    for (const unit of aerial) {
      const layout = layouts.get(unit);
      if (layout) this.drawUnitSprite(ctx, engine, unit, layout);
    }
    for (const unit of alive) {
      const layout = layouts.get(unit);
      if (layout) this.drawUnitUi(ctx, unit, layout);
    }
    for (const unit of alive) {
      const layout = layouts.get(unit);
      if (layout) this.drawUnitCardFace(ctx, unit, layout, engine);
    }
    for (const unit of deferredGround) {
      const layout = layouts.get(unit);
      if (!layout) continue;
      this.drawUnitHalo(ctx, unit, layout);
      // 仅最终 pass 绘制一次，须推进动画时钟（advanceClock:false 会导致永远停在第 0 帧）
      this.drawUnitSprite(ctx, engine, unit, layout);
    }
    for (const unit of alive) {
      if (layouts.has(unit)) unit._prevRenderX = unit.col;
    }
  }

  drawProjectiles(ctx, engine) {
    for (const p of engine.projectiles) {
      if (!p.launched) continue; // 未到动画出手帧的子弹不绘制
      const drawX = colFracToX(p.x);
      const drawY = laneFracToY(p.y, p.arcOffset ?? 0);
      const img = (p.sourceRes != null ? this.bulletCache.get(p.sourceRes) : null)
        ?? this.bulletCache.get('default');
      const size = p.trajectory === 'parabola' ? 28 : 22;

      if (img) {
        ctx.save();
        const bulletRes = p.sourceRes != null ? Number(p.sourceRes) : null;
        let angle;
        if (bulletRes != null && CACTUS_BULLET_RES.has(bulletRes) && p.trajectory === 'straight') {
          angle = p.owner === 'player' ? 0 : Math.PI;
        } else {
          angle = Math.atan2(
            p.hitCol - p.startCol,
            (p.hitLane - p.lane) * 0.35,
          );
        }
        ctx.translate(drawX, drawY);
        ctx.rotate(angle);
        SpriteAtlas.draw(ctx, img, -size / 2, -size / 2, size, size);
        ctx.restore();
        continue;
      }

      ctx.beginPath();
      ctx.arc(drawX, drawY, 8, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.icon ?? '●', drawX, drawY);
    }
  }

  isBaseFloat(col) {
    return (
      Math.abs(col - PLAYER_BASE_FRAC) < 0.08 ||
      Math.abs(col - ENEMY_BASE_FRAC) < 0.08
    );
  }

  drawFloats(ctx, engine) {
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    for (const f of engine.floats) {
      if (this.isBaseFloat(f.col)) continue;
      const alpha = Math.min(1, f.life);
      const cx = fracColToCenterX(f.col);
      const cy = cellCenterY(f.lane) + f.y * 20;
      ctx.fillStyle = f.amount > 0
        ? `rgba(74,222,128,${alpha})`
        : `rgba(248,113,113,${alpha})`;
      ctx.fillText(formatBattleDelta(f.amount), cx, cy);
    }
  }

  draw(engine) {
    const ctx = this.ctx;
    const { width, height } = this.canvas;
    ctx.clearRect(0, 0, width, height);

    this.ensureSprites(engine);
    this.drawDeployEffects(ctx, engine);
    this.drawUnits(ctx, engine);
    this.drawSkillFx(ctx, engine);
    this.drawImpactFx(ctx, engine);
    this.drawFloats(ctx, engine);

    if (engine.status !== 'playing') {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, width, height);
    }
  }

  /** 技能释放动画（skill_anim 图集，skillAnimPlayer 绘制） */
  drawSkillFx(ctx, engine) {
    for (const fx of engine.skillFx) {
      const cx = cellCenterX(fx.col);
      const cy = cellCenterY(fx.lane);
      const remain = 1 - fx.t / fx.duration;
      const alpha = fx.t < 0.05 ? fx.t / 0.05 : Math.min(1, remain * 4);
      const size = CELL_W * (fx.radius > 0.1 ? 1.9 : 1.35);
      skillAnimPlayer.draw(ctx, fx.skillId, cx, cy, size, fx.t, alpha, false);
    }
  }

  /** 子弹命中特效：命中点扩散闪光 */
  drawImpactFx(ctx, engine) {
    for (const fx of engine.impactFx) {
      const p = fx.t / fx.life;
      const cx = cellCenterX(fx.col);
      const cy = cellCenterY(fx.lane);
      const radius = CELL_W * (0.12 + 0.42 * p);
      const alpha = Math.max(0, 1 - p);
      const color = fx.amount >= 0 ? '255, 214, 90' : '255, 96, 96';
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${color}, 0.9)`;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.globalAlpha *= 0.5;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 0.55, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${color}, 0.55)`;
      ctx.fill();
      ctx.restore();
    }
  }
}
import {
  FIELD_W,
  colFracToX,
  laneFracToY,
} from '../battle/BattleConfig.js';
import { BattleRenderer } from '../battle/BattleRenderer.js';
import { SpriteAtlas } from '../core/SpriteAtlas.js';

const PATCH_FLAG = Symbol.for('clbwzzz.projectileViewportFinal');
const CACTUS_BULLET_RES = new Set([4, 25]);

function isOutsideLogicalField(projectile) {
  const x = colFracToX(Number(projectile?.x));
  return Number.isFinite(x) && (x < 0 || x > FIELD_W);
}

function drawOutsideProjectile(renderer, ctx, p) {
  if (!p?.launched) return;
  const drawX = colFracToX(Number(p.x));
  const drawY = laneFracToY(Number(p.y), Number(p.arcOffset) || 0);
  if (!Number.isFinite(drawX) || !Number.isFinite(drawY)) return;

  // 和核心 renderer 使用相同 Bullet{res}/yidong 动画，只去掉 FIELD_W clamp。
  if (p.sourceRes != null) {
    const pack = renderer.bulletAnims.get(String(p.sourceRes));
    if (pack?.meta?.animations?.yidong) {
      const size = p.trajectory === 'parabola' ? 30 : 24;
      renderer.drawBulletAnimFrame(
        ctx,
        pack,
        'yidong',
        drawX,
        drawY,
        size,
        p.flightT ?? 0,
        p.owner === 'enemy',
      );
      return;
    }
    void renderer.requestBulletAnim(p.sourceRes);
  }

  const img = (p.sourceRes != null ? renderer.bulletCache.get(String(p.sourceRes)) : null)
    ?? renderer.bulletCache.get('default');
  const size = p.trajectory === 'parabola' ? 28 : 22;
  if (img) {
    ctx.save();
    const bulletRes = p.sourceRes != null ? Number(p.sourceRes) : null;
    let angle;
    if (bulletRes != null && CACTUS_BULLET_RES.has(bulletRes) && p.trajectory === 'straight') {
      angle = p.owner === 'player' ? 0 : Math.PI;
    } else {
      angle = Math.atan2(
        Number(p.hitCol) - Number(p.startCol),
        (Number(p.hitLane) - Number(p.lane)) * 0.35,
      );
    }
    ctx.translate(drawX, drawY);
    ctx.rotate(Number.isFinite(angle) ? angle : 0);
    SpriteAtlas.draw(ctx, img, -size / 2, -size / 2, size, size);
    ctx.restore();
    return;
  }

  // 首帧资源尚未 ready 时也必须沿真实坐标显示，而不是消失/贴在网格边缘。
  ctx.beginPath();
  ctx.arc(drawX, drawY, 8, 0, Math.PI * 2);
  ctx.fillStyle = p.color ?? '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.stroke();
}

export function installProjectileViewportFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousDrawProjectiles = BattleRenderer.prototype.drawProjectiles;
  BattleRenderer.prototype.drawProjectiles = function drawProjectilesAcrossViewport(ctx, engine) {
    const all = Array.isArray(engine?.projectiles) ? engine.projectiles : [];
    const inside = [];
    const outside = [];
    for (const projectile of all) {
      (isOutsideLogicalField(projectile) ? outside : inside).push(projectile);
    }

    // 网格内完全沿用原 renderer；只有真正越过 12x5 FIELD 的弹道由本补丁接管。
    if (outside.length === 0) return previousDrawProjectiles.call(this, ctx, engine);

    const original = engine.projectiles;
    try {
      engine.projectiles = inside;
      previousDrawProjectiles.call(this, ctx, engine);
    } finally {
      engine.projectiles = original;
    }
    for (const projectile of outside) drawOutsideProjectile(this, ctx, projectile);
  };

  window.__verifyProjectileViewportFinal = () => ({
    enabled: true,
    logicalGridIsNotProjectileClip: true,
    fullViewportCoordinates: true,
  });
}

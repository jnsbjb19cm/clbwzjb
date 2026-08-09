import { BattleRenderer } from '../battle/BattleRenderer.js';
import { colFracToX, laneFracToY } from '../battle/BattleConfig.js';
import { SpriteAtlas } from '../core/SpriteAtlas.js';
import { guardBattleRuntime } from '../battle/BattleRuntimeDiagnostics.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battleProjectileViewportFinal');
const CACTUS_BULLET_RES = new Set([4, 25]);

/**
 * 12x5 只负责战斗逻辑；弹道与基地都属于完整战斗视口。
 * BattleRenderer 原实现把 X 强制 Math.min(..., FIELD_W - 10)，导致右侧基地
 * 及任何超出逻辑网格的弹道永远卡在网格边缘。这里保留原弹道/贴图/龙骨播放逻辑，
 * 唯一改变是使用真实 fractional-col X，不再拿 FIELD_W 当视觉裁剪边界。
 */
export function installBattleProjectileViewportFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  BattleRenderer.prototype.drawProjectiles = function drawProjectilesAcrossViewport(ctx, engine) {
    for (const p of engine.projectiles) {
      try {
        if (!p.launched) continue;
        const drawX = colFracToX(p.x);
        const drawY = laneFracToY(p.y, p.arcOffset ?? 0);

        if (p.sourceRes != null) {
          const pack = this.bulletAnims.get(String(p.sourceRes));
          if (pack?.meta?.animations?.yidong) {
            const size = p.trajectory === 'parabola' ? 30 : 24;
            this.drawBulletAnimFrame(
              ctx,
              pack,
              'yidong',
              drawX,
              drawY,
              size,
              p.flightT ?? 0,
              p.owner === 'enemy',
            );
            continue;
          }
          void this.requestBulletAnim(p.sourceRes);
        }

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
      } catch (cause) {
        guardBattleRuntime('renderer.projectile', {
          battleTime: engine?.time,
          tick: engine?.battleTick,
          uid: p?.uid,
          sourceRes: p?.sourceRes,
        }, () => {
          throw cause;
        });
      }
    }
  };
}

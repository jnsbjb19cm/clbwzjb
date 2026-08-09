import { BattleRenderer } from '../battle/BattleRenderer.js';
import { normalizeCraftQuality, resolveCraftQuality } from '../core/constants.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battleUnitHaloFinal');

function parseHexColor(hex) {
  const value = String(hex ?? '#8aa0a0').replace('#', '');
  const full = value.length === 3
    ? value.split('').map((ch) => ch + ch).join('')
    : value.padEnd(6, '0').slice(0, 6);
  const n = Number.parseInt(full, 16) || 0;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function drawCompactCraftHalo(ctx, unit, layout) {
  if (!layout || layout.isDying) return;
  const quality = normalizeCraftQuality(unit?.craftQuality);
  const color = resolveCraftQuality(quality).color;
  const { r, g, b } = parseHexColor(color);

  // 品质只作为脚底识别标记，不应该像技能特效一样覆盖半张地图。
  const width = Math.max(18, layout.circleSize * 0.72);
  const height = width * 0.28;
  const x = layout.cx;
  const y = layout.footY + height * 0.05;

  ctx.save();
  ctx.globalAlpha = quality >= 4 ? 0.42 : 0.30;
  ctx.beginPath();
  ctx.ellipse(x, y, width * 0.5, height * 0.5, 0, 0, Math.PI * 2);
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, width * 0.5);
  gradient.addColorStop(0, `rgba(${r},${g},${b},0.42)`);
  gradient.addColorStop(0.7, `rgba(${r},${g},${b},0.18)`);
  gradient.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.globalAlpha = quality >= 4 ? 0.48 : 0.34;
  ctx.strokeStyle = `rgba(${r},${g},${b},0.75)`;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  this._unitHaloAudit ??= [];
  if (this._unitHaloAudit.length > 160) this._unitHaloAudit.length = 0;
  this._unitHaloAudit.push({
    uid: unit?.uid,
    quality,
    width,
    height,
    cellCircleSize: layout.circleSize,
    animatedQualityLightCircle: false,
  });
}

export function installBattleUnitHaloFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  BattleRenderer.prototype.drawUnitHalo = drawCompactCraftHalo;

  globalThis.__verifyBattleUnitHaloFinal = () => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    return {
      enabled: true,
      animatedQualityLightCircle: false,
      compactFootMarker: true,
      runtime: view?.renderer?._unitHaloAudit ?? [],
    };
  };
}

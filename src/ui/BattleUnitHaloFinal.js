import { BattleRenderer } from '../battle/BattleRenderer.js';
import { normalizeCraftQuality, resolveCraftQuality } from '../core/constants.js';
import { installBattleMushroomFxCleanupFinal } from '../battle/BattleMushroomFxCleanupFinal.js';
import { scheduleBattlefieldRuntimeStability20260810 } from './BattlefieldRuntimeStability20260810.js';
import { schedulePvpAuthorityVisualLifetimeFinal } from './PvpAuthorityVisualLifetimeFinal.js';
import { scheduleBattleFxAssetBudgetFinal } from './BattleFxAssetBudgetFinal.js';
import { scheduleBattleAttackTimingCalibrationFinal } from './BattleAttackTimingCalibrationFinal.js';
import { scheduleProjectileLaunchOwnershipFinal } from './ProjectileLaunchOwnershipFinal.js';

const PATCH_FLAG = Symbol.for('clbwzzz.battleUnitHaloFinal');

function parseHexColor(hex) {
  const value = String(hex ?? '#8aa0a0').replace('#', '');
  const full = value.length === 3
    ? value.split('').map((ch) => ch + ch).join('')
    : value.padEnd(6, '0').slice(0, 6);
  const n = Number.parseInt(full, 16) || 0;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/**
 * 战场品质底座：只在当前主 Canvas 画几何图形，不创建 radialGradient / 离屏 Canvas / DOM 读取。
 * 这样保留战斗热路径性能约束，同时恢复用户要求的“品质底座 + 品质闪烁”。
 */
export function drawCraftQualityPedestal(ctx, unit, layout) {
  if (!layout || layout.isDying) return;
  const quality = normalizeCraftQuality(unit?.craftQuality);
  const color = resolveCraftQuality(quality).color;
  const { r, g, b } = parseHexColor(color);
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const phase = (now / 1000 + (Number(unit?.uid) || 0) * 0.071) * Math.PI * 2;
  const shimmer = 0.5 + 0.5 * Math.sin(phase * (0.72 + quality * 0.08));

  const width = Math.max(30, layout.circleSize * (0.88 + quality * 0.035));
  const height = width * 0.28;
  const x = layout.cx;
  const y = layout.footY + height * 0.08;

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y, width * 0.50, height * 0.50, 0, 0, Math.PI * 2);
  ctx.globalAlpha = 0.30 + quality * 0.035;
  ctx.fillStyle = `rgba(${Math.round(r * 0.50)},${Math.round(g * 0.50)},${Math.round(b * 0.50)},1)`;
  ctx.fill();

  ctx.globalAlpha = 0.66 + shimmer * 0.22;
  ctx.strokeStyle = `rgba(${r},${g},${b},0.98)`;
  ctx.lineWidth = quality >= 4 ? 2.2 : 1.5;
  ctx.stroke();

  const pulse = 1 + shimmer * (quality >= 4 ? 0.10 : 0.055);
  ctx.beginPath();
  ctx.ellipse(x, y, width * 0.52 * pulse, height * 0.54 * pulse, 0, 0, Math.PI * 2);
  ctx.globalAlpha = (quality >= 4 ? 0.16 : 0.08) + shimmer * (quality >= 4 ? 0.22 : 0.10);
  ctx.strokeStyle = `rgba(${r},${g},${b},1)`;
  ctx.lineWidth = quality >= 4 ? 2 : 1;
  ctx.stroke();

  if (quality >= 4) {
    const sparkleX = x + Math.cos(phase) * width * 0.34;
    const sparkleY = y + Math.sin(phase) * height * 0.34;
    ctx.beginPath();
    ctx.arc(sparkleX, sparkleY, 1.4 + shimmer * 1.2, 0, Math.PI * 2);
    ctx.globalAlpha = 0.34 + shimmer * 0.54;
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }
  ctx.restore();

  this._unitHaloAudit ??= [];
  if (this._unitHaloAudit.length > 160) this._unitHaloAudit.length = 0;
  this._unitHaloAudit.push({
    uid: unit?.uid,
    quality,
    width,
    height,
    cellCircleSize: layout.circleSize,
    qualityPedestal: true,
    qualityShimmer: true,
    usesRadialGradient: false,
    usesOffscreenCanvas: false,
    animatedQualityLightCircle: false,
  });
}

export function installBattleUnitHaloFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  BattleRenderer.prototype.drawUnitHalo = drawCraftQualityPedestal;
  installBattleMushroomFxCleanupFinal();

  globalThis.__verifyBattleUnitHaloFinal = () => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    return {
      enabled: true,
      qualityPedestal: true,
      qualityShimmer: true,
      usesRadialGradient: false,
      usesOffscreenCanvas: false,
      animatedQualityLightCircle: false,
      compactFootMarker: false,
      finalRendererReasserted: BattleRenderer.prototype.drawUnitHalo === drawCraftQualityPedestal,
      runtime: view?.renderer?._unitHaloAudit ?? [],
    };
  };

  scheduleBattlefieldRuntimeStability20260810();
  schedulePvpAuthorityVisualLifetimeFinal();
  scheduleBattleFxAssetBudgetFinal();
  scheduleBattleAttackTimingCalibrationFinal();
  scheduleProjectileLaunchOwnershipFinal();

  // RuntimeStability 会在自己的微任务里移除旧的大型品质光圈；等这些“旧 final”全安装完，
  // 再把新的轻量品质底座作为真正最终 drawUnitHalo 放回去，避免再次被后装补丁清空。
  queueMicrotask(() => {
    BattleRenderer.prototype.drawUnitHalo = drawCraftQualityPedestal;
  });
}

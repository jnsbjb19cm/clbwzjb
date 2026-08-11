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
 * 战场品质底座：只用当前主 Canvas 的 ellipse/gradient，不创建离屏画布、不读 DOM，
 * 保留之前性能修复，同时恢复用户要求的“品质底座 + 品质闪烁”。
 */
function drawCraftQualityPedestal(ctx, unit, layout) {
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

  // 实体品质底座：中间保持较暗，避免盖住角色脚部；边缘明确显示品质颜色。
  ctx.beginPath();
  ctx.ellipse(x, y, width * 0.5, height * 0.5, 0, 0, Math.PI * 2);
  const pedestal = ctx.createRadialGradient(x, y, 0, x, y, width * 0.52);
  pedestal.addColorStop(0, `rgba(${r},${g},${b},${0.22 + quality * 0.025})`);
  pedestal.addColorStop(0.62, `rgba(${r},${g},${b},${0.34 + quality * 0.03})`);
  pedestal.addColorStop(1, `rgba(${r},${g},${b},0.08)`);
  ctx.fillStyle = pedestal;
  ctx.globalAlpha = 0.88;
  ctx.fill();

  ctx.globalAlpha = 0.64 + shimmer * 0.22;
  ctx.strokeStyle = `rgba(${r},${g},${b},0.96)`;
  ctx.lineWidth = quality >= 4 ? 2.2 : 1.5;
  ctx.stroke();

  // 闪烁只画一圈轻量外环，不恢复旧 qualityLightCircle 大贴图动画。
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
      usesOffscreenCanvas: false,
      animatedQualityLightCircle: false,
      compactFootMarker: false,
      runtime: view?.renderer?._unitHaloAudit ?? [],
    };
  };

  // main.js 还有若干同步安装器会继续改 renderer；真正最终层放到微任务，
  // 等所有同步安装完成再落地，避免“Final 又被后一个 Final 覆盖”。
  scheduleBattlefieldRuntimeStability20260810();
  schedulePvpAuthorityVisualLifetimeFinal();
  scheduleBattleFxAssetBudgetFinal();
  scheduleBattleAttackTimingCalibrationFinal();
  // Projectile 必须最后安装：它覆盖旧 runtime 的 drawProjectiles，并在现有
  // mushroom/updateProjectiles wrapper 外侧屏蔽普通弹的逐 tick retarget。
  scheduleProjectileLaunchOwnershipFinal();
}

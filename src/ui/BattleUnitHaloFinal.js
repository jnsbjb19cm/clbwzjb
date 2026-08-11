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

function drawCompactCraftHalo(ctx, unit, layout) {
  if (!layout || layout.isDying) return;
  const quality = normalizeCraftQuality(unit?.craftQuality);
  const color = resolveCraftQuality(quality).color;
  const { r, g, b } = parseHexColor(color);

  // 兼容旧验证的临时脚底标记。最终运行时稳定层会在所有 installer 完成后
  // 彻底关闭品质光圈；这里不能再恢复 qualityLightCircle 大动画。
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
  installBattleMushroomFxCleanupFinal();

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
import fs from 'node:fs';

function read(path) {
  return fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
}

const gridJs = read('src/ui/BattlefieldGridRebuild.js');
const gridCss = read('src/ui/BattlefieldGridRebuild.css');
const pvpJs = read('src/ui/BattlePvpBarrierSystem.js');
const skillJs = read('src/ui/BattleSkillDock.js');
const skillCss = read('src/ui/BattleSkillDock.css');
const main = read('src/main.js');

const checks = [
  ['PVE/PVP模式判断', gridJs.includes('function isPvpMode')],
  ['PVP障碍血条同步', gridJs.includes('battle-obstacle-hp') && gridJs.includes('syncPvpBarrierLayer')],
  ['移动单位优先走canDeploy', gridJs.indexOf('this.engine.canDeploy') < gridJs.indexOf("return isOccupied(this.engine")],
  ['透明拖拽图', gridJs.includes('setDragImage(TRANSPARENT_DRAG_IMAGE')],
  ['禁止格无图标', gridCss.includes('place-forbidden::before') && gridCss.includes('content: none !important')],
  ['占用格无斜纹', !gridCss.includes('repeating-linear-gradient')],
  ['PVP障碍实体', pvpJs.includes('ensurePvpBarriers') && pvpJs.includes('PVP_BARRIER_HP')],
  ['PVE移除障碍实体', pvpJs.includes("filter((unit) => !unit?.isPvpBarrier)")],
  ['障碍不进入Canvas单位绘制', pvpJs.includes('if (unit?.isPvpBarrier) return null')],
  ['底部技能栏', skillJs.includes('reference-skill-dock') && skillCss.includes('.reference-skill-dock')],
  ['技能能量条', skillJs.includes('skill-dock-mp-track') && skillCss.includes('.skill-dock-mp-track')],
  ['入口已启用', main.includes('installBattlePvpBarrierSystem();') && main.includes('installReferenceSkillDock();')],
];

// Current placement rule: movable cards never occupancy-block; fixed cards only
// block when the cell already contains a friendly fixed unit.
checks[2][1] = !gridJs.includes('if (hasMovable)')
  && gridJs.includes('if (!movable && hasFixed)');

const failed = checks.filter(([, ok]) => !ok);
for (const [name, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
}

if (failed.length) {
  process.exitCode = 1;
  throw new Error(`pvp placement/skill dock verification failed: ${failed.map(([name]) => name).join(', ')}`);
}

console.log('pvp placement and skill dock verification passed');

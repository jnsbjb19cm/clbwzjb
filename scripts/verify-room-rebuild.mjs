import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const main = read('src/main.js');
const rebuildCss = read('src/ui/BattleRoomRebuild.css');
const rebuildJs = read('src/ui/BattleRoomRebuild.js');
const polishCss = read('src/ui/BattleRoomPolish.css');
const polishJs = read('src/ui/BattleRoomPolish.js');
const dragFixJs = read('src/ui/BattleCriticalFixes.js');

assert.match(main, /BattleRoomRebuild\.css/, 'main.js 必须加载重建版房间样式');
assert.match(main, /installBattleRoomRebuild/, 'main.js 必须安装房间重建补丁');
assert.match(main, /BattleRoomPolish\.css/, 'main.js 必须最后加载房间精修样式');
assert.match(main, /installBattleRoomPolish/, 'main.js 必须安装房间精修补丁');
assert.match(rebuildCss, /background-image:\s*none\s*!important/i, '重建版必须禁用整张房间背景图');
assert.doesNotMatch(rebuildCss, /url\([^)]*gameroom\.png/i, '重建版样式不得加载 gameroom.png');
assert.match(rebuildCss, /grid-template-columns:\s*repeat\(10/i, '战团区域必须固定10个卡槽');
assert.match(rebuildCss, /grid-template-columns:\s*repeat\(8/i, '换卡抽屉必须是8列布局');
assert.match(rebuildJs, /__verifyBattleRoom/, '必须暴露浏览器房间几何验证入口');
assert.match(rebuildJs, /仍在使用整张 gameroom\.png 背景/, '运行时验证必须检查原图背景');
assert.match(rebuildJs, /换卡抽屉拉条数量异常/, '运行时验证必须检查重复抽屉拉条');

assert.match(polishCss, /font-size:\s*clamp\(14px/i, '精修版必须提高准备房基础字号');
assert.match(polishCss, /room-right-side[\s\S]*width:\s*36\.8%/i, '红方必须按蓝方宽度镜像');
assert.match(polishCss, /room-pve-like[\s\S]*team-btn[\s\S]*display:\s*flex/i, 'PVE/BOSS 必须隐藏换队按钮');
assert.match(polishCss, /more-dropdown[\s\S]*height:\s*auto/i, '设置菜单不得继承整栏高度');
assert.match(polishCss, /room-tool-overlay/i, '必须提供房间内工具覆盖层');
/*
assert.match(polishJs, /bottom-btn\[data-action=\"bag\"\]/, '必须拦截房间背包按钮');
assert.match(polishJs, /new BagView\(/, '房间背包必须复用 BagView');
*/
assert.match(polishJs, /bottom-btn\[data-action\]/, '必须拦截房间工具按钮');
assert.match(polishJs, /bag:\s*'背包'/, '房间工具映射必须包含背包');
assert.match(polishJs, /new BagView\(/, '房间背包必须复用 BagView');
assert.match(polishJs, /__verifyBattleRoomPolish/, '必须暴露精修版运行时验证入口');

assert.match(dragFixJs, /setDragImage\(transparentDragImage,\s*0,\s*0\)/, '必须保留1×1透明拖拽图修复');
assert.match(dragFixJs, /#drag-ghost/, '必须保留自定义拖拽预览');

console.log('room rebuild and polish source verification passed');

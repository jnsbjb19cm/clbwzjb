import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const main = read('src/main.js');
const css = read('src/ui/BattleRoomRebuild.css');
const js = read('src/ui/BattleRoomRebuild.js');

assert.match(main, /BattleRoomRebuild\.css/, 'main.js 必须加载重建版房间样式');
assert.match(main, /installBattleRoomRebuild/, 'main.js 必须安装房间重建补丁');
assert.match(css, /background-image:\s*none\s*!important/i, '重建版必须禁用整张房间背景图');
assert.doesNotMatch(css, /url\([^)]*gameroom\.png/i, '重建版样式不得加载 gameroom.png');
assert.match(css, /grid-template-columns:\s*repeat\(10/i, '战团区域必须固定10个卡槽');
assert.match(css, /grid-template-columns:\s*repeat\(8/i, '换卡抽屉必须是8列布局');
assert.match(js, /__verifyBattleRoom/, '必须暴露浏览器房间几何验证入口');
assert.match(js, /仍在使用整张 gameroom\.png 背景/, '运行时验证必须检查原图背景');
assert.match(js, /换卡抽屉拉条数量异常/, '运行时验证必须检查重复抽屉拉条');

console.log('room rebuild source verification passed');

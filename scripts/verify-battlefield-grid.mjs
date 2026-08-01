import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const main = read('src/main.js');
const gridJs = read('src/ui/BattlefieldGridRebuild.js');
const gridCss = read('src/ui/BattlefieldGridRebuild.css');
const handJs = read('src/ui/BattleHandExact.js');
const handCss = read('src/ui/BattleHandTransparentFinal.css');

assert.match(main, /installBattlefieldGridRebuild/, '入口必须安装战斗棋盘重构');
assert.match(main, /BattlefieldGridRebuild\.css/, '入口必须加载战斗棋盘最终样式');
assert.match(main, /BattleHandTransparentFinal\.css/, '入口必须加载透明卡槽最终样式');

assert.match(gridJs, /for \(let lane = 0; lane < LANES;/, '棋盘必须按行生成');
assert.match(gridJs, /for \(let col = 0; col < COLS;/, '棋盘必须按列生成');
assert.match(gridJs, /BUFFER_COLS/, '棋盘必须保留中间两列障碍区');
assert.match(gridJs, /TRANSPARENT_DRAG_IMAGE\.width = 1/, '拖拽必须使用1×1透明Canvas');
assert.match(gridJs, /setDragImage\(TRANSPARENT_DRAG_IMAGE, 0, 0\)/, '必须覆盖浏览器原生拖拽图');
assert.match(gridJs, /place-occupied/, '必须区分已占用格');
assert.match(gridJs, /place-hover/, '必须区分当前落点');

assert.match(gridCss, /left:\s*8\.97%/, '棋盘左边界必须使用参考比例');
assert.match(gridCss, /top:\s*25\.85%/, '棋盘上边界必须使用参考比例');
assert.match(gridCss, /width:\s*81\.94%/, '棋盘宽度必须使用参考比例');
assert.match(gridCss, /height:\s*60\.11%/, '棋盘高度必须使用参考比例');
assert.match(gridCss, /repeat\(12/, '棋盘必须为12列');
assert.match(gridCss, /repeat\(5/, '棋盘必须为5行');
assert.match(gridCss, /place-grid-cell\.place-ok/, '必须有透明可放置格');
assert.match(gridCss, /place-grid-cell\.place-ok\.place-hover/, '必须有蓝色当前落点');
assert.match(gridCss, /place-grid-cell\.place-forbidden/, '必须有红色不可放置格');
assert.match(gridCss, /battle-obstacle-layer/, '必须有独立柱子障碍层');

assert.match(handJs, /slot-function/, '卡槽右下必须渲染功能图标');
assert.match(handJs, /cardType_2/, '防御卡必须使用独立功能图标');
assert.match(handJs, /JUNGLE_ASSETS\.resFood/, '卡槽必须显示食物资源图标');
assert.match(handJs, /JUNGLE_ASSETS\.resSun/, '卡槽必须显示阳光资源图标');
assert.doesNotMatch(handJs, /class="slot-level"/, '卡槽常态不得显示等级文字');
assert.match(handCss, /transparent-battle-hand/, '透明卡槽样式必须启用');
assert.match(handCss, /slot-function/, '功能图标必须固定在右下角');

console.log('battlefield grid and transparent hand verification passed');

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const main = read('src/main.js');
const css = read('src/ui/BattleRoomMirrorCardFix.css');
const visualCss = read('src/ui/BattleRoomFinalVisualFix.css');
const cardCss = read('src/ui/BattleRoomCardPresentation.css');
const cardJs = read('src/ui/BattleRoomCardPresentation.js');
const starJs = read('src/ui/BattleRoomStarAtlasPatch.js');

assert.match(main, /BattleRoomMirrorCardFix\.css/, '最终镜像修复必须由入口最后加载');
assert.match(main, /installBattleRoomStarAtlasPatch/, '入口必须安装图集星级修复');
assert.match(css, /room-pve-like \.room-right-side[\s\S]*width:\s*36\.8%/, '红方必须与蓝方同宽');
assert.match(css, /top-enemy[\s\S]*width:\s*48\.5%/, '红方大槽位必须镜像蓝方房主槽位');
assert.match(css, /room-pve-like[\s\S]*room-mid-actions[\s\S]*width:\s*38%/, 'PVE功能按钮必须使用独立宽度');
assert.match(css, /room-pve-like[\s\S]*room-ready-btn[\s\S]*left:\s*88\.2%/, '开始按钮必须与功能按钮分离');
assert.match(css, /card-drawer:not\(\.open\)[\s\S]*display:\s*none/, '关闭抽屉不得造成纵向溢出');
assert.match(css, /room-card-level-label[\s\S]*display:\s*none/, '卡牌常态不得显示等级文字');
assert.match(visualCss, /room-card-cost i[\s\S]*font-size:\s*1em/, '资源图标必须保留可见尺寸');
assert.match(cardCss, /room-card-type/, '卡牌必须保留右下功能图标');
assert.match(cardJs, /if \(prev && prev\.textContent !== '上一页'\)/, '翻页补丁必须避免重复写入导致死循环');
assert.match(starJs, /single_star_1/, '已点亮星级必须使用 cardParts 图集帧');
assert.match(starJs, /single_star_0/, '空星级必须使用 cardParts 图集帧');

console.log('final room layout verification passed');

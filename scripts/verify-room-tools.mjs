import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const main = read('src/main.js');
const drawer = read('src/ui/BattleRoomDrawerBehaviorFix.js');
const compactJs = read('src/ui/BattleRoomToolCompact.js');
const compactCss = read('src/ui/BattleRoomToolCompact.css');
const visualCss = read('src/ui/BattleRoomFinalVisualFix.css');

assert.match(main, /installBattleRoomDrawerBehaviorFix/, '入口必须安装换卡筛选修复');
assert.match(main, /installBattleRoomToolCompact/, '入口必须安装房间工具窗口修复');
assert.match(main, /BattleRoomFinalVisualFix\.css/, '最终房间视觉样式必须最后加载');

assert.match(drawer, /room-card-filter-key/, '抽屉卡牌必须写入筛选键');
assert.match(drawer, /isPlant\?\./, '植物/怪物分类必须读取卡牌阵营');
assert.match(drawer, /room-card-cost--food/, '卡牌必须区分食物与阳光');
assert.match(drawer, /attackStyle === 1/, '防御卡必须使用独立功能图标');
assert.match(drawer, /cardType_1/, '攻击功能图标必须来自 cardParts 图集');

assert.match(compactJs, /room-tool-surface/, '房间工具必须使用独立内容表面');
assert.match(compactCss, /room-tool-smithy[\s\S]*smithy-page/, '打造必须使用房间专用布局');
assert.match(compactCss, /room-tool-bag[\s\S]*bag-page/, '背包必须使用房间专用布局');
assert.match(compactCss, /room-tool-hero[\s\S]*talent-page/, '人物技能必须使用房间专用布局');

assert.match(visualCss, /room-pve-like \.room-right-side/, 'PVE红方必须使用独立镜像布局');
assert.match(visualCss, /top:\s*59\.8%/, '红方底部两个槽位必须与顶部槽位分离');
assert.match(visualCss, /room-card-cost/, '卡牌左下必须有资源消耗区');
assert.match(visualCss, /room-card-type/, '卡牌右下必须有功能图标区');
assert.match(visualCss, /drawer-card\[hidden\]/, '筛选后的卡牌必须真正隐藏');

console.log('room tool and drawer verification passed');

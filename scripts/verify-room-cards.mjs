import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const main = read('src/main.js');
const js = read('src/ui/BattleRoomCardPresentation.js');
const starJs = read('src/ui/BattleRoomStarAtlasPatch.js');
const css = read('src/ui/BattleRoomCardPresentation.css');
const finalCss = read('src/ui/BattleRoomMirrorCardFix.css');
const layout = read('src/ui/BattleRoomReferenceFix.css');
const polish = read('src/ui/BattleRoomPolish.js');
const atlas = JSON.parse(read('src/data/atlas/preload_cardParts.json'));
const names = new Set(atlas.sprites.map((frame) => frame.name));

assert.match(main, /installBattleRoomCardPresentation/, '入口必须安装卡牌表现补丁');
assert.match(main, /installBattleRoomStarAtlasPatch/, '入口必须安装星级图集补丁');
assert.match(main, /BattleRoomMirrorCardFix\.css/, '入口必须加载最终房间对齐样式');
assert.match(js, /card_bg_\$\{meta\.level\}/, '卡牌背景必须按等级读取图集');
assert.match(js, /cardType_\$\{/, '卡牌功能图标必须读取 cardType 图集帧');
assert.match(js, /上一页/, '抽屉必须显示上一页文字');
assert.match(js, /下一页/, '抽屉必须显示下一页文字');
assert.match(js, /卡牌特性/, '悬停提示必须显示卡牌特性');
assert.match(css, /room-card-tooltip/, '必须有卡牌悬停提示样式');
assert.match(finalCss, /room-pve-like \.room-right-side/, 'PVE红方窄列必须独立定义');
assert.match(finalCss, /room-pvp-like \.room-right-side/, 'PVP红方镜像必须独立定义');
assert.match(finalCss, /room-mid-actions > \.mid-btn/, '功能按钮必须清除旧绝对定位');
assert.match(finalCss, /room-card-level-label[\s\S]*display:\s*none/, '卡牌常态必须隐藏等级文字');
assert.match(finalCss, /room-card-cost/, '卡牌左下必须显示资源消耗区');
assert.match(finalCss, /room-card-type/, '卡牌右下必须显示功能图标');
assert.match(starJs, /STAR_SLOT_COUNT\s*=\s*6/, '星级必须使用固定六格轨道');
assert.match(starJs, /single_star_1/, '星级必须使用 cardParts 单星图块');
assert.match(starJs, /single_star_0/, '空星必须使用 cardParts 空星图块');
assert.match(polish, /PVE红方宽度比例异常/, '验证器必须按PVE参考比例检查红方');
assert.doesNotMatch(polish, /左右阵营宽度不一致：/, '验证器不能再强制PVE左右等宽');
assert.match(layout, /room-pve-like \.room-mid-actions/, 'PVE按钮布局必须独立定义');

for (const required of ['lock', 'card_bg_1', 'card_bg_2', 'card_bg_3', 'card_bg_4', 'card_bg_5', 'card_bg_6', 'cardType_1', 'cardType_2', 'cardType_3', 'cardType_4', 'single_star_0', 'single_star_1']) {
  assert.ok(names.has(required), `cardParts 图集缺少 ${required}`);
}

console.log('room card presentation verification passed');

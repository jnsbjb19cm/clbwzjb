import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const main = read('src/main.js');
const js = read('src/ui/BattleRoomCardPresentation.js');
const css = read('src/ui/BattleRoomCardPresentation.css');
const layout = read('src/ui/BattleRoomReferenceFix.css');
const atlas = JSON.parse(read('src/data/atlas/preload_cardParts.json'));
const names = new Set(atlas.sprites.map((frame) => frame.name));

assert.match(main, /installBattleRoomCardPresentation/, '入口必须安装卡牌表现补丁');
assert.match(main, /BattleRoomReferenceFix\.css/, '入口必须最后加载参考图布局修复');
assert.match(js, /card_bg_\$\{meta\.level\}/, '卡牌背景必须按等级读取图集');
assert.match(js, /cardType_\$\{/, '卡牌功能图标必须读取 cardType 图集帧');
assert.match(js, /上一页/, '抽屉必须显示上一页文字');
assert.match(js, /下一页/, '抽屉必须显示下一页文字');
assert.match(js, /卡牌特性/, '悬停提示必须显示卡牌特性');
assert.match(css, /room-card-tooltip/, '必须有卡牌悬停提示样式');
assert.match(layout, /room-pve-like \.room-mid-actions/, 'PVE按钮布局必须独立定义');
assert.match(layout, /room-pve-like \.room-ready-btn/, '开始按钮必须独立定义');

for (const required of ['lock', 'card_bg_1', 'card_bg_2', 'card_bg_3', 'card_bg_4', 'card_bg_5', 'card_bg_6', 'cardType_1', 'cardType_2', 'cardType_3', 'cardType_4']) {
  assert.ok(names.has(required), `cardParts 图集缺少 ${required}`);
}

console.log('room card presentation verification passed');

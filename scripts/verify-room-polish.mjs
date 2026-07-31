import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const main = read('src/main.js');
const css = read('src/ui/BattleRoomPolish.css');
const finalCss = read('src/ui/BattleRoomPolishFinal.css');
const polish = read('src/ui/BattleRoomPolish.js');
const dragFix = read('src/ui/BattleCriticalFixes.js');

assert.match(main, /BattleRoomPolishFinal\.css/, 'main.js 必须最后加载房间精修覆盖层');
assert.match(main, /installBattleRoomPolish\(\)/, 'main.js 必须安装房间精修逻辑');

assert.match(css, /room-right-side[\s\S]*width:\s*36\.8%/i, '红方区域必须与蓝方使用相同容器宽度');
assert.match(finalCss, /room-vs[\s\S]*top:\s*41\.2%/i, 'VS 必须使用校准后的纵向位置');
assert.match(finalCss, /font-size:\s*clamp\(15px/i, '准备房基础字体必须放大');
assert.match(finalCss, /more-dropdown[\s\S]*max-height:\s*13%/i, '更多菜单必须限制高度');

for (const action of ['shop', 'bag', 'smithy', 'hero', 'mail', 'friend']) {
  assert.match(polish, new RegExp(`${action}:\\s*'`), `缺少房间内 ${action} 面板标题`);
}
assert.match(polish, /stopImmediatePropagation\(\)/, '房间按钮必须拦截旧页面跳转监听器');
assert.match(polish, /new BagView\(/, '背包必须直接渲染到准备房面板');
assert.match(polish, /new ShopView\(/, '商城必须直接渲染到准备房面板');
assert.match(polish, /new SmithyView\(/, '打造必须直接渲染到准备房面板');
assert.match(polish, /new TalentView\(/, '人物/技能必须直接渲染到准备房面板');
assert.doesNotMatch(polish, /app\.navigate\(/, '房间工具按钮不得调用 App.navigate 离开准备房');

assert.match(
  dragFix,
  /setDragImage\(transparentDragImage,\s*0,\s*0\)/,
  '1×1透明拖拽图修复必须保留',
);
assert.match(dragFix, /#drag-ghost/, '自定义拖拽预览必须保留');

console.log('room polish verification passed');

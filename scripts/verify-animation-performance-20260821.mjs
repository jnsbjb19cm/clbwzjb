import assert from 'node:assert/strict';
import fs from 'node:fs';

const mushroomMeta = JSON.parse(fs.readFileSync('assets/sprites/unit_anim/58.json', 'utf8'));
assert.ok(
  Number(mushroomMeta.frameW) <= 264 && Number(mushroomMeta.frameH) <= 264,
  `蘑菇仙人运行帧过大：${mushroomMeta.frameW}x${mushroomMeta.frameH}`,
);

const viewportRenderer = fs.readFileSync('src/ui/UnitAnimationViewportFinal.js', 'utf8');
assert.match(
  viewportRenderer,
  /visibleFrameBounds[\s\S]*visibleSourceW[\s\S]*fullScreenDest/,
  '完整攻击帧应按有效像素边界做视口定位，不能让透明留白推动单位',
);

const runtimeRenderer = fs.readFileSync('src/ui/BattlefieldRuntimeStability20260810.js', 'utf8');
assert.match(
  runtimeRenderer,
  /Number\(fx\.res\)\s*===\s*54[^\n]*2\.[0-9]+/,
  '极·寒冰椰子爆炸应使用大于两格的专属视觉尺寸',
);

console.log('animation placement/performance regression: PASS');

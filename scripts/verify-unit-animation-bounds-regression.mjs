import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Vite publicDir=assets；wide bake / compact 也写入 assets/sprites/unit_anim。
// 必须审计浏览器真正加载的运行时目录，不能再读历史 sprites/unit_anim 副本。
const ANIM_DIR = path.join(ROOT, 'assets', 'sprites', 'unit_anim');
const manifest = JSON.parse(fs.readFileSync(path.join(ANIM_DIR, 'manifest.json'), 'utf8'));
const MIN_SAFE_MARGIN = 4;

const audited = [];
const offenders = [];

for (const res of manifest.baked ?? []) {
  const metaPath = path.join(ANIM_DIR, `${res}.json`);
  if (!fs.existsSync(metaPath)) {
    offenders.push({ res, problem: 'missing-json' });
    continue;
  }

  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  const frameW = Number(meta.frameW);
  const frameH = Number(meta.frameH);
  if (!(frameW > 0) || !(frameH > 0)) {
    offenders.push({ res, problem: 'invalid-frame-size', frameW, frameH });
    continue;
  }

  let minMargin = Infinity;
  let worst = null;
  let frameCount = 0;

  for (const [animationName, animation] of Object.entries(meta.animations ?? {})) {
    for (let frameIndex = 0; frameIndex < (animation.frames ?? []).length; frameIndex += 1) {
      const frame = animation.frames[frameIndex];
      const bounds = frame?.bounds;
      if (!bounds) continue;
      frameCount += 1;
      const margins = {
        left: Number(bounds.left),
        top: Number(bounds.top),
        right: frameW - 1 - Number(bounds.right),
        bottom: frameH - 1 - Number(bounds.bottom),
      };
      for (const [side, margin] of Object.entries(margins)) {
        if (!Number.isFinite(margin)) continue;
        if (margin < minMargin) {
          minMargin = margin;
          worst = { animationName, frameIndex, side, margin, bounds };
        }
      }
    }
  }

  audited.push({ res, frameW, frameH, frameCount, minMargin, worst, compactedFrom: meta.compactedFrom ?? null });
  if (frameCount > 0 && minMargin < MIN_SAFE_MARGIN) {
    offenders.push({ res, frameW, frameH, minMargin, worst, compactedFrom: meta.compactedFrom ?? null });
  }
}

console.log(`unit animation bounds audit: ${audited.length} baked packs, safe margin >= ${MIN_SAFE_MARGIN}px`);
if (offenders.length) {
  console.error('unsafe baked unit animations:');
  for (const item of offenders) {
    if (item.problem) {
      console.error(`  res=${item.res}: ${item.problem}`);
      continue;
    }
    const w = item.worst;
    console.error(
      `  res=${item.res} frame=${item.frameW}x${item.frameH} minMargin=${item.minMargin} `
      + `at ${w?.animationName ?? '?'}[${w?.frameIndex ?? '?'}].${w?.side ?? '?'}`,
    );
  }
}

assert.equal(
  offenders.length,
  0,
  `发现 ${offenders.length} 个单位动画包贴到烘焙画布边缘：${offenders.map((item) => item.res).join(', ')}`,
);

console.log('unit animation bounds regression: PASS');

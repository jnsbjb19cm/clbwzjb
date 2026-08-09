import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BULLET_DIR = path.join(ROOT, 'assets', 'sprites', 'bullets', 'anim');
const MIN_SAFE_MARGIN = 4;

assert.ok(fs.existsSync(BULLET_DIR), `missing bullet animation directory: ${BULLET_DIR}`);

const files = fs.readdirSync(BULLET_DIR)
  .filter((name) => /^\d+\.json$/.test(name))
  .sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10));

const audited = [];
const offenders = [];

for (const file of files) {
  const meta = JSON.parse(fs.readFileSync(path.join(BULLET_DIR, file), 'utf8'));
  const res = String(meta.res ?? file.replace(/\.json$/, ''));
  const frameW = Number(meta.frameW);
  const frameH = Number(meta.frameH);
  if (!(frameW > 0) || !(frameH > 0)) {
    offenders.push({ res, problem: 'invalid-frame-size', frameW, frameH });
    continue;
  }

  const impact = meta.animations?.baoza;
  if (!impact?.frames?.length) continue;

  let minMargin = Infinity;
  let worst = null;
  for (let frameIndex = 0; frameIndex < impact.frames.length; frameIndex += 1) {
    const bounds = impact.frames[frameIndex]?.bounds;
    if (!bounds) continue;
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
        worst = { frameIndex, side, margin, bounds };
      }
    }
  }

  audited.push({ res, frameW, frameH, frames: impact.frames.length, minMargin, worst });
  if (Number.isFinite(minMargin) && minMargin < MIN_SAFE_MARGIN) {
    offenders.push({ res, frameW, frameH, minMargin, worst });
  }
}

console.log(`bullet impact bounds audit: ${audited.length} baoza packs, safe margin >= ${MIN_SAFE_MARGIN}px`);
if (offenders.length) {
  console.error('unsafe projectile impact animations:');
  for (const item of offenders) {
    if (item.problem) {
      console.error(`  res=${item.res}: ${item.problem}`);
      continue;
    }
    console.error(
      `  res=${item.res} frame=${item.frameW}x${item.frameH} minMargin=${item.minMargin} `
      + `at baoza[${item.worst?.frameIndex ?? '?'}].${item.worst?.side ?? '?'}`,
    );
  }
}

assert.equal(
  offenders.length,
  0,
  `发现 ${offenders.length} 个子弹命中特效贴到烘焙画布边缘：${offenders.map((item) => item.res).join(', ')}`,
);

// 花生神射手的 Bullet18 是这次实机报告的已知回归样本，必须确实进入审计且安全。
const peanut = audited.find((item) => item.res === '18');
assert.ok(peanut, 'Bullet18/花生神射手 baoza 必须存在');
assert.ok(peanut.frameW >= 320, `Bullet18 必须使用宽画布重烘焙，actual=${peanut.frameW}`);
assert.ok(peanut.minMargin >= MIN_SAFE_MARGIN, `Bullet18 仍贴边，margin=${peanut.minMargin}`);

console.log('bullet animation bounds regression: PASS');

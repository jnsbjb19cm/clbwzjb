/**
 * 验收烘焙帧：导出对比图并检测顶部裁切 / 关键区域像素
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ANIM_DIR = path.join(ROOT, 'assets/sprites/unit_anim');
const OUT_DIR = path.join(ROOT, 'assets/sprites/unit_anim/_verify');

const DEFAULT_RES = [7, 12, 18, 20, 40, 45];
const CHECK_ANIMS = ['default', 'flying', 'attacking', 'moving'];

function topRowOpaque(data, width, height, rows = 20) {
  let opaque = 0;
  const limit = Math.min(rows, height);
  for (let y = 0; y < limit; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 32) opaque += 1;
    }
  }
  return opaque;
}

async function analyzeFrame(pngPath, frame, frameH) {
  const top = frame.y;
  const left = frame.x + (frame.bounds?.left ?? 0);
  const cropW = frame.w;
  const cropH = frame.h;
  const { data, info } = await sharp(pngPath)
    .extract({ left: frame.x, top, width: cropW, height: cropH })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const b = frame.bounds ?? {};
  const boundsH = (b.bottom ?? 0) - (b.top ?? 0) + 1;
  return {
    bounds: b,
    boundsH,
    opaque: b.opaque ?? 0,
    top20Opaque: topRowOpaque(data, info.width, info.height, 20),
    frameFill: boundsH / frameH,
  };
}

async function verifyRes(res) {
  const jsonPath = path.join(ANIM_DIR, `${res}.json`);
  const pngPath = path.join(ANIM_DIR, `${res}.png`);
  if (!fs.existsSync(jsonPath) || !fs.existsSync(pngPath)) {
    return { res, error: 'missing assets' };
  }

  const meta = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const report = {
    res,
    frameW: meta.frameW,
    frameH: meta.frameH,
    flying: meta.flying,
    drawFootY: meta.drawFootY,
    uniformBounds: meta.uniformBounds,
    anims: {},
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });

  for (const animName of CHECK_ANIMS) {
    const anim = meta.animations?.[animName];
    if (!anim?.frames?.length) continue;
    const fr = anim.frames[0];
    const stats = await analyzeFrame(pngPath, fr, meta.frameH);
    report.anims[animName] = stats;

    const outName = `${res}_${animName}_f0.png`;
    await sharp(pngPath)
      .extract({ left: fr.x, top: fr.y, width: fr.w, height: fr.h })
      .toFile(path.join(OUT_DIR, outName));
  }

  return report;
}

function printReport(report) {
  if (report.error) {
    console.log(`  res ${report.res}: ${report.error}`);
    return;
  }
  console.log(`\n=== res ${report.res} (flying=${report.flying}) ${report.frameW}x${report.frameH} ===`);
  if (report.drawFootY) {
    console.log(`  drawFootY: ${JSON.stringify(report.drawFootY)}`);
  }
  for (const [name, s] of Object.entries(report.anims)) {
    const clipWarn = (s.bounds?.top ?? 99) < 8 && report.flying && name === 'flying'
      ? ' [WARN bounds near top edge - possible bake clip]'
      : '';
    const tightWarn = s.frameFill < 0.35 && report.flying
      ? ' [WARN tight bounds <35% frame]'
      : '';
    console.log(
      `  ${name}: boundsH=${s.boundsH} fill=${(s.frameFill * 100).toFixed(0)}%`
      + ` top20=${s.top20Opaque} opaque=${s.opaque}${clipWarn}${tightWarn}`,
    );
  }
}

async function main() {
  const onlyRes = process.argv.slice(2).map(Number).filter(Number.isFinite);
  const resList = onlyRes.length ? onlyRes : DEFAULT_RES;

  console.log(`verify-baked-frames -> ${OUT_DIR}`);
  const reports = [];
  for (const res of resList) {
    const r = await verifyRes(res);
    reports.push(r);
    printReport(r);
  }

  const flyingIssues = reports.filter((r) =>
    r.flying && r.anims.flying && (r.anims.flying.bounds?.top ?? 99) < 8,
  );
  if (flyingIssues.length) {
    console.log(`\n⚠ ${flyingIssues.length} flying unit(s) may have top clip at bake time`);
    process.exitCode = 1;
  } else {
    console.log('\n✓ No obvious flying top-clip detected');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
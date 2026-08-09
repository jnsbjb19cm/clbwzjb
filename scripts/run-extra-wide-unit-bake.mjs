import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sourcePath = path.join(__dirname, 'rebake-wide-unit-animations.mjs');
const generatedPath = path.join(__dirname, '.rebake-extra-wide.generated.mjs');
const DEBUG_FRAME_SIZE = 768;

const source = fs.readFileSync(sourcePath, 'utf8');
const patched = source.replace(
  /const WIDE_FRAME_SIZE = 600;/,
  `const WIDE_FRAME_SIZE = ${DEBUG_FRAME_SIZE};`,
);
if (patched === source) {
  throw new Error('未找到 WIDE_FRAME_SIZE = 600，无法生成 extra-wide 调试烘焙脚本');
}

fs.writeFileSync(generatedPath, patched, 'utf8');
try {
  const args = process.argv.slice(2);
  const result = spawnSync(process.execPath, [generatedPath, ...args], {
    cwd: path.resolve(__dirname, '..'),
    stdio: 'inherit',
    env: process.env,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status ?? 1;
} finally {
  try { fs.unlinkSync(generatedPath); } catch {}
}

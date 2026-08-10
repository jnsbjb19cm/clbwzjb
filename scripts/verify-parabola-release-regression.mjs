import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const expected = new Map([
  [9, 10],
  [17, 9],
  [54, 9],
  [72, 13],
]);

for (const [res, releaseFrame] of expected) {
  const file = path.join(ROOT, `assets/sprites/unit_anim/${res}.json`);
  const meta = JSON.parse(fs.readFileSync(file, 'utf8'));
  const keys = Object.keys(meta.animations ?? {}).filter((key) => (
    key === 'attacking' || key.startsWith('attacking_') || key.startsWith('attack_')
  ));
  assert.ok(keys.length, `res=${res} has no attack animation`);
  for (const key of keys) {
    const anim = meta.animations[key];
    if (!anim?.frames?.length) continue;
    const expectedFrame = Math.min(anim.frames.length - 1, releaseFrame);
    assert.equal(anim.releaseFrame, expectedFrame, `res=${res} ${key} releaseFrame`);
    assert.equal(anim.releaseSource, 'dragonbones-throw-apex-20260810', `res=${res} ${key} releaseSource`);
  }
  assert.equal(meta.parabolaReleaseFrame, releaseFrame, `res=${res} calibrated metadata`);
}

console.log('parabola release regression: PASS');

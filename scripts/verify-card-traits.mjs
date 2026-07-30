import assert from 'node:assert/strict';
import {
  getAttackPattern,
  getCardTraits,
  isSuicideCard,
} from '../src/core/CardTraitRegistry.js';
import { Projectile } from '../src/battle/Projectile.js';

assert.deepEqual(
  [30, 40, 61, 65].filter(isSuicideCard),
  [40, 61, 65],
);
for (const id of [30, 38, 53, 66, 88, 93]) {
  assert.equal(isSuicideCard(id), false, `card ${id} 不应被 effect=7/17 误判为自爆`);
}

for (const id of [16, 18, 48, 54, 56, 58, 62, 64, 72, 74, 75, 76, 92, 95, 100, 101, 113, 116, 118]) {
  assert.ok(getAttackPattern(id), `card ${id} 应有范围攻击形状`);
}

assert.equal(getCardTraits(17).slowSec, 4);
assert.equal(getCardTraits(20).preferFlying, true);
assert.equal(getCardTraits(27).projectileReflectChance, 0.35);
assert.equal(getCardTraits(77).freezeChance, 0.3);
assert.equal(getCardTraits(88).blockProjectiles, true);
assert.equal(getCardTraits(97).lifestealRatio, 0.3);
assert.equal(getCardTraits(107).healMaxHpOnHit, 0.2);

const projectile = new Projectile({
  owner: 'player',
  lane: 2,
  startCol: 1,
  hitLane: 2,
  hitCol: 5,
  damage: 10,
  sourceUid: 1,
  delay: 0.2,
});
projectile.update(0.1);
assert.equal(projectile.launched, false);
assert.equal(projectile.progress, 0);
projectile.update(0.11);
assert.equal(projectile.launched, true);
assert.ok(projectile.progress > 0);

console.log('card trait checks passed');

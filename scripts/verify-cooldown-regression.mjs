import assert from 'node:assert/strict';
import { getCardCooldownVisualState } from '../src/battle/cooldownUtils.js';

const state = getCardCooldownVisualState(0, 30);
assert.equal(state.effectiveMaxCd, 5);
assert.equal(state.maskScale, 0);

const midState = getCardCooldownVisualState(2.5, 30);
assert.ok(Math.abs(midState.maskScale - 0.5) < 1e-9);

const endState = getCardCooldownVisualState(5, 30);
assert.ok(Math.abs(endState.maskScale - 1) < 1e-9);

console.log('cooldown regression checks passed');

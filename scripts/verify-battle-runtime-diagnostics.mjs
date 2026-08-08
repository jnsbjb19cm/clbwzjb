import assert from 'node:assert/strict';
import {
  BattleRuntimeError,
  clearBattleRuntimeErrors,
  guardBattlePromise,
  guardBattleRuntime,
} from '../src/battle/BattleRuntimeDiagnostics.js';

const previousConsoleError = console.error;
console.error = () => {};

try {
  clearBattleRuntimeErrors();
  const fallback = guardBattleRuntime(
    'verification.capture',
    { tick: 7, uid: 99 },
    () => {
      throw new Error('synchronous probe');
    },
    42,
  );
  assert.equal(fallback, 42);
  assert.equal(globalThis.__battleRuntimeErrors.length, 1);
  assert.equal(globalThis.__battleRuntimeErrors[0].phase, 'verification.capture');
  assert.equal(globalThis.__battleRuntimeErrors[0].context.uid, 99);

  await guardBattlePromise(
    'verification.promise',
    { skillId: 503 },
    Promise.reject(new Error('asynchronous probe')),
  );
  assert.equal(globalThis.__battleRuntimeErrors.length, 2);
  assert.equal(globalThis.__battleRuntimeErrors[1].phase, 'verification.promise');

  globalThis.__battleThrowRuntimeErrors = true;
  assert.throws(
    () => guardBattleRuntime('verification.throw', { cardId: 58 }, () => {
      throw new Error('throw probe');
    }),
    (error) => error instanceof BattleRuntimeError
      && error.phase === 'verification.throw'
      && error.context.cardId === 58
      && error.cause?.message === 'throw probe',
  );
} finally {
  delete globalThis.__battleThrowRuntimeErrors;
  console.error = previousConsoleError;
}

console.log('battle runtime diagnostic verification passed');

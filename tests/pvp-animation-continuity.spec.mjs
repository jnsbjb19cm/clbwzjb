import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

test('repeated authority snapshots do not restart or endlessly extend one attack', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const result = await page.evaluate(async () => {
    const view = window.__pvpFixtureBattle;
    const socket = window.__pvpFixtureSocket;
    socket.emitFixture('pvp:deploy', { team: 'blue', cardId: 1, lane: 2, col: 2 });
    await new Promise((resolve) => setTimeout(resolve, 60));

    const unit = view.engine.units.find((entry) => !entry.pvpNeutral && entry.team === 'player');
    if (!unit) throw new Error('fixture unit missing');
    const apply = window.__applyPvpAnimationContinuityForTest;

    view.engine.time = 10;
    apply(view, {
      units: [{
        uid: unit.uid,
        neutral: false,
        state: 'attacking',
        animState: 'attacking',
        animUntil: 10.4,
        attackToken: 7,
      }],
    });
    const firstUntil = unit._attackAnimUntil;
    const firstStartedAt = unit.__pvpContinuityAttackStartedAt;

    view.engine.time = 10.1;
    apply(view, {
      units: [{
        uid: unit.uid,
        neutral: false,
        state: 'attacking',
        animState: 'attacking',
        animUntil: 10.4,
        attackToken: 7,
      }],
    });
    const repeatedUntil = unit._attackAnimUntil;
    const repeatedStartedAt = unit.__pvpContinuityAttackStartedAt;

    view.engine.time = 10.2;
    apply(view, {
      units: [{
        uid: unit.uid,
        neutral: false,
        state: 'attacking',
        animState: 'attacking',
        animUntil: 10.6,
        attackToken: 8,
      }],
    });
    const nextUntil = unit._attackAnimUntil;
    const nextStartedAt = unit.__pvpContinuityAttackStartedAt;

    return {
      verify: window.__verifyPvpAnimationContinuityFinal?.(),
      firstUntil,
      repeatedUntil,
      nextUntil,
      firstStartedAt,
      repeatedStartedAt,
      nextStartedAt,
    };
  });

  expect(result.verify?.enabled).toBeTruthy();
  expect(result.verify?.tokenGated).toBeTruthy();
  expect(result.repeatedUntil).toBeCloseTo(result.firstUntil, 5);
  expect(result.repeatedStartedAt).toBeCloseTo(result.firstStartedAt, 5);
  expect(result.nextUntil).toBeGreaterThan(result.repeatedUntil);
  expect(result.nextStartedAt).toBeGreaterThan(result.repeatedStartedAt);
});

test('moving snapshot waits for a special animation window to finish before clearing it', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const result = await page.evaluate(async () => {
    const view = window.__pvpFixtureBattle;
    const socket = window.__pvpFixtureSocket;
    socket.emitFixture('pvp:deploy', { team: 'blue', cardId: 1, lane: 1, col: 1 });
    await new Promise((resolve) => setTimeout(resolve, 60));
    const unit = view.engine.units.find((entry) => !entry.pvpNeutral && entry.team === 'player');
    const apply = window.__applyPvpAnimationContinuityForTest;

    view.engine.time = 20;
    apply(view, {
      units: [{
        uid: unit.uid,
        neutral: false,
        state: 'jump',
        animState: 'jump',
        animUntil: 20.7,
        jumpToken: 4,
      }],
    });
    const activeUntil = unit._forcedAnimUntil;

    view.engine.time = 20.2;
    apply(view, {
      units: [{ uid: unit.uid, neutral: false, state: 'moving', animState: 'moving' }],
    });
    const keptState = unit._forcedAnimState;

    view.engine.time = activeUntil + 0.01;
    apply(view, {
      units: [{ uid: unit.uid, neutral: false, state: 'moving', animState: 'moving' }],
    });

    return {
      keptState,
      clearedState: unit._forcedAnimState,
      clearedUntil: unit._forcedAnimUntil,
    };
  });

  expect(result.keptState).toBe('jump');
  expect(result.clearedState).toBeNull();
  expect(result.clearedUntil).toBe(0);
});

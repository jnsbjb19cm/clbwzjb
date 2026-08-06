import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

test('frozen and slowed masks reuse the same offscreen canvas size', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(160);

  const result = await page.evaluate(() => {
    const view = window.__pvpFixtureBattle;
    const renderer = view.renderer;
    const engine = view.engine;
    const unit = engine.units[0];
    unit.slowedUntil = engine.time + 10;
    const layout = {
      portraitX: 0,
      portraitY: 0,
      portraitW: 96,
      portraitH: 112,
      flipX: false,
      cellTop: 0,
      cx: 48,
      footY: 100,
      circleSize: 52,
    };

    renderer.drawStatusEffects(renderer.ctx, unit, engine, layout);
    const first = window.__verifyBattleStatusFxPerformanceFinal?.();
    renderer.drawStatusEffects(renderer.ctx, unit, engine, layout);
    const second = window.__verifyBattleStatusFxPerformanceFinal?.();
    return { first, second };
  });

  expect(result.first?.enabled).toBeTruthy();
  expect(result.first?.resizesEveryFrame).toBeFalsy();
  expect(result.first?.allocations).toBeGreaterThanOrEqual(1);
  expect(result.second?.allocations).toBe(result.first.allocations);
  expect(result.second?.reuses).toBeGreaterThan(result.first.reuses);
  expect(result.second?.maxCachedSizesPerRenderer).toBe(16);
});

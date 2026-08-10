import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

test('frozen and slowed status rendering stays single-pass without offscreen unit redraws', async ({ page }) => {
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
    const first = structuredClone(window.__verifyBattlefieldRuntimeStability20260810?.());
    renderer.drawStatusEffects(renderer.ctx, unit, engine, layout);
    const second = structuredClone(window.__verifyBattlefieldRuntimeStability20260810?.());
    return { first, second };
  });

  expect(result.first?.enabled).toBeTruthy();
  expect(result.first?.statusUsesSingleSpritePass).toBeTruthy();
  expect(result.first?.statusOffscreenUnitRedraw).toBeFalsy();
  expect(result.first?.status?.slowed).toBeTruthy();
  expect(result.first?.status?.singleSpritePass).toBeTruthy();
  expect(result.first?.status?.offscreenUnitRedraw).toBeFalsy();
  expect(result.second?.status?.slowed).toBeTruthy();
  expect(result.second?.status?.singleSpritePass).toBeTruthy();
  expect(result.second?.status?.offscreenUnitRedraw).toBeFalsy();
});

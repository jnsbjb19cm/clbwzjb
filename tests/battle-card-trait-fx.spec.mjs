import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

test('card attack feedback uses different profiles for major combat traits', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(160);

  const result = await page.evaluate(() => window.__verifyBattleCardTraitFxFinal?.());
  expect(result?.enabled).toBeTruthy();
  expect(result?.fire).toBe('fire');
  expect(result?.ice).toBe('ice');
  expect(result?.poison).toBe('poison');
  expect(result?.lightning).toBe('lightning');
  expect(result?.drain).toBe('drain');
  expect(result?.area).toBe('area');
});

import { expect, test } from '@playwright/test';

async function enterBattle(page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('.bottom-nav-btn[data-route="battle"]').click();
  await expect(page.locator('.game-room.room-deck-ui-v3')).toBeVisible();
  await page.locator('#room-ready-btn').click();
  await expect(page.locator('#battle-canvas')).toBeVisible();
  await page.waitForTimeout(800);
}

test('ice columns fill both viewport edges and combat canvas stays above them', async ({ page }) => {
  await enterBattle(page);

  const result = await page.evaluate(() => {
    const left = document.querySelector('.bg-layer-left-column');
    const right = document.querySelector('.bg-layer-right-column');
    const canvas = document.querySelector('#battle-canvas');
    const rect = (node) => node?.getBoundingClientRect?.() ?? null;
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      left: rect(left),
      right: rect(right),
      canvas: rect(canvas),
      leftZ: Number(getComputedStyle(left).zIndex),
      rightZ: Number(getComputedStyle(right).zIndex),
      canvasZ: Number(getComputedStyle(canvas).zIndex),
    };
  });

  expect(result.left?.left).toBeLessThanOrEqual(1);
  expect(result.left?.top).toBeLessThanOrEqual(1);
  expect(result.left?.bottom).toBeGreaterThanOrEqual(result.height - 1);
  expect(result.right?.right).toBeGreaterThanOrEqual(result.width - 1);
  expect(result.right?.top).toBeLessThanOrEqual(1);
  expect(result.right?.bottom).toBeGreaterThanOrEqual(result.height - 1);
  expect(result.left?.width).toBeGreaterThan(180);
  expect(result.right?.width).toBeGreaterThan(180);
  expect(result.canvasZ).toBeGreaterThan(result.leftZ);
  expect(result.canvasZ).toBeGreaterThan(result.rightZ);
});

test('lane centers are distinct and impact effects keep the requested hit lane', async ({ page }) => {
  await enterBattle(page);

  const audit = await page.evaluate(() => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    view.engine.spawnImpactFx(0, 2, 10, 4);
    view.engine.spawnImpactFx(2, 5, 10, 4);
    view.engine.spawnImpactFx(4, 8, 10, 4);
    return window.__verifyBattlefieldLaneFxFinal?.();
  });

  expect(audit?.enabled).toBeTruthy();
  expect(audit?.laneCenters).toHaveLength(5);
  for (let index = 1; index < audit.laneCenters.length; index += 1) {
    expect(audit.laneCenters[index]).toBeGreaterThan(audit.laneCenters[index - 1]);
  }
  expect(audit?.impacts?.slice(-3).map((fx) => fx.lane)).toEqual([0, 2, 4]);

  await page.screenshot({
    path: 'test-results/battle-columns-and-lanes.png',
    fullPage: true,
  });
});

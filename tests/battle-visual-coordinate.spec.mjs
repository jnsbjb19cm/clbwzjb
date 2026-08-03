import { expect, test } from '@playwright/test';

async function enterBattle(page, viewport = { width: 1746, height: 864 }) {
  await page.setViewportSize(viewport);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('.bottom-nav-btn[data-route="battle"]').click();
  await expect(page.locator('.game-room.room-deck-ui-v3')).toBeVisible();
  await page.locator('#room-ready-btn').click();
  await expect(page.locator('#battle-canvas')).toBeVisible();
  await page.waitForTimeout(900);
}

test('visual grid and mouse use one reversible client-to-cell mapping', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(() => window.__verifyBattlefieldCoordinateAuthorityFinal?.());
  expect(result?.enabled).toBeTruthy();
  for (const sample of result.roundTrips) {
    expect(sample.mappedLane).toBe(sample.lane);
    expect(sample.mappedCol).toBe(sample.col);
    expect(Math.abs(sample.clientErrorX)).toBeLessThan(1);
    expect(Math.abs(sample.clientErrorY)).toBeLessThan(1);
  }
});

test('drag ghost follows the pointer instead of a different grid rectangle', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(() => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    const ghost = document.querySelector('#drag-ghost');
    view.dragHandIndex = 0;
    ghost.classList.remove('hidden');
    const clientX = 733;
    const clientY = 481;
    document.dispatchEvent(new DragEvent('dragover', {
      bubbles: true,
      cancelable: true,
      clientX,
      clientY,
      dataTransfer: new DataTransfer(),
    }));
    return {
      clientX,
      clientY,
      left: Number.parseFloat(ghost.style.left),
      top: Number.parseFloat(ghost.style.top),
    };
  });
  expect(Math.abs(result.left - result.clientX)).toBeLessThan(2);
  expect(Math.abs(result.top - result.clientY)).toBeLessThan(2);
});

test('unit groups keep the approved visible scale and stay equal across lanes', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(() => window.__verifyBattlefieldUnitSizeFinal?.());
  expect(result?.enabled).toBeTruthy();
  expect(result.targetFactors.normal).toBeCloseTo(1.78, 6);
  expect(result.targetFactors.oversized).toBeCloseTo(1.46, 6);
  expect(result.targetFactors.undersized).toBeCloseTo(2.22, 6);
  for (const sample of result.samples) {
    const factors = sample.scaleByLane.map((lane) => lane.effectiveFactor);
    expect(Math.max(...factors) - Math.min(...factors)).toBeLessThan(1e-9);
  }
});

test('summon effect center is the summoned unit foot on screen', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(() => window.__verifyBattlefieldCoordinateAuthorityFinal?.());
  expect(result?.deployProbe).toBeTruthy();
  expect(Math.abs(result.deployProbe.effectClientX - result.deployProbe.unitClientX)).toBeLessThan(2);
  expect(Math.abs(result.deployProbe.effectClientY - result.deployProbe.unitFootClientY)).toBeLessThan(2);
});

test('super wheat projectile starts at its visible muzzle and stays on its lane', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(() => window.__verifyBattlefieldCoordinateAuthorityFinal?.());
  expect(result?.superWheatProbe?.sourceRes).toBe(91);
  expect(Math.abs(result.superWheatProbe.drawClientX - result.superWheatProbe.muzzleClientX)).toBeLessThan(2);
  expect(Math.abs(result.superWheatProbe.drawClientY - result.superWheatProbe.muzzleClientY)).toBeLessThan(2);
  expect(result.superWheatProbe.sourceLane).toBe(result.superWheatProbe.visualLane);
});

test('tomato bomb and selected target cell share the same screen anchor', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(() => window.__verifyBattlefieldCoordinateAuthorityFinal?.());
  expect(result?.tomatoProbe?.skillId).toBe(500);
  expect(Math.abs(result.tomatoProbe.drawClientX - result.tomatoProbe.cellClientX)).toBeLessThan(2);
  expect(Math.abs(result.tomatoProbe.drawClientY - result.tomatoProbe.cellClientY)).toBeLessThan(2);
});

test('ice columns touch all four viewport edges', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(() => {
    const left = document.querySelector('.bg-layer-left-column')?.getBoundingClientRect();
    const right = document.querySelector('.bg-layer-right-column')?.getBoundingClientRect();
    return {
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      left: left ? { left: left.left, top: left.top, bottom: left.bottom } : null,
      right: right ? { right: right.right, top: right.top, bottom: right.bottom } : null,
    };
  });
  expect(Math.abs(result.left.left)).toBeLessThan(1);
  expect(Math.abs(result.left.top)).toBeLessThan(1);
  expect(Math.abs(result.left.bottom - result.viewportHeight)).toBeLessThan(1);
  expect(Math.abs(result.right.right - result.viewportWidth)).toBeLessThan(1);
  expect(Math.abs(result.right.top)).toBeLessThan(1);
  expect(Math.abs(result.right.bottom - result.viewportHeight)).toBeLessThan(1);
});

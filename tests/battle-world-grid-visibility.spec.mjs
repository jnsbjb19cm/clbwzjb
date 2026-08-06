import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

test('grid stays hidden until a card is selected and hides again after cancel', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const overlay = page.locator('.pvp-wilderness-battle #place-grid-overlay');
  await expect(overlay).toHaveClass(/hidden/);
  await expect(overlay).toBeHidden();

  const availableCard = page.locator('.pvp-wilderness-battle #hand [data-hand-idx]:not(.unavailable)').first();
  await expect(availableCard).toBeVisible();
  await availableCard.click();

  await expect(overlay).not.toHaveClass(/hidden/);
  await expect(overlay).toBeVisible();
  await expect(overlay.locator('.place-grid-cell')).toHaveCount(60);

  await page.keyboard.press('Escape');
  await expect(overlay).toHaveClass(/hidden/);
  await expect(overlay).toBeHidden();
});

test('only target-selection skills show the grid', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const overlay = page.locator('.pvp-wilderness-battle #place-grid-overlay');
  await expect(overlay).toBeHidden();

  // 503 为全屏冻结：立即向服务器释放，不进入选格状态。
  await page.evaluate(() => window.__pvpFixtureBattle.tryCastSkillBySlot(0));
  await page.waitForTimeout(80);
  await expect(overlay).toBeHidden();

  // 500 为3×3目标技能：只有此时才显示选区格子。
  await page.evaluate(() => {
    const view = window.__pvpFixtureBattle;
    view.engine.skillLoadout[0] = 500;
    view.engine.heroMp = view.engine.heroMpMax;
    view.engine.skills.cooldowns[500] = 0;
    view.tryCastSkillBySlot(0);
  });
  await expect(overlay).toBeVisible();
  await expect(overlay.locator('.skill-target-ok')).toHaveCount(60);

  await page.keyboard.press('Escape');
  await expect(overlay).toBeHidden();
});

test('mouse cell, card hover and drag ghost use the same real DOM cell center', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const availableCard = page.locator('.pvp-wilderness-battle #hand [data-hand-idx]:not(.unavailable)').first();
  await availableCard.click();

  const targetCell = page.locator('.pvp-wilderness-battle .place-grid-cell[data-lane="2"][data-col="2"]');
  const rect = await targetCell.boundingBox();
  expect(rect).not.toBeNull();
  const pointer = {
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2,
  };

  const mapped = await page.evaluate(({ x, y }) => {
    const view = window.__pvpFixtureBattle;
    return view.pointerToCell({ clientX: x, clientY: y });
  }, pointer);
  expect(mapped).toEqual({ lane: 2, col: 2 });

  await page.mouse.move(pointer.x, pointer.y);
  await expect(targetCell).toHaveClass(/place-hover/);

  const ghostDistance = await page.evaluate(async ({ x, y }) => {
    const view = window.__pvpFixtureBattle;
    const ghost = document.querySelector('.pvp-wilderness-battle #drag-ghost');
    view.dragHandIndex = 0;
    view.renderer.setHover(2, 2);
    ghost.classList.remove('hidden');
    document.dispatchEvent(new DragEvent('dragover', {
      bubbles: true,
      clientX: x,
      clientY: y,
    }));
    await new Promise((resolve) => queueMicrotask(resolve));
    const ghostRect = ghost.getBoundingClientRect();
    const cellRect = document.querySelector(
      '.pvp-wilderness-battle .place-grid-cell[data-lane="2"][data-col="2"]',
    ).getBoundingClientRect();
    const ghostCenter = {
      x: ghostRect.left + ghostRect.width / 2,
      y: ghostRect.top + ghostRect.height / 2,
    };
    const cellCenter = {
      x: cellRect.left + cellRect.width / 2,
      y: cellRect.top + cellRect.height / 2,
    };
    view.dragHandIndex = null;
    ghost.classList.add('hidden');
    return Math.hypot(ghostCenter.x - cellCenter.x, ghostCenter.y - cellCenter.y);
  }, pointer);

  expect(ghostDistance).toBeLessThan(2);
});

test('damage and healing create timed card feedback at the affected unit', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const result = await page.evaluate(() => {
    const view = window.__pvpFixtureBattle;
    view.engine.cardFeedbackFx = [];
    view.engine.spawnFloat(1, 2, -18);
    view.engine.spawnFloat(3, 3, 12);
    return window.__verifyBattleCardFeedbackFinal?.();
  });

  expect(result?.enabled).toBeTruthy();
  expect(result?.kinds).toContain('damage');
  expect(result?.kinds).toContain('heal');
  expect(result?.count).toBeGreaterThanOrEqual(2);

  await page.screenshot({ path: 'test-results/battle-card-feedback.png', fullPage: true });
  await page.waitForTimeout(850);
  const expired = await page.evaluate(() => window.__verifyBattleCardFeedbackFinal?.());
  expect(expired?.count).toBe(0);
});

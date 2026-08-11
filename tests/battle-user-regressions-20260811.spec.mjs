import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

test('mushroom attack full frame remains inside the real canvas viewport at the bottom-right edge', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const result = await page.evaluate(async () => {
    const socket = window.__pvpFixtureSocket;
    await socket.emitAck('pvp:authority:deploy', { cardId: 58, lane: 4, col: 4 });
    await new Promise((resolve) => setTimeout(resolve, 80));

    const snapshot = socket.getSnapshot();
    const mushroom = [...(snapshot.units ?? [])].reverse().find(
      (unit) => !unit.neutral && Number(unit.cardId) === 58,
    );
    if (!mushroom) return { found: false };

    // Put the same real unit at the worst viewport edge. The regression is not about placement
    // legality; it is about the final draw rectangle after full-frame animation expansion.
    mushroom.lane = 4;
    mushroom.col = 11;
    mushroom.state = 'attacking';
    mushroom.animState = 'attacking';
    mushroom.attackToken = (Number(mushroom.attackToken) || 0) + 1;
    mushroom.animUntil = Number(snapshot.t || 0) + 3;
    socket.emitFixture('pvp:authority:snapshot', snapshot);
    await new Promise((resolve) => setTimeout(resolve, 160));

    return {
      found: true,
      verify: window.__verifyUnitAnimationViewportFinal?.() ?? null,
    };
  });

  expect(result.found).toBeTruthy();
  expect(result.verify?.enabled).toBeTruthy();
  expect(result.verify?.lastAttack?.res).toBe(58);
  expect(result.verify?.lastAttack?.usesFullSourceFrame).toBeTruthy();
  expect(result.verify?.lastAttack?.viewportContainsDestination).toBeTruthy();
  expect(result.verify?.lastAttack?.screenDest?.left).toBeGreaterThanOrEqual(-0.5);
  expect(result.verify?.lastAttack?.screenDest?.top).toBeGreaterThanOrEqual(-0.5);
  expect(result.verify?.lastAttack?.screenDest?.right).toBeLessThanOrEqual(result.verify.lastAttack.canvasW + 0.5);
  expect(result.verify?.lastAttack?.screenDest?.bottom).toBeLessThanOrEqual(result.verify.lastAttack.canvasH + 0.5);
});

import { expect, test } from '@playwright/test';

async function enterRoom(page) {
  await page.locator('.bottom-nav-btn[data-route="battle"]').click();
  await expect(page.locator('.game-room.room-deck-ui-v3')).toBeVisible();
}

test('deck drawer has one UI and confirmed deck survives reopening', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.removeItem('clbwz_room_decks_v4');
    localStorage.removeItem('clbwz_room_decks_v3');
    localStorage.removeItem('battle_deck_v2');
    localStorage.removeItem('battle_deck_ids');
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await enterRoom(page);

  await page.locator('#swap-card-btn').click();
  const drawer = page.locator('#card-drawer');
  await expect(drawer).toHaveClass(/open/);
  await expect(drawer.locator(':scope > .deck-drawer-v3')).toHaveCount(1);
  await expect(drawer.locator('.exact-drawer-category, .exact-drawer-pager, .exact-drawer-footer, .room-card-filter-toolbar')).toHaveCount(0);

  const firstFilled = page.locator('#deck-slots-row .v3-deck-slot.filled').first();
  await expect(firstFilled).toBeVisible();
  await firstFilled.dblclick();

  const replacement = page.locator('#drawer-cards .v3-drawer-card:not(.selected):not(.same-name-disabled)').first();
  await expect(replacement).toBeVisible();
  await replacement.click();
  await page.locator('[data-v3-action="confirm"]').click();

  const beforeReload = await page.evaluate(() => window.__verifyBattleRoomDeckUiV3?.());
  expect(beforeReload?.controllerVersion).toBe(4);
  expect(beforeReload?.drawerShellCount).toBe(1);
  expect(beforeReload?.legacyDrawerCount).toBe(0);
  expect(beforeReload?.stored).toBe(true);
  expect(beforeReload?.selected?.length).toBeGreaterThan(0);
  expect(beforeReload?.selected).toEqual(beforeReload?.committed);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await enterRoom(page);

  const afterReload = await page.evaluate(() => window.__verifyBattleRoomDeckUiV3?.());
  expect(afterReload?.controllerVersion).toBe(4);
  expect(afterReload?.drawerShellCount).toBe(1);
  expect(afterReload?.legacyDrawerCount).toBe(0);
  expect(afterReload?.selected).toEqual(beforeReload?.selected);

  await page.screenshot({
    path: 'test-results/deck-room-single-ui.png',
    fullPage: true,
  });
});

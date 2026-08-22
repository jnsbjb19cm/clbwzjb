import { expect, test } from '@playwright/test';

test('opening the card gallery does not throw and renders cards', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('clbwz_auth_token_v1', 'gallery-local-ui-token');
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('.bottom-nav-btn[data-route="gallery"]').click();
  await expect(page.locator('.gallery-page')).toBeVisible();
  await expect(page.locator('.card-item').first()).toBeVisible();
  expect(pageErrors).toEqual([]);
});

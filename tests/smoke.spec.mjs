import { expect, test } from '@playwright/test';

const IGNORED_CONSOLE_ERRORS = [
  /favicon\.ico/i,
  /ERR_CACHE_OPERATION_NOT_SUPPORTED/i,
  /ResizeObserver loop/i,
];

const FATAL_CONSOLE_ERRORS = [
  /Uncaught/i,
  /ReferenceError/i,
  /TypeError/i,
  /SyntaxError/i,
  /is not defined/i,
  /is not a function/i,
  /Failed to resolve module specifier/i,
  /Cannot find module/i,
];

function isIgnored(message) {
  return IGNORED_CONSOLE_ERRORS.some((pattern) => pattern.test(message));
}

function isFatal(message) {
  return FATAL_CONSOLE_ERRORS.some((pattern) => pattern.test(message));
}

test('homepage renders without a blank screen or fatal runtime error', async ({ page }, testInfo) => {
  const pageErrors = [];
  const fatalConsoleErrors = [];
  const consoleErrors = [];

  page.on('pageerror', (error) => {
    pageErrors.push(error.stack || error.message || String(error));
  });

  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (isIgnored(text)) return;
    consoleErrors.push(text);
    if (isFatal(text)) fatalConsoleErrors.push(text);
  });

  const response = await page.goto('/', { waitUntil: 'domcontentloaded' });
  expect(response, 'Vite preview did not return a response').not.toBeNull();
  expect(response?.ok(), `Homepage returned HTTP ${response?.status()}`).toBeTruthy();

  await page.waitForTimeout(2_000);

  const app = page.locator('#app');
  await expect(app).toBeVisible();
  await expect(app).not.toBeEmpty();

  const visibleDescendants = await app.locator('*:visible').count();
  expect(visibleDescendants, 'The app root rendered no visible descendants').toBeGreaterThan(0);

  const geometry = await page.evaluate(() => ({
    bodyWidth: document.body.scrollWidth,
    bodyHeight: document.body.scrollHeight,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  }));
  expect(geometry.bodyWidth).toBeGreaterThan(0);
  expect(geometry.bodyHeight).toBeGreaterThan(0);

  await page.screenshot({
    path: 'test-results/homepage-1920x1080.png',
    fullPage: true,
  });

  await testInfo.attach('browser-console-errors', {
    body: Buffer.from(consoleErrors.length ? consoleErrors.join('\n') : 'none'),
    contentType: 'text/plain',
  });

  expect(pageErrors, `Uncaught page errors:\n${pageErrors.join('\n\n')}`).toEqual([]);
  expect(
    fatalConsoleErrors,
    `Fatal browser console errors:\n${fatalConsoleErrors.join('\n\n')}`,
  ).toEqual([]);
});

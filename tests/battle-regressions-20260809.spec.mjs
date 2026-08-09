import { expect, test } from '@playwright/test';

async function openBattle(page) {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);
}

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

test('hand card DOM stays stable while resources tick so cooldown slots do not flash', async ({ page }) => {
  await openBattle(page);
  const stable = await page.evaluate(() => {
    const view = window.__pvpFixtureBattle;
    const root = view?.viewRoot;
    const hand = root?.querySelector('#hand');
    if (!view || !root || !hand) return false;
    view.renderHand(root);
    const before = hand.querySelector('[data-hand-idx="0"]');
    view.engine.sunlight = Number(view.engine.sunlight || 0) + 1;
    view.engine.food = Number(view.engine.food || 0) + 1;
    view.renderHand(root);
    const after = hand.querySelector('[data-hand-idx="0"]');
    return Boolean(before && before === after);
  });
  expect(stable).toBeTruthy();
});

test('targeted active skill can be released by clicking the skill then a grid cell', async ({ page }) => {
  await openBattle(page);
  const prep = await page.evaluate(async () => {
    const view = window.__pvpFixtureBattle;
    const socket = window.__pvpFixtureSocket;
    if (!view?.engine?.skills || !socket) return { slot: -1 };
    await socket.emitAck('pvp:authority:set-loadout', {
      loadout: [500, 503, 504, null, null, null],
      maxMp: 100,
    });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    view.lastSkillKey = '';
    view.renderSkillPanel(view.viewRoot);
    return {
      slot: 0,
      skillId: view.engine.skillLoadout?.[0] ?? null,
      mp: view.engine.heroMp,
    };
  });
  expect(prep.skillId).toBe(500);
  expect(prep.slot).toBe(0);

  const button = page.locator('[data-skill-slot="0"]');
  await expect(button).toBeVisible();
  await button.click();
  const pendingBefore = await page.evaluate(() => window.__pvpFixtureBattle?.engine?.skills?.pendingSkillId ?? null);
  expect(pendingBefore).toBe(500);

  const cell = page.locator('.place-grid-cell[data-lane="2"][data-col="5"]');
  const box = await cell.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(80);

  const result = await page.evaluate(() => {
    const view = window.__pvpFixtureBattle;
    return {
      pending: view?.engine?.skills?.pendingSkillId ?? null,
      fxCount: view?.engine?.skillFx?.length ?? 0,
      error: view?.engine?.skillTargetError ?? '',
      mp: view?.engine?.heroMp ?? null,
    };
  });
  expect(result.pending).toBeNull();
  expect(result.error).toBe('');
  expect(result.fxCount).toBeGreaterThan(0);
  expect(result.mp).toBeLessThan(prep.mp);
});

test('Flying Shoe first special animation has safe bake margins', async ({ page }) => {
  await openBattle(page);
  const audit = await page.evaluate(async () => {
    const meta = await fetch('/sprites/unit_anim/23.json').then((r) => r.json());
    const frames = meta.animations?.secondAttackStatus?.frames ?? [];
    const margins = frames.map((frame) => ({
      left: frame.bounds?.left ?? 0,
      top: frame.bounds?.top ?? 0,
      right: meta.frameW - 1 - (frame.bounds?.right ?? meta.frameW - 1),
      bottom: meta.frameH - 1 - (frame.bounds?.bottom ?? meta.frameH - 1),
    }));
    return {
      frameW: meta.frameW,
      frameH: meta.frameH,
      minMargin: Math.min(...margins.flatMap((m) => [m.left, m.top, m.right, m.bottom])),
      count: frames.length,
    };
  });
  expect(audit.count).toBeGreaterThan(0);
  expect(audit.minMargin).toBeGreaterThanOrEqual(12);
});

test('production unit sheets are compacted from the extra-wide debug bake', async ({ page }) => {
  await openBattle(page);
  const meta = await page.evaluate(async () => fetch('/sprites/unit_anim/58.json').then((r) => r.json()));
  expect(meta.compactedFrom?.frameW).toBe(768);
  expect(meta.frameW).toBeGreaterThan(220);
  expect(meta.frameW).toBeLessThan(768);
  expect(meta.frameH).toBe(meta.frameW);
});

test('battle FX canvas is not clipped by the logical 12x5 grid wrapper', async ({ page }) => {
  await openBattle(page);
  const overflow = await page.evaluate(() => {
    const field = document.querySelector('.battlefield-wrap');
    return field ? getComputedStyle(field).overflow : null;
  });
  expect(overflow).toBe('visible');
});

test('skill FX are removed after their declared visual lifetime', async ({ page }) => {
  await openBattle(page);
  const cleaned = await page.evaluate(() => {
    const engine = window.__pvpFixtureBattle?.engine;
    if (!engine) return false;
    engine.skillFx.push({
      kind: 'aoe_damage',
      skillId: 500,
      lane: 2,
      col: 5,
      fullScreen: false,
      t: 0,
      duration: 0.2,
      life: 0.2,
    });
    engine.skillEffects = engine.skillFx;
    engine.updateFx(0.25);
    return engine.skillFx.length === 0 && engine.skillEffects.length === 0;
  });
  expect(cleaned).toBeTruthy();
});

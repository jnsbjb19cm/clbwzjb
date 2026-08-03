import { expect, test } from '@playwright/test';

async function enterBattle(page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('.bottom-nav-btn[data-route="battle"]').click();
  await expect(page.locator('.game-room.room-deck-ui-v3')).toBeVisible();
  await page.locator('#room-ready-btn').click();
  await expect(page.locator('#battle-canvas')).toBeVisible();
  await page.waitForTimeout(900);
}

test('unit size groups keep the approved visible baselines on every lane', async ({ page }) => {
  await enterBattle(page);

  const audit = await page.evaluate(() => window.__verifyBattlefieldUnitSizeFinal?.());
  expect(audit?.enabled).toBeTruthy();
  expect(audit?.sourceLaneFactors).toEqual([0.82, 1, 1, 1, 1]);
  expect(audit?.targetFactors).toEqual({
    normal: 1.78,
    oversized: 1.46,
    undersized: 2.22,
  });

  const byName = Object.fromEntries(audit.samples.map((sample) => [sample.name, sample]));
  expect(byName['花生射手']?.group).toBe('normal');
  expect(byName['未列出的普通卡']?.group).toBe('normal');
  expect(byName['黑铁土豆雷']?.group).toBe('oversized');
  expect(byName['飞行忍者']?.group).toBe('oversized');
  expect(byName['三头仙人掌']?.group).toBe('undersized');
  expect(byName['火龙']?.group).toBe('undersized');

  for (const sample of audit.samples) {
    const expected = sample.targetFactor;
    expect(sample.scaleByLane).toHaveLength(5);
    for (const lane of sample.scaleByLane) {
      expect(Math.abs(lane.effectiveFactor - expected)).toBeLessThan(1e-9);
    }
  }
});

test('projectile at progress zero is drawn at the source muzzle, not stale visualLane', async ({ page }) => {
  await enterBattle(page);

  const audit = await page.evaluate(() => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    const projectile = {
      id: 990001,
      owner: 'player',
      launched: true,
      sourceLane: 2,
      sourceCol: 2,
      lane: 2,
      y: 2,
      visualLane: 0,
      hitLane: 0,
      startCol: 2,
      x: 2,
      hitCol: 8,
      progress: 0,
      arcOffset: 0,
      trajectory: 'straight',
      sourceUid: null,
      sourceRes: null,
      color: '#fff',
      flightT: 0,
    };
    view.engine.projectiles.push(projectile);
    view.renderer.drawProjectiles(view.renderer.ctx, view.engine);
    const result = window.__verifyBattlefieldCoordinateAuthorityFinal?.();
    view.engine.projectiles = view.engine.projectiles.filter((item) => item !== projectile);
    return result;
  });

  expect(audit?.enabled).toBeTruthy();
  const projectile = audit.runtime.projectiles.find((item) => item.id === 990001);
  expect(projectile?.sourceLane).toBe(2);
  expect(projectile?.visualLane).toBe(2);
  expect(Math.abs(projectile.drawClientX - projectile.muzzleClientX)).toBeLessThan(2);
  expect(Math.abs(projectile.drawClientY - projectile.muzzleClientY)).toBeLessThan(2);
});

test('tomato bomb uses the selected target cell screen center', async ({ page }) => {
  await enterBattle(page);

  const audit = await page.evaluate(() => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    view.engine.pushSkillEffect('aoe_damage', { lane: 3.2, col: 7.4 }, 1, 500, 1.2, false);
    view.renderer.drawSkillFx(view.renderer.ctx, view.engine);
    return window.__verifyBattlefieldCoordinateAuthorityFinal?.();
  });

  expect(audit?.enabled).toBeTruthy();
  const rendered = audit.runtime.skills.filter((effect) => Number(effect.skillId) === 500).at(-1);
  expect(rendered).toMatchObject({ targetLane: 3, targetCol: 7 });
  expect(Math.abs(rendered.drawClientX - rendered.cellClientX)).toBeLessThan(2);
  expect(Math.abs(rendered.drawClientY - rendered.cellClientY)).toBeLessThan(2);
});

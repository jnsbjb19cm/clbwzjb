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

test('visible placement cells share the same screen centers as BattleConfig logical cells', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(() => {
    const audit = window.__verifyBattlefieldCoordinateAuthorityFinal?.();
    return [[0, 0], [2, 4], [4, 11]].map(([lane, col]) => {
      const sample = audit?.roundTrips?.find((item) => item.lane === lane && item.col === col);
      const cell = document.querySelector(`.place-grid-cell[data-lane="${lane}"][data-col="${col}"]`);
      const rect = cell?.getBoundingClientRect?.();
      return {
        lane,
        col,
        logicalClientX: sample?.clientX,
        logicalClientY: sample?.clientY,
        domClientX: rect ? rect.left + rect.width / 2 : null,
        domClientY: rect ? rect.top + rect.height / 2 : null,
      };
    });
  });

  for (const item of result) {
    expect(item.domClientX).not.toBeNull();
    expect(item.domClientY).not.toBeNull();
    expect(Math.abs(item.domClientX - item.logicalClientX)).toBeLessThan(2);
    expect(Math.abs(item.domClientY - item.logicalClientY)).toBeLessThan(2);
  }
});

test('battle row centers honor calibrated GRID_ORIGIN_Y instead of dividing the whole field into five rows', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(() => {
    const field = document.querySelector('.battlefield-wrap');
    const rect = field.getBoundingClientRect();
    const audit = window.__verifyBattlefieldCoordinateAuthorityFinal?.();
    const sample = audit?.roundTrips?.find((item) => item.lane === 0 && item.col === 0);
    // BattleConfig 的稳定校准值：FIELD_H=702, GRID_ORIGIN_Y=81,
    // CELL_H=(977-11*3)/12=78.666...，首路中心为 81 + CELL_H/2。
    const cellH = (977 - 11 * 3) / 12;
    const expectedY = rect.top + ((81 + cellH / 2) / 702) * rect.height;
    return { actualY: sample?.clientY, expectedY, fieldTop: rect.top, fieldHeight: rect.height };
  });
  expect(result.actualY).toBeTruthy();
  expect(Math.abs(result.actualY - result.expectedY)).toBeLessThan(2);
});

test('computeUnitLayout is pure field math and does not force DOM layout reads per unit per frame', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(() => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    const renderer = view.renderer;
    const engine = view.engine;
    const unit = engine.units[0] ?? {
      uid: 999001,
      name: 'probe',
      lane: 2,
      col: 4,
      team: 'player',
      alive: true,
      res: 1,
      viewType: 1,
      isFlying: () => false,
    };
    const original = Element.prototype.getBoundingClientRect;
    let reads = 0;
    Element.prototype.getBoundingClientRect = function countedLayoutRead(...args) {
      reads += 1;
      return original.apply(this, args);
    };
    try {
      for (let i = 0; i < 80; i += 1) renderer.computeUnitLayout(engine, unit);
    } finally {
      Element.prototype.getBoundingClientRect = original;
    }
    return { reads };
  });
  expect(result.reads).toBe(0);
});

test('drag ghost visible center follows the pointer under a transformed battle page', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(async () => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    const ghost = document.querySelector('#drag-ghost');
    const pageRoot = document.querySelector('.battle-page');
    pageRoot.style.transform = 'scale(0.91)';
    pageRoot.style.transformOrigin = '0 0';
    await new Promise((resolve) => requestAnimationFrame(resolve));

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
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const rect = ghost.getBoundingClientRect();
    return {
      clientX,
      clientY,
      centerX: rect.left + rect.width / 2,
      centerY: rect.top + rect.height / 2,
    };
  });
  expect(Math.abs(result.centerX - result.clientX)).toBeLessThan(2);
  expect(Math.abs(result.centerY - result.clientY)).toBeLessThan(2);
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

test('real summon effect center is the deployed unit foot on screen', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(async () => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    const card = view.db.getById(2);
    view.engine.trainingMode = true;
    view.engine.deck[0].card = card;
    view.engine.selectCard(0);
    await view.engine.deploy(2, 2, 0);
    view.renderer.drawDeployEffects(view.renderer.ctx, view.engine);
    const audit = window.__verifyBattlefieldCoordinateAuthorityFinal?.();
    return audit.runtime.deploy.at(-1);
  });
  expect(result).toBeTruthy();
  expect(Math.abs(result.effectClientX - result.unitClientX)).toBeLessThan(2);
  expect(Math.abs(result.effectClientY - result.unitFootClientY)).toBeLessThan(2);
});

test('real super wheat projectile starts at its visible muzzle and stays on its lane', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(async () => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    const card = view.db.getById(91);
    view.engine.trainingMode = true;
    view.engine.deck[0].card = card;
    view.engine.selectCard(0);
    await view.engine.deploy(2, 2, 0);
    const unit = view.engine.units.at(-1);
    const target = { uid: 991002, alive: true, team: 'enemy', lane: 2, col: 8 };
    view.engine.fireProjectile(unit, target, 14, {
      trajectory: 'straight',
      targetUid: target.uid,
      hitLane: 2,
      hitCol: 8,
      resolveCol: 8,
    });
    const projectile = view.engine.projectiles.at(-1);
    projectile.delay = 0;
    projectile.launched = true;
    projectile.progress = 0;
    projectile.x = projectile.startCol;
    projectile.y = projectile.lane;
    view.renderer.drawProjectiles(view.renderer.ctx, view.engine);
    const audit = window.__verifyBattlefieldCoordinateAuthorityFinal?.();
    return audit.runtime.projectiles.find((item) => item.id === projectile.id);
  });
  expect(result?.sourceRes).toBe(91);
  expect(Math.abs(result.drawClientX - result.muzzleClientX)).toBeLessThan(2);
  expect(Math.abs(result.drawClientY - result.muzzleClientY)).toBeLessThan(2);
  expect(result.sourceLane).toBe(result.visualLane);
});

test('tomato bomb and selected target cell share the same screen anchor', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(() => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    view.engine.pushSkillEffect('aoe_damage', { lane: 3, col: 7 }, 1, 500, 1.2, false);
    view.renderer.drawSkillFx(view.renderer.ctx, view.engine);
    const audit = window.__verifyBattlefieldCoordinateAuthorityFinal?.();
    return audit.runtime.skills.filter((item) => item.skillId === 500).at(-1);
  });
  expect(result?.skillId).toBe(500);
  expect(Math.abs(result.drawClientX - result.cellClientX)).toBeLessThan(2);
  expect(Math.abs(result.drawClientY - result.cellClientY)).toBeLessThan(2);
});

test('ice columns stay on all four viewport edges under a transformed battle page', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(async () => {
    const pageRoot = document.querySelector('.battle-page');
    pageRoot.style.transform = 'scale(0.91)';
    pageRoot.style.transformOrigin = '0 0';
    await new Promise((resolve) => requestAnimationFrame(resolve));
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

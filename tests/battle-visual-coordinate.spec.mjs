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

test('visible placement cells are the cached coordinate source of truth', async ({ page }) => {
  await enterBattle(page);

  // 用真实选卡流程把放置网格显示出来。隐藏 overlay 的子格 getBoundingClientRect() 为 0，
  // 不能拿它和缓存坐标比较；实际游戏里坐标交互发生在网格可见状态。
  const availableCard = page.locator('#hand [data-hand-idx]:not(.unavailable)').first();
  await expect(availableCard).toBeVisible();
  await availableCard.click();
  const visibleOverlay = page.locator('#place-grid-overlay');
  await expect(visibleOverlay).toBeVisible();

  const result = await page.evaluate(() => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    const audit = window.__verifyBattlefieldCoordinateAuthorityFinal?.();
    const map = window.__verifyBattlefieldVisibleGridMapFinal?.();
    const overlay = view?.viewRoot?.querySelector?.('#place-grid-overlay')
      ?? document.querySelector('.battlefield-wrap #place-grid-overlay')
      ?? document.querySelector('#place-grid-overlay');
    const samples = [[0, 0], [2, 4], [4, 11]].map(([lane, col]) => {
      const sample = audit?.roundTrips?.find((item) => item.lane === lane && item.col === col);
      const cell = overlay?.querySelector?.(`.place-grid-cell[data-lane="${lane}"][data-col="${col}"]`);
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
    return { map, samples };
  });

  expect(result.map?.enabled).toBeTruthy();
  expect(result.map?.renderHotPathDomReads).toBe(0);
  expect(result.map?.source).toContain('visible-place-grid');
  for (const item of result.samples) {
    expect(item.domClientX).not.toBeNull();
    expect(item.domClientY).not.toBeNull();
    expect(Math.abs(item.domClientX - item.logicalClientX)).toBeLessThan(2);
    expect(Math.abs(item.domClientY - item.logicalClientY)).toBeLessThan(2);
  }
});

test('computeUnitLayout uses cached grid math and performs no DOM layout reads in the frame path', async ({ page }) => {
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

test('deploy pulse is short, neutral and stays under the deployed unit', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(async () => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    const card = view.db.getById(2);
    view.engine.trainingMode = true;
    view.engine.deck[0].card = card;
    view.engine.selectCard(0);
    await view.engine.deploy(2, 2, 0);
    const unit = view.engine.units.at(-1);
    const layout = view.renderer.computeUnitLayout(view.engine, unit);
    const cellW = view.renderer.battleGridCellWidth();
    const cellH = view.renderer.battleGridCellHeight();
    const ctx = view.renderer.ctx;
    const ellipses = [];
    const originalEllipse = ctx.ellipse;
    ctx.ellipse = function captureDeployEllipse(x, y, rx, ry, rotation, start, end, ccw) {
      ellipses.push({ x, y, rx, ry, strokeStyle: String(this.strokeStyle), alpha: this.globalAlpha });
      return originalEllipse.call(this, x, y, rx, ry, rotation, start, end, ccw);
    };
    try {
      view.renderer.drawDeployEffects(ctx, view.engine);
    } finally {
      ctx.ellipse = originalEllipse;
    }
    return {
      pulse: ellipses.at(-1) ?? null,
      unitX: layout?.cx ?? null,
      unitFootY: layout?.footY ?? null,
      cellW,
      cellH,
      effect: view.engine.deployEffects.at(-1) ?? null,
    };
  });

  expect(result.pulse).toBeTruthy();
  expect(result.effect?.maxLife).toBeLessThanOrEqual(0.28);
  expect(Math.abs(result.pulse.x - result.unitX)).toBeLessThan(2);
  expect(Math.abs(result.pulse.y - result.unitFootY)).toBeLessThanOrEqual(result.cellH * 0.22 + 1e-9);
  expect(result.pulse.rx).toBeLessThan(result.cellW * 0.34);
  expect(result.pulse.ry).toBeLessThan(result.cellH * 0.13);
  expect(result.pulse.strokeStyle.toLowerCase()).toBe('#dff8ff');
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
    const audit = window.__verifyBattlefieldRuntimeStability20260810?.();
    return audit.projectiles.find((item) => item.id === projectile.id);
  });
  expect(result?.sourceRes).toBe(91);
  expect(result?.progress).toBe(0);
  expect(Math.abs(result.drawX - result.muzzleX)).toBeLessThan(0.01);
  expect(Math.abs(result.drawY - result.muzzleY)).toBeLessThan(0.01);
});

test('tomato bomb uses its intentional visual anchor relative to the selected visible cell', async ({ page }) => {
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

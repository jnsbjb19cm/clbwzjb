import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

test('half-window to fullscreen keeps both sides and battlefield inside viewport', async ({ page }) => {
  await page.setViewportSize({ width: 860, height: 620 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  await page.evaluate(() => {
    const root = document.querySelector('#pvp-wilderness-fixture');
    root?.classList.add('lobby-stage');
    root?.style.setProperty('transform', 'scale(.52)');
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForTimeout(80);

  await page.setViewportSize({ width: 1600, height: 900 });
  await page.evaluate(() => {
    window.dispatchEvent(new Event('resize'));
    document.dispatchEvent(new Event('fullscreenchange'));
  });
  await page.waitForTimeout(180);

  const result = await page.evaluate(() => {
    const stage = document.querySelector('#pvp-wilderness-fixture');
    const field = document.querySelector('.pvp-wilderness-battle .battlefield-wrap');
    const left = document.querySelector('.pvp-wilderness-battle .pvp-authority-column.left');
    const right = document.querySelector('.pvp-wilderness-battle .pvp-authority-column.right');
    const rect = (node) => {
      const r = node?.getBoundingClientRect?.();
      return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null;
    };
    return {
      stageTransform: stage ? getComputedStyle(stage).transform : null,
      field: rect(field),
      left: rect(left),
      right: rect(right),
      viewport: { width: innerWidth, height: innerHeight },
    };
  });

  expect(result.stageTransform).toBe('none');
  expect(result.field.width).toBeGreaterThan(1000);
  expect(result.field.left).toBeGreaterThanOrEqual(0);
  expect(result.field.right).toBeLessThanOrEqual(result.viewport.width + 1);
  expect(result.left.width).toBeGreaterThan(50);
  expect(result.right.width).toBeGreaterThan(50);
  expect(result.left.right).toBeGreaterThan(0);
  expect(result.right.left).toBeLessThan(result.viewport.width);
});

test('authority projectiles interpolate without ever rendering backward on a stale snapshot', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const result = await page.evaluate(async () => {
    const socket = window.__pvpFixtureSocket;
    const view = window.__pvpFixtureBattle;
    const makeProjectile = (x) => ({
      id: 771,
      owner: 'player',
      lane: 2,
      startCol: 1,
      x,
      y: 2,
      hitLane: 2,
      hitCol: 8,
      resolveCol: 8,
      damage: 10,
      trajectory: 'straight',
      sourceUid: 100,
      sourceRes: 7,
      attackerCol: 1,
      attackerLane: 2,
      launched: true,
      progress: x / 8,
      flightT: x / 5,
    });

    const first = socket.getSnapshot();
    first.projectiles = [makeProjectile(2)];
    socket.emitFixture('pvp:authority:snapshot', first);
    await new Promise((resolve) => setTimeout(resolve, 45));
    const afterFirst = view.engine.projectiles[0]?.x;

    const second = socket.getSnapshot();
    second.projectiles = [makeProjectile(4)];
    socket.emitFixture('pvp:authority:snapshot', second);
    const immediate = view.engine.projectiles[0]?.x;
    await new Promise((resolve) => setTimeout(resolve, 35));
    const between = view.engine.projectiles[0]?.x;
    const beforeStaleAudit = window.__verifyBattlefieldRuntimeStability20260810?.()
      ?.projectiles?.find((item) => item.id === 771)?.stableX ?? null;

    const stale = socket.getSnapshot();
    stale.projectiles = [makeProjectile(3)];
    socket.emitFixture('pvp:authority:snapshot', stale);
    await new Promise((resolve) => setTimeout(resolve, 45));
    const stability = window.__verifyBattlefieldRuntimeStability20260810?.();
    const projectileAudit = stability?.projectiles?.find((item) => item.id === 771) ?? null;
    const verify = window.__verifyPvpAuthoritySyncFinal?.();
    const lifetime = window.__verifyPvpAuthorityVisualLifetimeFinal?.();
    return {
      afterFirst,
      immediate,
      between,
      beforeStaleAudit,
      afterStaleVisualX: projectileAudit?.stableX ?? null,
      rawAfterStaleX: projectileAudit?.rawX ?? null,
      stability,
      verify,
      lifetime,
    };
  });

  expect(result.afterFirst).toBeGreaterThanOrEqual(1.9);
  expect(result.immediate).toBeLessThan(4);
  expect(result.between).toBeGreaterThan(result.immediate);
  expect(result.between).toBeLessThanOrEqual(8);
  expect(result.stability?.projectileMonotonicVisualX).toBeTruthy();
  expect(result.lifetime?.projectileVisualDirectionMonotonic).toBeTruthy();
  expect(result.beforeStaleAudit).not.toBeNull();
  expect(result.afterStaleVisualX).not.toBeNull();
  expect(result.afterStaleVisualX).toBeGreaterThanOrEqual(result.beforeStaleAudit - 0.001);
  expect(result.verify.projectileExtrapolateSec).toBeCloseTo(0.12, 2);
  expect(result.verify.preservesVisualQueues).toBeTruthy();
  expect(result.verify.uiSyncInterval).toBeGreaterThanOrEqual(0.09);
});

test('authority mode ages deploy, impact and skill visuals without running local battle simulation', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const before = await page.evaluate(() => {
    const view = window.__pvpFixtureBattle;
    const engine = view.engine;
    engine.deployEffects = [{ lane: 2, col: 2, life: 0.12, maxLife: 0.12, quality: 1 }];
    engine.impactFx = [{ lane: 2, col: 4, life: 0.12, t: 0, res: null }];
    engine.skillFx = [{
      kind: 'aoe_damage',
      lane: 2,
      col: 5,
      targetLane: 2,
      targetCol: 5,
      radius: 1,
      skillId: 500,
      t: 0,
      duration: 0.12,
      loop: false,
      fullScreen: false,
    }];
    engine.skillEffects = engine.skillFx;
    return {
      deploy: engine.deployEffects.length,
      impact: engine.impactFx.length,
      skill: engine.skillFx.length,
      pvp: engine.pvp,
    };
  });
  expect(before.pvp).toBeTruthy();
  expect(before.deploy).toBe(1);
  expect(before.impact).toBe(1);
  expect(before.skill).toBe(1);

  await page.waitForTimeout(420);

  const after = await page.evaluate(() => {
    const view = window.__pvpFixtureBattle;
    return {
      deploy: view.engine.deployEffects.length,
      impact: view.engine.impactFx.length,
      skill: view.engine.skillFx.length,
      verify: window.__verifyPvpAuthorityVisualLifetimeFinal?.(),
    };
  });
  expect(after.verify?.enabled).toBeTruthy();
  expect(after.verify?.agesVisualQueuesWithoutEngineTick).toBeTruthy();
  expect(after.deploy).toBe(0);
  expect(after.impact).toBe(0);
  expect(after.skill).toBe(0);
});

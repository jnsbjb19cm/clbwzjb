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

test('authority projectile final draw never moves backward after projectile and source corrections', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const result = await page.evaluate(async () => {
    const socket = window.__pvpFixtureSocket;
    const view = window.__pvpFixtureBattle;
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    await socket.emitAck('pvp:authority:deploy', { cardId: 1, lane: 2, col: 1 });
    await sleep(70);
    const deployed = socket.getSnapshot();
    const sourceData = [...(deployed.units ?? [])].reverse().find((unit) => !unit.neutral && Number(unit.cardId) === 1);
    const sourceUid = Number(sourceData?.uid);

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
      sourceUid,
      sourceRes: 1,
      attackerCol: 1,
      attackerLane: 2,
      launched: true,
      progress: Math.max(0, Math.min(1, (x - 1) / 7)),
      flightT: Math.max(0, (x - 1) / 6),
    });

    const sourceAt = (snapshot, col) => {
      const unit = (snapshot.units ?? []).find((item) => Number(item.uid) === sourceUid);
      if (unit) {
        unit.col = col;
        unit.lane = 2;
        unit.state = 'attacking';
        unit.animState = 'attacking';
        unit.attackToken = 1;
        unit.animUntil = Number(snapshot.t || 0) + 2;
      }
      return snapshot;
    };

    const first = sourceAt(socket.getSnapshot(), 1);
    first.projectiles = [makeProjectile(2)];
    socket.emitFixture('pvp:authority:snapshot', first);
    await sleep(55);

    const second = sourceAt(socket.getSnapshot(), 1);
    second.projectiles = [makeProjectile(4)];
    socket.emitFixture('pvp:authority:snapshot', second);
    await sleep(55);
    const before = window.__verifyProjectileLaunchOwnershipFinal?.();
    const beforeAudit = before?.projectiles?.find((item) => item.id === 771) ?? null;

    // 同时制造两种旧实现会“回弹”的输入：
    // 1) 新 seq 快照把 projectile raw x 从 4 拉回 3；
    // 2) 发射者被服务器大幅纠正到发射点后方。
    // 最终屏幕 drawX 仍必须单调向前。
    const correction = sourceAt(socket.getSnapshot(), -2);
    correction.projectiles = [makeProjectile(3)];
    socket.emitFixture('pvp:authority:snapshot', correction);
    await sleep(70);

    const motion = window.__verifyProjectileLaunchOwnershipFinal?.();
    const afterAudit = motion?.projectiles?.find((item) => item.id === 771) ?? null;
    const verify = window.__verifyPvpAuthoritySyncFinal?.();
    const lifetime = window.__verifyPvpAuthorityVisualLifetimeFinal?.();
    return {
      sourceUid,
      beforeAudit,
      afterAudit,
      motion,
      verify,
      lifetime,
      rawEngineX: view.engine.projectiles[0]?.x ?? null,
    };
  });

  expect(Number.isFinite(result.sourceUid)).toBeTruthy();
  expect(result.motion?.enabled).toBeTruthy();
  expect(result.motion?.straightLaunchPathLocked).toBeTruthy();
  expect(result.motion?.normalTargetRetargetDisabled).toBeTruthy();
  expect(result.motion?.liveAttackerPositionIgnoredAfterLaunch).toBeTruthy();
  expect(result.motion?.finalDrawXDirectionMonotonic).toBeTruthy();
  expect(result.beforeAudit?.drawX).not.toBeNull();
  expect(result.afterAudit?.drawX).not.toBeNull();
  expect(result.afterAudit.drawX).toBeGreaterThanOrEqual(result.beforeAudit.drawX - 0.001);
  expect(result.afterAudit.endCol).toBe(8);
  expect(result.afterAudit.liveSourcePositionIgnored).toBeTruthy();
  expect(result.lifetime?.projectileVisualDirectionMonotonic).toBeTruthy();
  expect(result.verify.projectileExtrapolateSec).toBeCloseTo(0.12, 2);
  expect(result.verify.preservesVisualQueues).toBeTruthy();
  expect(result.verify.uiSyncInterval).toBeGreaterThanOrEqual(0.09);
});

test('mushroom and every animation state use full source frames instead of character-bound clipping', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const result = await page.evaluate(async () => {
    const socket = window.__pvpFixtureSocket;
    await socket.emitAck('pvp:authority:deploy', { cardId: 58, lane: 4, col: 11 });
    await new Promise((resolve) => setTimeout(resolve, 80));

    const snapshot = socket.getSnapshot();
    const mushroom = [...(snapshot.units ?? [])].reverse().find(
      (unit) => !unit.neutral && Number(unit.cardId) === 58,
    );
    if (mushroom) {
      mushroom.state = 'attacking';
      mushroom.animState = 'attacking';
      mushroom.attackToken = 1;
      mushroom.animUntil = Number(snapshot.t || 0) + 2;
    }
    socket.emitFixture('pvp:authority:snapshot', snapshot);
    await new Promise((resolve) => setTimeout(resolve, 120));
    return window.__verifyUnitAnimationViewportFinal?.() ?? null;
  });

  expect(result?.enabled).toBeTruthy();
  expect(result?.fullSourceFrameForAllStates).toBeTruthy();
  expect(result?.supportsIdleOverflow).toBeTruthy();
  expect(result?.supportsMovingOverflow).toBeTruthy();
  expect(result?.supportsDeathOverflow).toBeTruthy();
  expect(result?.lastAttack?.usesFullSourceFrame).toBeTruthy();
  expect(result?.lastAttack?.sourceW).toBe(result?.lastAttack?.frameW);
  expect(result?.lastAttack?.sourceH).toBe(result?.lastAttack?.frameH);
  expect(result?.lastAttack?.clampsToLogicalGrid).toBeFalsy();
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
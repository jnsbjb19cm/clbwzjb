import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

test('server projectile-spawn event becomes visible before the next 20Hz snapshot', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const result = await page.evaluate(async () => {
    const view = window.__pvpFixtureBattle;
    const socket = window.__pvpFixtureSocket;
    if (!view || !socket?.emitFixture) throw new Error('PVP authority fixture unavailable');

    const id = 2026081902;
    const projectile = {
      id,
      owner: 'player',
      lane: 2,
      startCol: 2,
      hitLane: 2,
      hitCol: 8,
      resolveCol: 8,
      attackerCol: 2,
      attackerLane: 2,
      x: 2,
      y: 2,
      damage: 10,
      trajectory: 'straight',
      color: '#fff',
      targetUid: null,
      targetBase: 'enemy',
      sourceUid: 990002,
      sourceRes: 1,
      icon: null,
      attackPattern: null,
      visualOnly: false,
      pierce: false,
      progress: 0,
      flightT: 0,
      arcOffset: 0,
      launched: true,
      done: false,
    };

    // 不发送新的 authority snapshot，只发服务器在模拟 tick 内产生的 projectile-spawn 事件。
    // 如果客户端仍必须等待下一份20Hz snapshot，这里就不会出现子弹。
    socket.emitFixture('pvp:authority:projectile-spawn', {
      t: Number(view.engine?.time) || 0,
      serverNow: Date.now(),
      projectile,
    });

    await new Promise((resolve) => requestAnimationFrame(resolve));
    const first = view.engine.projectiles.find((entry) => Number(entry.id) === id);
    const x0 = first?.x ?? null;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const current = view.engine.projectiles.find((entry) => Number(entry.id) === id);

    return {
      existsBeforeNextSnapshot: Boolean(current),
      x0,
      x1: current?.x ?? null,
      latestSnapshotContainsProjectile: Boolean(
        view.__pvpLatestSnapshot?.projectiles?.some((entry) => Number(entry.id) === id),
      ),
    };
  });

  expect(result.latestSnapshotContainsProjectile).toBeFalsy();
  expect(result.existsBeforeNextSnapshot).toBeTruthy();
  expect(result.x0).not.toBeNull();
  expect(result.x1).toBeGreaterThan(result.x0 + 0.01);
});

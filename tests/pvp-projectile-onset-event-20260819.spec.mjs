import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

function projectilePayload(id, x = 2) {
  return {
    id,
    owner: 'player',
    lane: 2,
    startCol: 2,
    hitLane: 2,
    hitCol: 8,
    resolveCol: 8,
    attackerCol: 2,
    attackerLane: 2,
    x,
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
    progress: Math.max(0, Math.min(1, (x - 2) / 6)),
    flightT: Math.max(0, (x - 2) / 6),
    arcOffset: 0,
    launched: true,
    done: false,
  };
}

test('server projectile-spawn event becomes visible before the next 20Hz snapshot', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const result = await page.evaluate(async (projectile) => {
    const view = window.__pvpFixtureBattle;
    const socket = window.__pvpFixtureSocket;
    if (!view || !socket?.emitFixture) throw new Error('PVP authority fixture unavailable');

    // 不发送新的 authority snapshot，只发服务器在模拟 tick 内产生的 projectile-spawn 事件。
    // 如果客户端仍必须等待下一份20Hz snapshot，这里就不会出现子弹。
    socket.emitFixture('pvp:authority:projectile-spawn', {
      t: Number(view.engine?.time) || 0,
      serverNow: Date.now(),
      projectile,
    });

    await new Promise((resolve) => requestAnimationFrame(resolve));
    const first = view.engine.projectiles.find((entry) => Number(entry.id) === Number(projectile.id));
    const x0 = first?.x ?? null;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const current = view.engine.projectiles.find((entry) => Number(entry.id) === Number(projectile.id));

    return {
      existsBeforeNextSnapshot: Boolean(current),
      x0,
      x1: current?.x ?? null,
      latestSnapshotContainsProjectile: Boolean(
        view.__pvpLatestSnapshot?.projectiles?.some((entry) => Number(entry.id) === Number(projectile.id)),
      ),
    };
  }, projectilePayload(2026081902));

  expect(result.latestSnapshotContainsProjectile).toBeFalsy();
  expect(result.existsBeforeNextSnapshot).toBeTruthy();
  expect(result.x0).not.toBeNull();
  expect(result.x1).toBeGreaterThan(result.x0 + 0.01);
});

test('a lagging first snapshot cannot pull an immediate-spawn projectile backward on the next rendered frame', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const result = await page.evaluate(async ({ spawnProjectile, correctionProjectile }) => {
    const view = window.__pvpFixtureBattle;
    const socket = window.__pvpFixtureSocket;
    if (!view || !socket?.emitFixture) throw new Error('PVP authority fixture unavailable');
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const id = Number(spawnProjectile.id);

    socket.emitFixture('pvp:authority:projectile-spawn', {
      t: Number(view.engine?.time) || 0,
      serverNow: Date.now(),
      projectile: spawnProjectile,
    });

    // 先让即时首发视觉真实向前飞几帧，模拟玩家已经看见子弹离开枪口。
    for (let index = 0; index < 4; index += 1) await nextFrame();
    const before = view.engine.projectiles.find((entry) => Number(entry.id) === id);
    const beforeX = before?.x ?? null;
    const beforeAudit = window.__verifyProjectileLaunchOwnershipFinal?.()
      ?.projectiles?.find((entry) => Number(entry.id) === id);

    // 第一份20Hz全量快照可能比客户端短预测落后。它只能校正未来轨迹，不能把已经画出去的子弹拉回去。
    const correction = socket.getSnapshot();
    correction.projectiles = [correctionProjectile];
    socket.emitFixture('pvp:authority:snapshot', correction);
    await nextFrame();

    const after = view.engine.projectiles.find((entry) => Number(entry.id) === id);
    const afterX = after?.x ?? null;
    const afterAudit = window.__verifyProjectileLaunchOwnershipFinal?.()
      ?.projectiles?.find((entry) => Number(entry.id) === id);

    return {
      beforeX,
      afterX,
      beforeDrawX: beforeAudit?.drawX ?? null,
      afterDrawX: afterAudit?.drawX ?? null,
      authorityTargetX: after?.__authorityTargetX ?? null,
      authorityVx: after?.__authorityVx ?? null,
    };
  }, {
    spawnProjectile: projectilePayload(2026081903, 2),
    correctionProjectile: projectilePayload(2026081903, 2.04),
  });

  expect(result.beforeX).not.toBeNull();
  expect(result.afterX).not.toBeNull();
  // 这是用户看到“子弹回弹”的核心状态：跨帧可见 X 不能在权威校正后倒退。
  expect(result.afterX).toBeGreaterThanOrEqual(result.beforeX - 0.001);
  if (result.beforeDrawX != null && result.afterDrawX != null) {
    expect(result.afterDrawX).toBeGreaterThanOrEqual(result.beforeDrawX - 0.001);
  }
});

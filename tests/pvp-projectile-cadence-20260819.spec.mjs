import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

test('a newly seen authority projectile keeps moving between sparse 20Hz snapshots and never resurrects from a stale snapshot', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const result = await page.evaluate(async () => {
    const view = window.__pvpFixtureBattle;
    const socket = window.__pvpFixtureSocket;
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    const makeProjectile = (x) => ({
      id: 20260819,
      owner: 'player',
      lane: 2,
      startCol: 1,
      x,
      y: 2,
      hitLane: 2,
      hitCol: 9,
      resolveCol: 9,
      damage: 10,
      trajectory: 'straight',
      sourceUid: null,
      sourceRes: 1,
      attackerCol: 1,
      attackerLane: 2,
      launched: true,
      progress: Math.max(0, Math.min(1, (x - 1) / 8)),
      flightT: Math.max(0, (x - 1) / 6),
    });

    // 只发送第一份 projectile 权威快照。真实网络下一份约 50ms 后才到；
    // 这段时间屏幕上的子弹必须逐帧继续向前，不能停在 snapshot x 上等下一包。
    const first = socket.getSnapshot();
    first.projectiles = [makeProjectile(2)];
    socket.emitFixture('pvp:authority:snapshot', first);
    await sleep(8);

    const sample = () => {
      const projectile = view.engine.projectiles.find((item) => Number(item.id) === 20260819);
      const audit = window.__verifyProjectileLaunchOwnershipFinal?.();
      const draw = audit?.projectiles?.find((item) => Number(item.id) === 20260819);
      return {
        x: projectile?.x ?? null,
        drawX: draw?.drawX ?? null,
      };
    };

    const frame0 = sample();
    await sleep(18);
    const frame1 = sample();
    await sleep(18);
    const frame2 = sample();

    // 第二份稀疏快照到达时也不能把已经画出去的子弹重启回旧位置。
    const second = socket.getSnapshot();
    second.projectiles = [makeProjectile(2.32)];
    socket.emitFixture('pvp:authority:snapshot', second);
    await sleep(18);
    const afterSecond = sample();

    // 权威命中后 projectile 从快照消失；之后再收到旧 seq 的第一份快照也不能复活。
    const hit = socket.getSnapshot();
    hit.projectiles = [];
    socket.emitFixture('pvp:authority:snapshot', hit);
    await sleep(18);
    const goneAfterHit = !view.engine.projectiles.some((item) => Number(item.id) === 20260819);

    socket.emitFixture('pvp:authority:snapshot', first);
    await sleep(18);
    const goneAfterStale = !view.engine.projectiles.some((item) => Number(item.id) === 20260819);

    return {
      frame0,
      frame1,
      frame2,
      afterSecond,
      goneAfterHit,
      goneAfterStale,
      verify: window.__verifyPvpAuthoritySyncFinal?.(),
    };
  });

  expect(result.verify?.enabled).toBeTruthy();
  expect(result.verify?.projectileExtrapolateSec).toBeGreaterThanOrEqual(0.1);
  expect(result.frame0.x).not.toBeNull();
  expect(result.frame1.x).toBeGreaterThan(result.frame0.x + 0.01);
  expect(result.frame2.x).toBeGreaterThan(result.frame1.x + 0.01);
  expect(result.frame1.drawX).toBeGreaterThanOrEqual(result.frame0.drawX - 0.001);
  expect(result.frame2.drawX).toBeGreaterThanOrEqual(result.frame1.drawX - 0.001);
  expect(result.afterSecond.drawX).toBeGreaterThanOrEqual(result.frame2.drawX - 0.001);
  expect(result.goneAfterHit).toBeTruthy();
  expect(result.goneAfterStale).toBeTruthy();
});

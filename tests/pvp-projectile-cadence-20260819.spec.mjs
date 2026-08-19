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
    // 测的是最终屏幕 projectile，而不是“某个 setTimeout 恰好有没有跨过 renderer RAF”。
    // 双 RAF 保证每次采样之间至少经过一个完整浏览器绘制机会，仍远短于下一份 50ms 权威快照。
    const nextRenderedFrame = () => new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });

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

    // 只发送第一份 projectile 权威快照。fixture 不会自行再发快照；
    // 这段时间屏幕上的子弹必须靠客户端纯视觉预测继续向前，不能停在 snapshot x。
    const first = socket.getSnapshot();
    first.projectiles = [makeProjectile(2)];
    socket.emitFixture('pvp:authority:snapshot', first);
    await nextRenderedFrame();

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
    await nextRenderedFrame();
    const frame1 = sample();
    await nextRenderedFrame();
    const frame2 = sample();

    // 第二份稀疏快照到达时也不能把已经画出去的子弹重启回旧位置。
    const second = socket.getSnapshot();
    second.projectiles = [makeProjectile(2.32)];
    socket.emitFixture('pvp:authority:snapshot', second);
    await nextRenderedFrame();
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
  expect(result.frame0.drawX).not.toBeNull();
  // 用户真正看到的是 renderer 的 drawX：在没有第二份 snapshot 的两个绘制周期里必须持续前进。
  expect(result.frame1.drawX).toBeGreaterThan(result.frame0.drawX + 0.001);
  expect(result.frame2.drawX).toBeGreaterThan(result.frame1.drawX + 0.001);
  expect(result.afterSecond.drawX).toBeGreaterThanOrEqual(result.frame2.drawX - 0.001);
  expect(result.goneAfterHit).toBeTruthy();
  expect(result.goneAfterStale).toBeTruthy();
});
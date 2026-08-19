import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

test('multiplayer attack animation joins the authoritative timeline instead of restarting after snapshot latency', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(160);

  const result = await page.evaluate(async () => {
    const socket = window.__pvpFixtureSocket;
    const battle = window.__pvpFixtureBattle;
    await socket.emitAck('pvp:authority:deploy', { cardId: 1, lane: 2, col: 2 });
    await new Promise((resolve) => setTimeout(resolve, 80));

    const snapshot = socket.getSnapshot();
    snapshot.t = 10;
    snapshot.serverNow = Date.now();
    const shooter = [...snapshot.units].reverse().find(
      (unit) => !unit.neutral && Number(unit.cardId) === 1 && unit.team === 'player',
    );
    if (!shooter) return { missing: true };

    shooter.state = 'attacking';
    shooter.animState = 'attacking';
    shooter.attackToken = 10800;
    shooter.animStartedAt = 9.6;
    shooter.animUntil = 10.8;
    socket.emitFixture('pvp:authority:snapshot', snapshot);
    await new Promise((resolve) => setTimeout(resolve, 70));

    const local = battle.engine.units.find((unit) => Number(unit.uid) === Number(shooter.uid));
    return {
      missing: false,
      authoritativeStart: shooter.animStartedAt,
      continuityStart: Number(local?.__pvpContinuityAttackStartedAt),
      attackUntil: Number(local?._attackAnimUntil),
      engineTime: Number(battle.engine.time),
    };
  });

  expect(result.missing).toBeFalsy();
  expect(result.continuityStart).toBeCloseTo(result.authoritativeStart, 1);
  expect(result.attackUntil).toBeGreaterThan(result.engineTime);
});

test('fly-shoe first-contact special is predicted immediately in multiplayer while server remains authoritative', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(160);

  const result = await page.evaluate(async () => {
    const socket = window.__pvpFixtureSocket;
    const battle = window.__pvpFixtureBattle;

    socket.emitFixture('pvp:deploy', { team: 'blue', cardId: 23, lane: 2, col: 4 });
    // red 输入列会镜像为 11-col；6.5 -> 4.5，与飞鞋怪相距 0.5 列，满足本地接触判定。
    socket.emitFixture('pvp:deploy', { team: 'red', cardId: 5, lane: 2, col: 6.5 });
    await new Promise((resolve) => setTimeout(resolve, 140));

    const shoe = [...battle.engine.units].reverse().find(
      (unit) => Number(unit.cardId) === 23 && unit.team === 'player',
    );
    const target = [...battle.engine.units].reverse().find(
      (unit) => Number(unit.cardId) === 5 && unit.team === 'enemy',
    );
    return {
      shoeState: shoe?._forcedAnimState ?? null,
      shoePredicted: Boolean(shoe?.__pvpPredictedFirstContact),
      targetStunnedUntil: Number(target?.stunnedUntil) || 0,
      engineTime: Number(battle.engine.time),
      predictionAudit: window.__verifyPvpClientPredictionFinal?.() ?? null,
    };
  });

  expect(result.shoePredicted).toBeTruthy();
  expect(result.shoeState).toBe('secondAttackStatus');
  expect(result.targetStunnedUntil).toBeGreaterThan(result.engineTime);
  expect(result.predictionAudit?.serverAuthoritative).toBeTruthy();
  expect(result.predictionAudit?.predictsVisualsOnly).toBeTruthy();
});

test('left and right battle columns cover the complete edge bands instead of narrow strips', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const result = await page.evaluate(() => {
    const read = (side) => {
      const node = document.querySelector(`.pvp-authority-column.${side}`);
      const rect = node?.getBoundingClientRect?.();
      const style = node ? getComputedStyle(node) : null;
      return rect ? {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
        backgroundSize: style?.backgroundSize ?? null,
        backgroundPosition: style?.backgroundPosition ?? null,
      } : null;
    };
    return {
      viewport: { width: innerWidth, height: innerHeight },
      left: read('left'),
      right: read('right'),
    };
  });

  const minEdgeBand = result.viewport.width * 0.145;
  expect(result.left.width).toBeGreaterThanOrEqual(minEdgeBand);
  expect(result.right.width).toBeGreaterThanOrEqual(minEdgeBand);
  expect(result.left.left).toBeCloseTo(0, 0);
  expect(result.right.right).toBeCloseTo(result.viewport.width, 0);
  expect(result.left.top).toBeCloseTo(0, 0);
  expect(result.left.bottom).toBeCloseTo(result.viewport.height, 0);
  expect(result.right.top).toBeCloseTo(0, 0);
  expect(result.right.bottom).toBeCloseTo(result.viewport.height, 0);
});

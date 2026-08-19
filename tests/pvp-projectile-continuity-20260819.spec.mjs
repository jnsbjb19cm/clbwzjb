import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

function projectileSnapshot({ seq, t, x }) {
  return {
    seq,
    t,
    status: 'playing',
    winner: null,
    heroHp: { blue: 3000, red: 3000 },
    heroMaxHp: { blue: 3000, red: 3000 },
    energy: { blue: 20, red: 20 },
    units: [],
    projectiles: [{
      id: 2026081901,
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
      sourceUid: 990001,
      sourceRes: 1,
      icon: null,
      attackPattern: null,
      visualOnly: false,
      pierce: false,
      progress: Math.max(0, Math.min(1, (x - 2) / 6)),
      flightT: Math.max(0, (x - 2) / 6),
      arcOffset: 0,
      launched: true,
    }],
  };
}

test('a new projectile keeps moving between sparse 20Hz authority snapshots', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const result = await page.evaluate(async (snapshot) => {
    const view = window.__pvpFixtureBattle;
    const socket = window.__pvpFixtureSocket;
    if (!view || !socket?.emitFixture) throw new Error('PVP authority fixture unavailable');

    socket.emitFixture('pvp:authority:snapshot', snapshot);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const projectile = view.engine.projectiles.find((entry) => Number(entry.id) === 2026081901);
    if (!projectile) throw new Error('authority projectile was not created');

    const samples = [projectile.x];
    for (let i = 0; i < 3; i += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      samples.push(projectile.x);
    }
    return {
      samples,
      authorityVx: projectile.__authorityVx,
      flightVx: projectile._flightVx,
      verify: window.__verifyPvpAuthoritySyncFinal?.(),
    };
  }, projectileSnapshot({ seq: 7001, t: 10, x: 2 }));

  expect(result.verify?.authoritative).toBeTruthy();
  expect(Math.abs(result.flightVx)).toBeGreaterThan(0.01);
  expect(Math.abs(result.authorityVx)).toBeGreaterThan(0.01);
  expect(result.samples.at(-1)).toBeGreaterThan(result.samples[0] + 0.05);
  for (let i = 1; i < result.samples.length; i += 1) {
    expect(result.samples[i]).toBeGreaterThanOrEqual(result.samples[i - 1] - 1e-6);
  }
});

test('a follow-up projectile snapshot corrects forward without restarting from an older position', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);

  const result = await page.evaluate(async ({ first, second }) => {
    const view = window.__pvpFixtureBattle;
    const socket = window.__pvpFixtureSocket;
    socket.emitFixture('pvp:authority:snapshot', first);
    await new Promise((resolve) => setTimeout(resolve, 45));
    const projectile = view.engine.projectiles.find((entry) => Number(entry.id) === 2026081901);
    const beforeCorrection = projectile?.x ?? NaN;

    socket.emitFixture('pvp:authority:snapshot', second);
    const immediatelyAfterSnapshot = projectile?.x ?? NaN;
    const samples = [immediatelyAfterSnapshot];
    for (let i = 0; i < 3; i += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      samples.push(projectile.x);
    }
    return { beforeCorrection, immediatelyAfterSnapshot, samples };
  }, {
    first: projectileSnapshot({ seq: 7101, t: 20, x: 2 }),
    second: projectileSnapshot({ seq: 7102, t: 20.05, x: 2.3 }),
  });

  expect(result.immediatelyAfterSnapshot).toBeGreaterThanOrEqual(result.beforeCorrection - 0.01);
  for (let i = 1; i < result.samples.length; i += 1) {
    expect(result.samples[i]).toBeGreaterThanOrEqual(result.samples[i - 1] - 1e-6);
  }
  expect(result.samples.at(-1)).toBeGreaterThan(result.immediatelyAfterSnapshot + 0.05);
});

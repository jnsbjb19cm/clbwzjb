import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

test('lifesteal and max-hp buff emit green healing feedback', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(160);

  const result = await page.evaluate(async () => {
    const view = window.__pvpFixtureBattle;
    const socket = window.__pvpFixtureSocket;
    socket.emitFixture('pvp:deploy', { team: 'blue', cardId: 97, lane: 2, col: 2 });
    socket.emitFixture('pvp:deploy', { team: 'red', cardId: 1, lane: 2, col: 2 });
    await new Promise((resolve) => setTimeout(resolve, 80));

    const engine = view.engine;
    const attacker = engine.units.find((unit) => unit.cardId === 97 && unit.team === 'player');
    const victim = engine.units.find((unit) => unit.cardId === 1 && unit.team === 'enemy');
    if (!attacker || !victim) throw new Error('fixture combat units missing');

    attacker.hp = Math.max(1, attacker.maxHp - 20);
    engine.floats = [];
    engine.cardFeedbackFx = [];
    engine.applyCardHit(attacker, victim, 10, { ranged: false });
    const lifestealFloat = engine.floats.find((entry) => entry.amount > 0);
    const lifestealFx = engine.cardFeedbackFx.find((entry) => entry.kind === 'heal');

    engine.floats = [];
    engine.cardFeedbackFx = [];
    engine.skills.applyEffect(505, {
      kind: 'buff_max_hp',
      amount: 10,
      duration: 15,
    }, null, {});
    const buffFloat = engine.floats.find((entry) => entry.amount > 0);
    const buffFx = engine.cardFeedbackFx.find((entry) => entry.kind === 'heal');

    return {
      verify: window.__verifyBattleHealingFeedbackFinal?.(),
      lifestealAmount: lifestealFloat?.amount ?? 0,
      lifestealFx: Boolean(lifestealFx),
      buffAmount: buffFloat?.amount ?? 0,
      buffFx: Boolean(buffFx),
    };
  });

  expect(result.verify?.enabled).toBeTruthy();
  expect(result.lifestealAmount).toBeGreaterThan(0);
  expect(result.lifestealFx).toBeTruthy();
  expect(result.buffAmount).toBeGreaterThan(0);
  expect(result.buffFx).toBeTruthy();
});

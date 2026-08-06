import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyBossCoopBattleFixture?.());
});

test('multiplayer BOSS challenge uses one authoritative shared boss and correct title', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const audit = await page.evaluate(() => window.__renderBossCoopBattleFixture?.());

  expect(audit?.bridge?.enabled).toBeTruthy();
  expect(audit?.bridge?.active).toBeTruthy();
  expect(audit?.bridge?.mode).toBe('boss');
  expect(audit?.bridge?.bossId).toBe('boss_dot');
  expect(audit?.bridge?.difficulty).toBe('简单');
  expect(audit?.bridge?.authority).toBeTruthy();
  expect(audit?.authorityActive).toBeTruthy();
  expect(audit?.mode).toBe('boss');
  expect(audit?.boss?.name).toBe('痴情的多特');
  expect(audit?.boss?.difficulty).toBe('简单');
  expect(audit?.boss?.hp).toBe(5000);
  expect(audit?.bossUnits).toBe(1);
  expect(audit?.players).toBe(2);
  expect(audit?.wave).toBe(0);
  expect(audit?.title).toContain('痴情的多特：简单');

  await expect(page.locator('.coop-boss-battle')).toBeVisible();
  await expect(page.locator('.coop-boss-battle .immersive-stage')).toContainText('痴情的多特：简单');
  await expect(page.locator('.coop-boss-battle .pvp-column-player')).toHaveCount(2);
  await expect(page.locator('.coop-boss-battle [data-pvp-authority-column]')).toHaveCount(2);

  const sharedBossUpdate = await page.evaluate(async () => {
    const battle = window.__bossCoopFixtureBattle;
    const socket = window.__bossCoopFixtureSocket;
    const snapshot = socket.getSnapshot();
    snapshot.seq = 99001;
    snapshot.t += 0.05;
    snapshot.boss.hp = 4900;
    snapshot.heroHp.red = 4900;
    snapshot.units = snapshot.units.map((unit) => (
      unit.boss || Number(unit.uid) === 700001
        ? { ...unit, hp: 4900 }
        : unit
    ));
    socket.emitFixture('pvp:authority:snapshot', snapshot);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const boss = battle.engine.units.find((unit) => Number(unit.uid) === 700001);
    const floats = (battle.engine.__pvpAuthorityFloats ?? []).map((item) => item.amount);
    return {
      bossHp: boss?.hp ?? null,
      enemyHudHp: battle.engine.enemyHeroHp,
      floats,
      hasDamageFloat: floats.some((value) => value === -100),
      localBattleTick: battle.engine.battleTick,
    };
  });
  expect(sharedBossUpdate.bossHp).toBe(4900);
  expect(sharedBossUpdate.enemyHudHp).toBe(4900);
  expect(sharedBossUpdate.hasDamageFloat).toBeTruthy();

  const beforeTick = sharedBossUpdate.localBattleTick;
  await page.waitForTimeout(350);
  const afterTick = await page.evaluate(() => window.__bossCoopFixtureBattle?.engine?.battleTick ?? null);
  expect(afterTick).toBe(beforeTick);

  await page.screenshot({
    path: 'test-results/boss-coop-authority.png',
    fullPage: true,
  });
});

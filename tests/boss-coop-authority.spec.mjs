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
  expect(audit?.boss?.cardId).toBe(75);
  expect(audit?.boss?.lane).toBe(3);
  expect(audit?.boss?.col).toBe(11);
  expect(audit?.boss?.commanderOnly).toBeTruthy();
  expect(audit?.boss?.displayScale).toBeGreaterThanOrEqual(2);
  expect(audit?.bossUnits).toBe(1);
  expect(audit?.players).toBe(2);
  expect(audit?.wave).toBe(0);
  expect(audit?.title).toContain('痴情的多特：简单');
  expect(audit?.bridge?.unitCardId).toBe(75);
  expect(audit?.bridge?.unitLane).toBe(3);
  expect(audit?.bridge?.unitCol).toBe(11);
  expect(audit?.bridge?.unitMovable).toBeFalsy();
  expect(audit?.bridge?.unitDisplayScale).toBeGreaterThanOrEqual(2);

  await expect(page.locator('.coop-boss-battle')).toBeVisible();
  await expect(page.locator('.coop-boss-battle .immersive-stage')).toContainText('痴情的多特：简单');
  await expect(page.locator('.coop-boss-battle .pvp-column-player')).toHaveCount(2);
  await expect(page.locator('.coop-boss-battle [data-pvp-authority-column]')).toHaveCount(2);

  const sharedBossUpdate = await page.evaluate(async () => {
    const battle = window.__bossCoopFixtureBattle;
    const socket = window.__bossCoopFixtureSocket;
    const snapshot = socket.getSnapshot();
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
      bossCardId: Number(boss?.cardId),
      bossLane: Number(boss?.lane),
      bossCol: Number(boss?.col),
      bossScale: Number(boss?.__bossDisplayScale),
    };
  });
  expect(sharedBossUpdate.bossHp).toBe(4900);
  expect(sharedBossUpdate.enemyHudHp).toBe(4900);
  expect(sharedBossUpdate.hasDamageFloat).toBeTruthy();
  expect(sharedBossUpdate.bossCardId).toBe(75);
  expect(sharedBossUpdate.bossLane).toBe(3);
  expect(sharedBossUpdate.bossCol).toBe(11);
  expect(sharedBossUpdate.bossScale).toBeGreaterThanOrEqual(2);

  const presentation = await page.evaluate(async () => {
    const socket = window.__bossCoopFixtureSocket;
    const battle = window.__bossCoopFixtureBattle;
    await socket.emitAck('pvp:authority:cast-skill', { skillId: 503 });
    await new Promise((resolve) => setTimeout(resolve, 80));
    const playerBubble = [...document.querySelectorAll('.battle-skill-speech-bubble')]
      .find((node) => node.dataset.skillCaster === 'left');

    socket.emitBossSkill(539);
    await new Promise((resolve) => setTimeout(resolve, 80));
    const bossBubble = [...document.querySelectorAll('.battle-skill-speech-bubble')]
      .find((node) => node.dataset.skillCaster === 'boss');

    socket.spawnMinion(5, 0, 10);
    await new Promise((resolve) => setTimeout(resolve, 80));
    const minion = battle.engine.units.find((unit) => Number(unit.cardId) === 5 && unit.team === 'enemy');
    return {
      playerText: playerBubble?.textContent ?? '',
      playerCaster: playerBubble?.dataset.skillCaster ?? null,
      bossText: bossBubble?.textContent ?? '',
      bossCaster: bossBubble?.dataset.skillCaster ?? null,
      minionPresent: Boolean(minion),
      audit: window.__verifyBattlePresentationCompletion20260811?.(),
    };
  });
  expect(presentation.playerText.length).toBeGreaterThan(0);
  expect(presentation.playerCaster).toBe('left');
  expect(presentation.bossText.length).toBeGreaterThan(0);
  expect(presentation.bossCaster).toBe('boss');
  expect(presentation.minionPresent).toBeTruthy();
  expect(presentation.audit?.skillSpeechBubbles).toBeTruthy();
  expect(presentation.audit?.bossSkillAnchorAtBoss).toBeTruthy();
  expect(presentation.audit?.bossScale?.length).toBeGreaterThan(0);

  const beforeTick = sharedBossUpdate.localBattleTick;
  await page.waitForTimeout(350);
  const afterTick = await page.evaluate(() => window.__bossCoopFixtureBattle?.engine?.battleTick ?? null);
  expect(afterTick).toBe(beforeTick);

  await page.screenshot({
    path: 'test-results/boss-coop-authority.png',
    fullPage: true,
  });
});

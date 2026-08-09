import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

test('PVP snapshots do not rebuild hand cooldown DOM or make the cooldown mask flash', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());

  const result = await page.evaluate(async () => {
    const battle = window.__pvpFixtureBattle;
    const socket = window.__pvpFixtureSocket;
    const root = battle?.viewRoot;
    if (!battle || !socket || !root) return { ok: false };

    battle.engine.cooldowns[0] = 2.4;
    battle.__stableHandRenderKey = null;
    battle.lastHandKey = '';
    battle.renderHand(root);
    battle.syncCooldownOverlay(root);

    const beforeButton = root.querySelector('#hand [data-hand-idx="0"]');
    const beforeMask = beforeButton?.querySelector('.slot-cd-mask');
    for (let index = 0; index < 12; index += 1) {
      socket.emitFixture('pvp:authority:snapshot', socket.getSnapshot());
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    battle.syncCooldownOverlay(root);

    const afterButton = root.querySelector('#hand [data-hand-idx="0"]');
    const afterMask = afterButton?.querySelector('.slot-cd-mask');
    return {
      ok: true,
      maskExists: Boolean(beforeMask && afterMask),
      sameButton: beforeButton === afterButton,
      sameMask: beforeMask === afterMask,
      cooling: afterButton?.classList.contains('state-cooling') ?? false,
      snapshotGuard: window.__verifyBattleHandAvailabilityFinal?.().snapshotDomGuard ?? false,
    };
  });

  expect(result.ok).toBeTruthy();
  expect(result.maskExists).toBeTruthy();
  expect(result.sameButton).toBeTruthy();
  expect(result.sameMask).toBeTruthy();
  expect(result.cooling).toBeTruthy();
  expect(result.snapshotGuard).toBeTruthy();
});

test('PVP active-skill button survives snapshots and targeted skill releases by real mouse clicks', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());

  const prep = await page.evaluate(async () => {
    const battle = window.__pvpFixtureBattle;
    const socket = window.__pvpFixtureSocket;
    await socket.emitAck('pvp:authority:set-loadout', {
      loadout: [500, 503, 504, null, null, null],
      maxMp: 100,
    });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    battle.lastSkillKey = '';
    battle.renderSkillPanel(battle.viewRoot);
    const before = battle.viewRoot.querySelector('#skill-slots [data-skill-slot="0"]');
    window.__skillButtonBeforeSnapshots = before;
    for (let index = 0; index < 12; index += 1) {
      socket.emitFixture('pvp:authority:snapshot', socket.getSnapshot());
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const after = battle.viewRoot.querySelector('#skill-slots [data-skill-slot="0"]');
    return {
      sameButton: before === after,
      mp: battle.engine.heroMp,
      skillId: battle.engine.skillLoadout[0],
    };
  });

  expect(prep.skillId).toBe(500);
  expect(prep.sameButton).toBeTruthy();

  const skillButton = page.locator('#skill-slots [data-skill-slot="0"]');
  await expect(skillButton).toBeVisible();
  await skillButton.click();

  const pending = await page.evaluate(() => window.__pvpFixtureBattle?.engine?.skills?.pendingSkillId);
  expect(pending).toBe(500);

  const target = await page.evaluate(() => {
    const cell = document.querySelector('.place-grid-cell[data-lane="2"][data-col="4"]');
    const rect = cell?.getBoundingClientRect?.();
    return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
  });
  expect(target).not.toBeNull();
  await page.mouse.click(target.x, target.y);
  await page.waitForTimeout(80);

  const after = await page.evaluate(() => {
    const battle = window.__pvpFixtureBattle;
    const latestFx = battle.engine.skillFx.at(-1);
    return {
      pending: battle.engine.skills.pendingSkillId,
      mp: battle.engine.heroMp,
      fxDuration: latestFx?.duration ?? null,
      fxLoop: latestFx?.loop ?? null,
      stable: window.__verifyBattleSkillInteractionFinal?.().stableSkillDom ?? false,
    };
  });
  expect(after.pending).toBeNull();
  expect(after.mp).toBeLessThan(prep.mp);
  expect(after.fxDuration).not.toBeNull();
  expect(after.fxDuration).toBeLessThan(3);
  expect(after.fxLoop).toBeFalsy();
  expect(after.stable).toBeTruthy();
});

test('authoritative PVP impact event is deduplicated and keeps a base coordinate outside the 12x5 grid', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());

  const result = await page.evaluate(async () => {
    const battle = window.__pvpFixtureBattle;
    const socket = window.__pvpFixtureSocket;
    const snapshot = socket.getSnapshot();
    snapshot.impactEvents = [{
      id: 9001,
      lane: 2,
      col: 12.35,
      amount: 33,
      res: '58',
      t: 0.05,
      life: 1.95,
    }];
    socket.emitFixture('pvp:authority:snapshot', snapshot);
    socket.emitFixture('pvp:authority:snapshot', snapshot);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const matching = battle.engine.impactFx.filter((fx) => fx.__authorityImpactId === 9001);
    return {
      count: matching.length,
      col: matching[0]?.col ?? null,
      enabled: window.__verifyPvpImpactFxFinal?.().enabled ?? false,
      fullViewportBaseImpact: window.__verifyPvpImpactFxFinal?.().fullViewportBaseImpact ?? false,
    };
  });

  expect(result.enabled).toBeTruthy();
  expect(result.fullViewportBaseImpact).toBeTruthy();
  expect(result.count).toBe(1);
  expect(result.col).toBeGreaterThan(11);
});

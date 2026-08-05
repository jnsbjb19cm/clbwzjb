import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

test('PVP preparation room uses wilderness UI with two 3-player teams and 10-card deck', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const audit = await page.evaluate(() => window.__renderPvpWildernessRoomFixture?.());

  expect(audit?.enabled).toBeTruthy();
  expect(audit?.roomVisible).toBeTruthy();
  expect(audit?.blueSlots).toBe(3);
  expect(audit?.redSlots).toBe(3);
  expect(audit?.deckSlots).toBe(10);
  expect(audit?.hasVs).toBeTruthy();
  expect(audit?.hasReady).toBeTruthy();

  const room = page.locator('.pvp-wilderness-room');
  await expect(room).toBeVisible();
  await expect(room.locator('.pvp-team-panel.blue .pvp-player-slot')).toHaveCount(3);
  await expect(room.locator('.pvp-team-panel.red .pvp-player-slot')).toHaveCount(3);
  await expect(room.locator('.pvp-room-card')).toHaveCount(10);
  await expect(room.locator('.pvp-room-card:not(.empty) .pvp-room-card-resource').first()).toBeVisible();
  await expect(room.locator('.pvp-room-card:not(.empty) .pvp-room-card-function').first()).toBeVisible();
  await expect(room.locator('[data-pvp-action="switch-team"]')).toBeVisible();
  await expect(room.locator('[data-pvp-action="edit-deck"]')).toBeVisible();
  await expect(room.locator('[data-pvp-action="random-map"]')).toBeVisible();

  await page.screenshot({
    path: 'test-results/pvp-wilderness-room.png',
    fullPage: true,
  });
});

test('PVP room opens one card drawer and returns after confirming the selected deck', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessRoomFixture?.());

  await page.locator('[data-pvp-action="edit-deck"]').click();
  const editor = page.locator('.pvp-deck-editor-body');
  await expect(editor).toBeVisible();
  await expect(editor.locator('#card-drawer.open')).toBeVisible();
  await expect(editor.locator('.deck-drawer-v3')).toHaveCount(1);
  await expect(editor.locator('.exact-drawer-category, .exact-drawer-pager, .exact-drawer-footer')).toHaveCount(0);

  const audit = await page.evaluate(() => window.__verifyPvpWildernessDeckEditorFinal?.());
  expect(audit?.enabled).toBeTruthy();
  expect(audit?.visible).toBeTruthy();
  expect(audit?.drawerOpen).toBeTruthy();
  expect(audit?.drawerCount).toBe(1);
  expect(audit?.selectedCount).toBeGreaterThan(0);

  await editor.locator('[data-v3-action="confirm"]').click();
  await expect(page.locator('.pvp-wilderness-room')).toBeVisible();
  await expect(page.locator('.pvp-deck-editor-body')).toHaveCount(0);
  await expect(page.locator('.pvp-room-card')).toHaveCount(10);

  await page.screenshot({
    path: 'test-results/pvp-wilderness-deck-editor.png',
    fullPage: true,
  });
});

test('PVP battle uses server authority, keeps skills and fills the viewport after resize', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const audit = await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());

  expect(audit?.bridge?.enabled).toBeTruthy();
  expect(audit?.bridge?.active).toBeTruthy();
  expect(audit?.bridge?.roomId).toBe('17');
  expect(audit?.bridge?.team).toBe('blue');
  expect(audit?.bridge?.mapId).toBe('4');
  expect(audit?.bridge?.hasWaves).toBeFalsy();
  expect(audit?.bridge?.hasRestart).toBeFalsy();
  expect(audit?.enginePvp).toBeTruthy();
  expect(audit?.waveNumber).toBe(0);
  expect(audit?.deckCount).toBeGreaterThan(0);
  expect(audit?.sharedSocket).toBeTruthy();
  expect(audit?.authorityActive).toBeTruthy();
  expect(audit?.skillCount).toBeGreaterThan(0);
  expect(audit?.resources).toEqual({ sun: 15, food: 12 });
  expect(audit?.mp).toBe(100);

  await expect(page.locator('.pvp-wilderness-battle')).toBeVisible();
  await expect(page.locator('.pvp-wilderness-battle #hand .deck-slot').first()).toBeVisible();
  await expect(page.locator('.pvp-wilderness-battle .base-hp-slot.player .label')).toContainText('蓝方');
  await expect(page.locator('.pvp-wilderness-battle .base-hp-slot.enemy .label')).toContainText('红方');
  await expect(page.locator('[data-pvp-authority-column]')).toHaveCount(2);

  const initialRect = await page.locator('.pvp-wilderness-battle .battle-game-wrap').boundingBox();
  expect(initialRect).not.toBeNull();
  expect(Math.abs(initialRect.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(initialRect.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(initialRect.width - 1600)).toBeLessThanOrEqual(2);
  expect(Math.abs(initialRect.height - 900)).toBeLessThanOrEqual(2);

  await page.setViewportSize({ width: 880, height: 620 });
  await page.waitForTimeout(150);
  const resizedRect = await page.locator('.pvp-wilderness-battle .battle-game-wrap').boundingBox();
  expect(resizedRect).not.toBeNull();
  expect(Math.abs(resizedRect.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(resizedRect.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(resizedRect.width - 880)).toBeLessThanOrEqual(2);
  expect(Math.abs(resizedRect.height - 620)).toBeLessThanOrEqual(2);
  await expect(page.locator('[data-pvp-authority-column]')).toHaveCount(2);

  const remote = await page.evaluate(() => {
    const battle = window.__pvpFixtureBattle;
    const socket = window.__pvpFixtureSocket;
    socket.emitFixture('pvp:deploy', {
      cardId: 1,
      lane: 1,
      col: 2,
      team: 'blue',
      nickname: '蓝方队友',
    });
    socket.emitFixture('pvp:deploy', {
      cardId: 1,
      lane: 2,
      col: 2,
      team: 'red',
      nickname: '红方玩家',
    });
    return battle.engine.units.slice(-2).map((unit) => ({
      team: unit.team,
      lane: unit.lane,
      col: unit.col,
      remote: Boolean(unit.pvpRemote),
    }));
  });
  expect(remote[0]).toMatchObject({ team: 'player', lane: 1, col: 2, remote: true });
  expect(remote[1]).toMatchObject({ team: 'enemy', lane: 2, col: 9, remote: true });

  const skillResult = await page.evaluate(async () => {
    const battle = window.__pvpFixtureBattle;
    const skillId = battle.engine.skillLoadout.find(Boolean);
    const beforeMp = battle.engine.heroMp;
    battle.tryCastSkillBySlot(battle.engine.skillLoadout.indexOf(skillId));
    await new Promise((resolve) => setTimeout(resolve, 100));
    return {
      skillId,
      beforeMp,
      afterMp: battle.engine.heroMp,
      cooldown: battle.engine.skills.cooldowns[skillId] ?? 0,
      fxCount: battle.engine.skillFx.length,
      pendingSkillId: battle.engine.skills.pendingSkillId,
    };
  });
  expect(skillResult.skillId).toBeTruthy();
  expect(skillResult.afterMp).toBeLessThan(skillResult.beforeMp);
  expect(skillResult.cooldown).toBeGreaterThan(0);
  expect(skillResult.fxCount).toBeGreaterThan(0);
  expect(skillResult.pendingSkillId).toBeNull();

  const before = await page.evaluate(() => ({
    battleTick: window.__pvpFixtureBattle?.engine?.battleTick ?? null,
    hp: window.__pvpFixtureBattle?.engine?.heroHp ?? null,
  }));
  await page.waitForTimeout(500);
  const after = await page.evaluate(() => ({
    battleTick: window.__pvpFixtureBattle?.engine?.battleTick ?? null,
    hp: window.__pvpFixtureBattle?.engine?.heroHp ?? null,
    wave: window.__pvpFixtureBattle?.engine?.waveNumber ?? null,
  }));
  // 客户端只插值渲染，不再自行推进伤害/移动结算；切后台也不会产生另一套结果。
  expect(after.battleTick).toBe(before.battleTick);
  expect(after.hp).toBe(before.hp);
  expect(after.wave).toBe(0);

  await page.screenshot({
    path: 'test-results/pvp-wilderness-battle.png',
    fullPage: true,
  });
});

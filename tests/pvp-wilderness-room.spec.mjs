import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

test('PVP preparation room stays on the original DeckSelectView and is not replaced by battle patches', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessRoomFixture?.());

  const originalRoom = page.locator('.game-room.room-deck-ui-v3');
  await expect(originalRoom).toBeVisible();
  await expect(page.locator('.pvp-wilderness-room')).toHaveCount(0);
  await expect(originalRoom.locator('#deck-slots-row .v3-deck-slot')).toHaveCount(10);
  await expect(originalRoom.locator('#swap-card-btn')).toBeVisible();
  await expect(originalRoom.locator('#card-drawer')).toHaveCount(1);

  const audit = await page.evaluate(() => ({
    deck: window.__verifyBattleRoomDeckUiV3?.(),
    wilderness: window.__verifyPvpWildernessRoomFinal?.(),
  }));
  expect(audit.deck?.controllerVersion).toBe(4);
  expect(audit.deck?.selected?.length).toBeGreaterThan(0);
  expect(audit.wilderness?.roomVisible).toBeFalsy();

  await page.screenshot({
    path: 'test-results/pvp-original-preparation-room.png',
    fullPage: true,
  });
});

test('PVP preparation room keeps its original single card drawer after confirming the deck', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessRoomFixture?.());

  await page.locator('#swap-card-btn').click();
  const drawer = page.locator('#card-drawer');
  await expect(drawer).toHaveClass(/open/);
  await expect(drawer.locator(':scope > .deck-drawer-v3')).toHaveCount(1);
  await expect(drawer.locator('.exact-drawer-category, .exact-drawer-pager, .exact-drawer-footer, .room-card-filter-toolbar')).toHaveCount(0);

  const before = await page.evaluate(() => window.__verifyBattleRoomDeckUiV3?.());
  expect(before?.controllerVersion).toBe(4);
  expect(before?.drawerShellCount).toBe(1);
  expect(before?.legacyDrawerCount).toBe(0);
  expect(before?.selected?.length).toBeGreaterThan(0);

  await drawer.locator('[data-v3-action="confirm"]').click();
  await expect(page.locator('.game-room.room-deck-ui-v3')).toBeVisible();
  await expect(page.locator('.pvp-wilderness-room')).toHaveCount(0);
  await expect(page.locator('#card-drawer')).not.toHaveClass(/open/);
  await expect(page.locator('#deck-slots-row .v3-deck-slot')).toHaveCount(10);

  await page.screenshot({
    path: 'test-results/pvp-original-deck-drawer.png',
    fullPage: true,
  });
});

test('PVP battle keeps authority smooth, restores original placement and matches pillar reference', async ({ page }) => {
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
  expect(audit?.neutralIce).toBe(10);
  expect(audit?.combatPolish?.enabled).toBeTruthy();
  expect(audit?.combatPolish?.active).toBeTruthy();
  expect(audit?.combatPolish?.columns).toBe(2);
  expect(audit?.combatPolish?.players).toBe(2);
  expect(audit?.combatPolish?.baseLabelsVisible).toBeFalsy();
  expect(audit?.combatPolish?.neutralIce).toBe(10);
  expect(audit?.combatPolish?.smoothing).toBeTruthy();

  await expect(page.locator('.pvp-wilderness-battle')).toBeVisible();
  await expect(page.locator('.pvp-wilderness-battle #hand .deck-slot').first()).toBeVisible();
  await expect(page.locator('[data-pvp-authority-column]')).toHaveCount(2);
  await expect(page.locator('.pvp-column-player')).toHaveCount(2);
  await expect(page.locator('.base-hp-slot .label')).toHaveText(['', '']);

  const initialRect = await page.locator('.pvp-wilderness-battle .battle-game-wrap').boundingBox();
  expect(initialRect).not.toBeNull();
  expect(Math.abs(initialRect.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(initialRect.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(initialRect.width - 1600)).toBeLessThanOrEqual(2);
  expect(Math.abs(initialRect.height - 900)).toBeLessThanOrEqual(2);

  const pillarAudit = await page.evaluate(() => {
    const left = document.querySelector('[data-pvp-authority-column="left"]');
    const right = document.querySelector('[data-pvp-authority-column="right"]');
    const canvas = document.querySelector('.pvp-wilderness-battle .battle-canvas');
    const leftRect = left?.getBoundingClientRect();
    const rightRect = right?.getBoundingClientRect();
    return {
      left: leftRect ? { left: leftRect.left, width: leftRect.width, height: leftRect.height } : null,
      right: rightRect ? { right: rightRect.right, width: rightRect.width, height: rightRect.height } : null,
      columnZ: left ? Number(getComputedStyle(left).zIndex) : 0,
      canvasZ: canvas ? Number(getComputedStyle(canvas).zIndex) : 0,
    };
  });
  expect(pillarAudit.left).not.toBeNull();
  expect(pillarAudit.right).not.toBeNull();
  expect(pillarAudit.left.left).toBeLessThanOrEqual(1);
  expect(Math.abs(pillarAudit.right.right - 1600)).toBeLessThanOrEqual(3);
  // 完整柱子素材包含向战场内侧伸出的龙头/冰台，不能再压成 160~200px 的窄条。
  expect(pillarAudit.left.width).toBeGreaterThanOrEqual(232);
  expect(pillarAudit.left.width).toBeLessThanOrEqual(340);
  expect(pillarAudit.right.width).toBeGreaterThanOrEqual(232);
  expect(pillarAudit.right.width).toBeLessThanOrEqual(340);
  expect(pillarAudit.left.height).toBeGreaterThanOrEqual(898);
  expect(pillarAudit.columnZ).toBeGreaterThan(pillarAudit.canvasZ);

  const neutralAudit = await page.evaluate(() => {
    const units = window.__pvpFixtureBattle?.engine?.units ?? [];
    const neutral = units.filter((unit) => unit.pvpNeutral);
    return {
      count: neutral.length,
      columns: [...new Set(neutral.map((unit) => Math.round(unit.col)))].sort((a, b) => a - b),
      lanes: [...new Set(neutral.map((unit) => unit.lane))].sort((a, b) => a - b),
      cardIds: [...new Set(neutral.map((unit) => unit.cardId))],
      teams: [...new Set(neutral.map((unit) => unit.team))],
    };
  });
  expect(neutralAudit).toEqual({
    count: 10,
    columns: [5, 6],
    lanes: [0, 1, 2, 3, 4],
    cardIds: [1000],
    teams: ['neutral'],
  });

  const placementAudit = await page.evaluate(() => {
    const battle = window.__pvpFixtureBattle;
    const engine = battle.engine;
    engine.sunlight = 999;
    engine.food = 999;
    const staticIndex = engine.deck.findIndex((entry) => Number(entry.card?.moveSpeed) === 0);
    const movableIndex = engine.deck.findIndex((entry) => Number(entry.card?.moveSpeed) > 0);
    const StaticUnit = engine.units[0].constructor;
    const staticEntry = engine.deck[staticIndex];
    const movableEntry = engine.deck[movableIndex];
    const staticUnit = new StaticUnit({
      card: staticEntry.card,
      lane: 4,
      col: 0,
      team: 'player',
      instance: staticEntry.instance,
    });
    engine.units.push(staticUnit);
    const movableOnStatic = engine.canDeploy(4, 0, movableIndex, { silent: true });
    const movableUnit = new StaticUnit({
      card: movableEntry.card,
      lane: 4,
      col: 0,
      team: 'player',
      instance: movableEntry.instance,
    });
    engine.units.push(movableUnit);
    return {
      staticIndex,
      movableIndex,
      immovableCol4: engine.canDeploy(3, 4, staticIndex, { silent: true }),
      movableCol2: engine.canDeploy(3, 2, movableIndex, { silent: true }),
      movableCol4: engine.canDeploy(3, 4, movableIndex, { silent: true }),
      movableOnStatic,
      secondMovableSameCell: engine.canDeploy(4, 0, movableIndex, { silent: true }),
      neutralCell: engine.canDeploy(0, 5, staticIndex, { silent: true }),
    };
  });
  expect(placementAudit.staticIndex).toBeGreaterThanOrEqual(0);
  expect(placementAudit.movableIndex).toBeGreaterThanOrEqual(0);
  expect(placementAudit.immovableCol4).toBeTruthy();
  expect(placementAudit.movableCol2).toBeTruthy();
  expect(placementAudit.movableCol4).toBeFalsy();
  expect(placementAudit.movableOnStatic).toBeTruthy();
  expect(placementAudit.secondMovableSameCell).toBeFalsy();
  expect(placementAudit.neutralCell).toBeFalsy();

  await page.setViewportSize({ width: 880, height: 620 });
  await page.waitForTimeout(180);
  const resizedRect = await page.locator('.pvp-wilderness-battle .battle-game-wrap').boundingBox();
  expect(resizedRect).not.toBeNull();
  expect(Math.abs(resizedRect.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(resizedRect.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(resizedRect.width - 880)).toBeLessThanOrEqual(2);
  expect(Math.abs(resizedRect.height - 620)).toBeLessThanOrEqual(2);
  await expect(page.locator('[data-pvp-authority-column]')).toHaveCount(2);
  await expect(page.locator('.pvp-column-player')).toHaveCount(2);

  const remote = await page.evaluate(async () => {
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
    await new Promise((resolve) => setTimeout(resolve, 50));
    return battle.engine.units
      .filter((unit) => !unit.pvpNeutral && unit.pvpRemote)
      .slice(-2)
      .map((unit) => ({
        team: unit.team,
        lane: unit.lane,
        col: Math.round(unit.col),
        remote: Boolean(unit.pvpRemote),
        hasVelocity: Number.isFinite(unit.__pvpNetVelocityCol),
      }));
  });
  expect(remote[0]).toMatchObject({ team: 'player', lane: 1, col: 2, remote: true, hasVelocity: true });
  expect(remote[1]).toMatchObject({ team: 'enemy', lane: 2, col: 9, remote: true, hasVelocity: true });

  const skillResult = await page.evaluate(async () => {
    const battle = window.__pvpFixtureBattle;
    const skillId = battle.engine.skillLoadout.find(Boolean);
    const beforeMp = battle.engine.heroMp;
    battle.tryCastSkillBySlot(battle.engine.skillLoadout.indexOf(skillId));
    await new Promise((resolve) => setTimeout(resolve, 120));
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

  const opponentSkill = await page.evaluate(async () => {
    const battle = window.__pvpFixtureBattle;
    window.__pvpFixtureSocket.emitFixture('pvp:authority:skill-cast', {
      id: 9917,
      userId: 2,
      team: 'red',
      skillId: 517,
      target: null,
      startedAt: battle.engine.time,
      duration: 1.2,
      direction: -1,
    });
    await new Promise((resolve) => setTimeout(resolve, 80));
    const matching = battle.engine.skillFx.filter((fx) => Number(fx.skillId) === 517);
    return {
      count: matching.length,
      direction: matching.at(-1)?.pvpDirection ?? null,
      casterTeam: matching.at(-1)?.pvpCasterTeam ?? null,
      eventId: String(matching.at(-1)?.pvpEventId ?? ''),
    };
  });
  expect(opponentSkill.count).toBe(1);
  expect(opponentSkill.direction).toBe(-1);
  expect(opponentSkill.casterTeam).toBe('red');
  expect(opponentSkill.eventId).toBe('9917');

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
  // 客户端只进行高帧率插值/短预测，不自行推进伤害、移动与技能结算。
  expect(after.battleTick).toBe(before.battleTick);
  expect(after.hp).toBe(before.hp);
  expect(after.wave).toBe(0);

  await page.screenshot({
    path: 'test-results/pvp-wilderness-battle.png',
    fullPage: true,
  });
});

import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => {
    window.__destroyPvpWildernessFixture?.();
    window.__destroyBossCoopBattleFixture?.();
  });
});

test('PVP grid matches the reference rectangle and exact placement rule', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(220);

  const geometry = await page.evaluate(() => {
    const verify = window.__verifyPvpRound3ReferenceFinal?.();
    const field = document.querySelector('.pvp-wilderness-battle .battlefield-wrap');
    const first = field?.querySelector('.place-grid-cell[data-lane="0"][data-col="0"]');
    const last = field?.querySelector('.place-grid-cell[data-lane="4"][data-col="11"]');
    const toRect = (node) => {
      const rect = node?.getBoundingClientRect?.();
      return rect ? {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      } : null;
    };
    return {
      verify,
      field: toRect(field),
      first: toRect(first),
      last: toRect(last),
      canvas: toRect(field?.querySelector('#battle-canvas')),
      cells: field?.querySelectorAll('.place-grid-cell').length ?? 0,
    };
  });

  expect(geometry.verify?.enabled).toBeTruthy();
  expect(geometry.verify?.aligned).toBeTruthy();
  expect(geometry.verify?.scene).toBe('ice');
  expect(geometry.cells).toBe(60);
  expect(geometry.field.left / 1600).toBeCloseTo(0.092, 2);
  expect(geometry.field.top / 900).toBeCloseTo(0.233, 2);
  expect(geometry.field.width / 1600).toBeCloseTo(0.78, 2);
  expect(geometry.field.height / 900).toBeCloseTo(0.613, 2);
  expect(Math.abs(geometry.first.left - geometry.field.left)).toBeLessThan(2);
  expect(Math.abs(geometry.first.top - geometry.field.top)).toBeLessThan(2);
  expect(Math.abs(geometry.last.right - geometry.field.right)).toBeLessThan(2);
  expect(Math.abs(geometry.last.bottom - geometry.field.bottom)).toBeLessThan(2);
  // Canvas 显示区必须上下超出 field，证明逻辑 y=81..486 被裁切到可见棋盘。
  expect(geometry.canvas.top).toBeLessThan(geometry.field.top - 80);
  expect(geometry.canvas.height).toBeGreaterThan(geometry.field.height * 1.6);

  const placement = await page.evaluate(() => {
    const engine = window.__pvpFixtureBattle.engine;
    const movableIndex = engine.deck.findIndex((entry) => Number(entry.card?.moveSpeed) > 0);
    const fixedIndex = engine.deck.findIndex((entry) => Number(entry.card?.moveSpeed) <= 0);
    const keep = engine.units.filter((unit) => unit.pvpNeutral);
    const enemy = {
      uid: 880101,
      alive: true,
      team: 'enemy',
      lane: 0,
      col: 0,
      pvpNeutral: false,
      isMovable: () => true,
    };
    const ownFixed = {
      uid: 880102,
      alive: true,
      team: 'player',
      lane: 0,
      col: 0,
      pvpNeutral: false,
      isMovable: () => false,
    };
    const ownMovable = {
      uid: 880103,
      alive: true,
      team: 'player',
      lane: 0,
      col: 0,
      pvpNeutral: false,
      isMovable: () => true,
    };

    engine.units = [...keep, enemy];
    const movableWithEnemy = engine.canDeploy(0, 0, movableIndex, { silent: true });
    const fixedWithEnemy = engine.canDeploy(0, 0, fixedIndex, { silent: true });
    engine.units.push(ownFixed);
    const movableWithOwnFixed = engine.canDeploy(0, 0, movableIndex, { silent: true });
    const fixedBlockedByOwnFixed = engine.canDeploy(0, 0, fixedIndex, { silent: true });
    engine.units = [...keep, enemy, ownMovable];
    const fixedWithOwnMovable = engine.canDeploy(0, 0, fixedIndex, { silent: true });
    const movableBlockedByOwnMovable = engine.canDeploy(0, 0, movableIndex, { silent: true });

    return {
      movableIndex,
      fixedIndex,
      movableWithEnemy,
      fixedWithEnemy,
      movableWithOwnFixed,
      fixedBlockedByOwnFixed,
      fixedWithOwnMovable,
      movableBlockedByOwnMovable,
      movableCol3: engine.canDeploy(1, 3, movableIndex, { silent: true }),
      fixedCol4: engine.canDeploy(1, 4, fixedIndex, { silent: true }),
    };
  });

  expect(placement.movableIndex).toBeGreaterThanOrEqual(0);
  expect(placement.fixedIndex).toBeGreaterThanOrEqual(0);
  expect(placement.movableWithEnemy).toBeTruthy();
  expect(placement.fixedWithEnemy).toBeTruthy();
  expect(placement.movableWithOwnFixed).toBeTruthy();
  expect(placement.fixedBlockedByOwnFixed).toBeFalsy();
  expect(placement.fixedWithOwnMovable).toBeTruthy();
  expect(placement.movableBlockedByOwnMovable).toBeFalsy();
  expect(placement.movableCol3).toBeFalsy();
  expect(placement.fixedCol4).toBeTruthy();

  await page.screenshot({ path: 'test-results/pvp-round3-reference.png', fullPage: true });
});

test('BOSS scenes use the fixed Dot and Gravo resources', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderBossCoopBattleFixture?.());
  await page.waitForTimeout(180);

  const dot = await page.evaluate(() => {
    const wrap = document.querySelector('.coop-boss-battle .battle-game-wrap');
    const base = wrap?.querySelector('.bg-layer-base');
    return {
      scene: wrap?.dataset.round3Scene,
      background: base?.style.backgroundImage,
    };
  });
  expect(dot.scene).toBe('boss-dot');
  expect(dot.background).toContain('grassbg.jpg');

  const gravo = await page.evaluate(async () => {
    const socket = window.__bossCoopFixtureSocket;
    const snapshot = socket.getSnapshot();
    snapshot.seq += 1000;
    snapshot.title = '愤怒的格拉沃：简单';
    snapshot.boss = {
      ...snapshot.boss,
      id: 'boss_gravo',
      name: '愤怒的格拉沃',
    };
    socket.emitFixture('pvp:authority:snapshot', snapshot);
    await new Promise((resolve) => setTimeout(resolve, 80));
    const wrap = document.querySelector('.coop-boss-battle .battle-game-wrap');
    const left = wrap?.querySelector('.pvp-authority-column.left');
    const right = wrap?.querySelector('.pvp-authority-column.right');
    return {
      scene: wrap?.dataset.round3Scene,
      base: wrap?.querySelector('.bg-layer-base')?.style.backgroundImage,
      left: left?.style.backgroundImage,
      right: right?.style.backgroundImage,
      rightTransform: right ? getComputedStyle(right).transform : null,
    };
  });
  expect(gravo.scene).toBe('boss-gravo');
  expect(gravo.base).toContain('backrock.png');
  expect(gravo.left).toContain('leftrock.png');
  expect(gravo.right).toContain('leftrock.png');
  expect(gravo.rightTransform).not.toBe('none');

  await page.screenshot({ path: 'test-results/boss-gravo-round3.png', fullPage: true });
});

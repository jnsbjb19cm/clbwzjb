import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

test('PVP round-two visuals keep numbers, align the grid and play full-screen skills at once', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(160);

  const coordinateAudit = await page.evaluate(() => {
    const field = document.querySelector('.pvp-wilderness-battle .battlefield-wrap');
    const overlay = document.querySelector('.pvp-wilderness-battle #place-grid-overlay');
    // 平时未选卡时放置层为 display:none；测试时临时显示，测量实际进入放置状态后的坐标。
    overlay?.classList.remove('hidden');
    overlay?.classList.add('placement-active');
    overlay?.setAttribute('aria-hidden', 'false');
    const firstCell = document.querySelector('.pvp-wilderness-battle .place-grid-cell[data-lane="0"][data-col="0"]');
    const lastCell = document.querySelector('.pvp-wilderness-battle .place-grid-cell[data-lane="4"][data-col="11"]');
    const fieldRect = field?.getBoundingClientRect();
    const overlayRect = overlay?.getBoundingClientRect();
    const cellRect = firstCell?.getBoundingClientRect();
    const lastRect = lastCell?.getBoundingClientRect();
    return {
      verifier: window.__verifyPvpRound2VisualFix?.(),
      field: fieldRect ? {
        left: fieldRect.left,
        top: fieldRect.top,
        width: fieldRect.width,
        height: fieldRect.height,
      } : null,
      overlay: overlayRect ? {
        left: overlayRect.left,
        top: overlayRect.top,
        width: overlayRect.width,
        height: overlayRect.height,
      } : null,
      firstCell: cellRect ? {
        left: cellRect.left,
        top: cellRect.top,
        width: cellRect.width,
        height: cellRect.height,
      } : null,
      lastCell: lastRect ? {
        left: lastRect.left,
        top: lastRect.top,
        right: lastRect.right,
        bottom: lastRect.bottom,
      } : null,
    };
  });

  expect(coordinateAudit.verifier?.enabled).toBeTruthy();
  expect(coordinateAudit.verifier?.aligned).toBeTruthy();
  expect(coordinateAudit.verifier?.simultaneousFullScreen).toBeTruthy();
  expect(coordinateAudit.verifier?.fullScreenRevealMask).toBeFalsy();
  expect(coordinateAudit.field).not.toBeNull();
  expect(coordinateAudit.overlay).not.toBeNull();
  expect(coordinateAudit.firstCell).not.toBeNull();
  expect(coordinateAudit.lastCell).not.toBeNull();
  // 1600×900 contain 到 1248×832 后，FIELD_TOP=105 不再被 PVP inset:0 抹掉。
  expect(coordinateAudit.field.top).toBeGreaterThan(100);
  expect(coordinateAudit.field.top).toBeLessThan(130);
  expect(coordinateAudit.field.left).toBeGreaterThan(250);
  // 棋盘必须从 BattleConfig 的 FIELD 内 y=81 开始，而不是贴到 FIELD 顶部。
  expect(coordinateAudit.overlay.top - coordinateAudit.field.top).toBeGreaterThan(75);
  expect(coordinateAudit.overlay.top - coordinateAudit.field.top).toBeLessThan(100);
  expect(Math.abs(coordinateAudit.firstCell.top - coordinateAudit.overlay.top)).toBeLessThan(2);
  expect(Math.abs(coordinateAudit.firstCell.left - coordinateAudit.overlay.left)).toBeLessThan(2);
  expect(coordinateAudit.lastCell.right).toBeLessThanOrEqual(
    coordinateAudit.field.left + coordinateAudit.field.width + 2,
  );
  expect(coordinateAudit.lastCell.bottom).toBeLessThanOrEqual(
    coordinateAudit.field.top + coordinateAudit.field.height + 2,
  );

  const floatAudit = await page.evaluate(async () => {
    const battle = window.__pvpFixtureBattle;
    const socket = window.__pvpFixtureSocket;
    const base = socket.getSnapshot();
    const unit = {
      uid: 880001,
      cardId: 1,
      res: 1,
      team: 'enemy',
      lane: 2,
      col: 8,
      hp: 100,
      maxHp: 100,
      atk: 10,
      state: 'idle',
      animState: 'default',
      attackingBase: false,
      attackToken: 0,
      velocityCol: 0,
      velocityLane: 0,
    };
    socket.emitFixture('pvp:authority:snapshot', {
      ...base,
      seq: 8001,
      units: [...base.units.filter((item) => Number(item.uid) !== unit.uid), unit],
    });
    await new Promise((resolve) => setTimeout(resolve, 40));
    socket.emitFixture('pvp:authority:snapshot', {
      ...base,
      seq: 8002,
      t: Number(base.t || 0) + 0.05,
      units: [{ ...unit, hp: 80 }],
    });
    await new Promise((resolve) => setTimeout(resolve, 40));
    socket.emitFixture('pvp:authority:snapshot', {
      ...base,
      seq: 8003,
      t: Number(base.t || 0) + 0.1,
      units: [{ ...unit, hp: 90 }],
    });
    await new Promise((resolve) => setTimeout(resolve, 60));
    const values = (battle.engine.__pvpAuthorityFloats ?? []).map((item) => item.amount);
    return {
      values,
      negative: values.some((value) => value === -20),
      positive: values.some((value) => value === 10),
      queueLength: values.length,
    };
  });
  expect(floatAudit.negative).toBeTruthy();
  expect(floatAudit.positive).toBeTruthy();
  expect(floatAudit.queueLength).toBeGreaterThanOrEqual(2);

  const skillAudit = await page.evaluate(async () => {
    const battle = window.__pvpFixtureBattle;
    const socket = window.__pvpFixtureSocket;
    socket.emitFixture('pvp:authority:skill-cast', {
      id: 882001,
      userId: 2,
      team: 'red',
      skillId: 517,
      effectKind: 'damage_all_enemies',
      target: null,
      startedAt: battle.engine.time,
      duration: 1.2,
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    socket.emitFixture('pvp:authority:skill-cast', {
      id: 882002,
      userId: 1,
      team: 'blue',
      skillId: 506,
      effectKind: 'cell_damage',
      target: { lane: 2, col: 8 },
      startedAt: battle.engine.time,
      duration: 0.9,
    });
    await new Promise((resolve) => setTimeout(resolve, 80));
    const full = battle.engine.skillFx.find((fx) => String(fx.pvpEventId) === '882001');
    const cell = battle.engine.skillFx.find((fx) => String(fx.pvpEventId) === '882002');
    return {
      fullDirection: full?.pvpDirection ?? null,
      fullScreen: Boolean(full?.fullScreen),
      cellAnchorUid: cell?.__pvpAnchoredUnitUid ?? null,
      cellCol: cell?.col ?? null,
      cellLane: cell?.lane ?? null,
      verifier: window.__verifyPvpRound2VisualFix?.(),
    };
  });
  expect(skillAudit.fullDirection).toBe(-1);
  expect(skillAudit.fullScreen).toBeTruthy();
  expect(skillAudit.verifier?.simultaneousFullScreen).toBeTruthy();
  expect(skillAudit.cellAnchorUid).toBe(880001);
  expect(skillAudit.cellCol).toBeCloseTo(8, 1);
  expect(skillAudit.cellLane).toBeCloseTo(2, 1);

  await page.screenshot({
    path: 'test-results/pvp-round2-visuals.png',
    fullPage: true,
  });
});

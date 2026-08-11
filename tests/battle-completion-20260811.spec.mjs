import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

async function openPvp(page) {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);
}

test('Flying Shoe first contact plays special sound+animation before normal attack sound+animation', async ({ page }) => {
  await openPvp(page);

  const result = await page.evaluate(async () => {
    const socket = window.__pvpFixtureSocket;
    const view = window.__pvpFixtureBattle;
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    await socket.emitAck('pvp:authority:deploy', { cardId: 23, lane: 2, col: 1 });
    await sleep(80);
    const base = socket.getSnapshot();
    const shoe = [...(base.units ?? [])].reverse().find((unit) => Number(unit.cardId) === 23 && !unit.neutral);
    const uid = Number(shoe?.uid);

    const special = socket.getSnapshot();
    const specialUnit = (special.units ?? []).find((unit) => Number(unit.uid) === uid);
    special.t = Number(special.t || 0) + 0.05;
    specialUnit.state = 'secondAttackStatus';
    specialUnit.animState = 'secondAttackStatus';
    specialUnit.forcedToken = 101;
    specialUnit.attackToken = 0;
    specialUnit.animUntil = special.t + 0.32;
    socket.emitFixture('pvp:authority:snapshot', special);
    await sleep(110);

    const localSpecial = view.engine.units.find((unit) => Number(unit.uid) === uid);
    const specialState = localSpecial?._forcedAnimState ?? null;
    const afterSpecial = structuredClone(window.__verifyBattlePresentationCompletion20260811?.());

    // 服务器只能在首次特殊动作窗口结束后发布正常攻击 token。
    await sleep(340);
    const normal = socket.getSnapshot();
    const normalUnit = (normal.units ?? []).find((unit) => Number(unit.uid) === uid);
    normal.t = Number(specialUnit.animUntil) + 0.05;
    normalUnit.state = 'attacking';
    normalUnit.animState = 'attacking';
    normalUnit.forcedToken = 101;
    normalUnit.attackToken = 202;
    normalUnit.animUntil = normal.t + 0.35;
    socket.emitFixture('pvp:authority:snapshot', normal);
    await sleep(110);

    const localNormal = view.engine.units.find((unit) => Number(unit.uid) === uid);
    const finalAudit = window.__verifyBattlePresentationCompletion20260811?.();
    return {
      uid,
      specialState,
      normalState: localNormal?._forcedAnimState ?? null,
      afterSpecialAudio: afterSpecial?.audit?.audio ?? [],
      finalAudio: finalAudit?.audit?.audio ?? [],
      verifier: finalAudit,
    };
  });

  expect(Number.isFinite(result.uid)).toBeTruthy();
  expect(result.specialState).toBe('secondAttackStatus');
  expect(result.normalState).toBe('attacking');
  expect(result.verifier?.flyShoeSpecialThenNormalAudio).toBeTruthy();
  expect(result.afterSpecialAudio.filter((item) => item.kind === 'fly-shoe-special')).toHaveLength(1);
  const sequence = result.finalAudio.map((item) => item.kind);
  expect(sequence).toEqual(['fly-shoe-special', 'fly-shoe-normal']);
});

test('PVP skill names appear in speech bubbles at both hero/base sides', async ({ page }) => {
  await openPvp(page);

  const result = await page.evaluate(async () => {
    const socket = window.__pvpFixtureSocket;
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    await socket.emitAck('pvp:authority:cast-skill', { skillId: 503 });
    await sleep(70);
    const ally = [...document.querySelectorAll('.battle-skill-speech-bubble')]
      .find((node) => node.dataset.skillCaster === 'left');

    socket.emitFixture('pvp:authority:skill-cast', {
      id: 880099,
      kind: 'skill',
      userId: 999,
      team: 'red',
      skillId: 503,
      startedAt: 1,
      duration: 1,
    });
    await sleep(70);
    const enemy = [...document.querySelectorAll('.battle-skill-speech-bubble')]
      .find((node) => node.dataset.skillCaster === 'right');

    return {
      ally: ally ? { text: ally.textContent, caster: ally.dataset.skillCaster } : null,
      enemy: enemy ? { text: enemy.textContent, caster: enemy.dataset.skillCaster } : null,
      verify: window.__verifyBattlePresentationCompletion20260811?.(),
    };
  });

  expect(result.verify?.skillSpeechBubbles).toBeTruthy();
  expect(result.verify?.pvpAnchorsAtBothHeroes).toBeTruthy();
  expect(result.ally?.caster).toBe('left');
  expect(result.enemy?.caster).toBe('right');
  expect(result.ally?.text?.length).toBeGreaterThan(0);
  expect(result.enemy?.text?.length).toBeGreaterThan(0);
});

test('deployed units render a quality pedestal with lightweight animated shimmer', async ({ page }) => {
  await openPvp(page);

  const result = await page.evaluate(async () => {
    const socket = window.__pvpFixtureSocket;
    const view = window.__pvpFixtureBattle;
    await socket.emitAck('pvp:authority:deploy', {
      cardId: 1,
      lane: 2,
      col: 1,
      craftQuality: 5,
    });
    await new Promise((resolve) => setTimeout(resolve, 90));
    const unit = [...view.engine.units].reverse().find((item) => Number(item.cardId) === 1 && item.team === 'player');
    if (unit) unit.craftQuality = 5;
    const layout = unit ? view.renderer.computeUnitLayout(view.engine, unit) : null;
    if (unit && layout) view.renderer.drawUnitHalo(view.renderer.ctx, unit, layout);
    return {
      verify: window.__verifyBattleUnitHaloFinal?.(),
      latest: view.renderer._unitHaloAudit?.at(-1) ?? null,
    };
  });

  expect(result.verify?.qualityPedestal).toBeTruthy();
  expect(result.verify?.qualityShimmer).toBeTruthy();
  expect(result.verify?.usesOffscreenCanvas).toBeFalsy();
  expect(result.latest?.quality).toBe(5);
  expect(result.latest?.qualityPedestal).toBeTruthy();
  expect(result.latest?.qualityShimmer).toBeTruthy();
  expect(result.latest?.usesOffscreenCanvas).toBeFalsy();
  expect(result.latest?.width).toBeGreaterThan(30);
});

import { expect, test } from '@playwright/test';

test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.__destroyPvpWildernessFixture?.());
});

async function openFixture(page) {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.__renderPvpWildernessBattleFixture?.());
  await page.waitForTimeout(180);
}

test('full-screen skill cover uses the whole battle canvas viewport, not the 12x5 grid', async ({ page }) => {
  await openFixture(page);

  const result = await page.evaluate(() => {
    const view = window.__pvpFixtureBattle;
    view.engine.skillFx = [{
      kind: 'damage_all_enemies',
      skillId: 503,
      lane: 2,
      col: 5,
      radius: 0,
      fullScreen: true,
      t: 0.2,
      duration: 1.2,
      life: 1,
      loop: false,
    }];
    view.engine.skillEffects = view.engine.skillFx;
    view.renderer.drawSkillFx(view.renderer.ctx, view.engine);
    return window.__verifyBattlefieldViewportFxFinal?.();
  });

  expect(result?.enabled).toBeTruthy();
  expect(result?.covers?.length).toBeGreaterThan(0);
  const cover = result.covers.at(-1).client;
  const canvas = result.canvasClient;
  expect(Math.abs(cover.left - canvas.left)).toBeLessThan(1);
  expect(Math.abs(cover.top - canvas.top)).toBeLessThan(1);
  expect(Math.abs(cover.right - canvas.right)).toBeLessThan(1);
  expect(Math.abs(cover.bottom - canvas.bottom)).toBeLessThan(1);
  expect(Math.abs(cover.width - canvas.width)).toBeLessThan(1);
  expect(Math.abs(cover.height - canvas.height)).toBeLessThan(1);
});

test('freeze is strong blue and poison is earth green while different DOT kinds stay visually distinct', async ({ page }) => {
  await openFixture(page);

  const result = await page.evaluate(() => {
    const view = window.__pvpFixtureBattle;
    const renderer = view.renderer;
    const engine = view.engine;
    const unit = engine.units[0];
    const layout = renderer.computeUnitLayout(engine, unit) ?? {
      portraitX: 0,
      portraitY: 0,
      portraitW: 96,
      portraitH: 112,
      flipX: false,
      cellTop: 0,
      cx: 48,
      footY: 100,
      circleSize: 52,
    };

    unit.frozenUntil = engine.time + 10;
    unit.slowedUntil = engine.time + 10;
    unit.stunnedUntil = 0;
    unit.dots = [{ kind: 'poison', until: engine.time + 10, dps: 3 }];
    renderer.drawStatusEffects(renderer.ctx, unit, engine, layout);
    const frozenPoison = structuredClone(window.__verifyBattleStatusFxPerformanceFinal?.());

    unit.frozenUntil = 0;
    unit.slowedUntil = 0;
    unit.dots = [{ kind: 'burn', until: engine.time + 10, dps: 3 }];
    renderer.drawStatusEffects(renderer.ctx, unit, engine, layout);
    const burning = structuredClone(window.__verifyBattleStatusFxPerformanceFinal?.());

    unit.dots = [{ kind: 'swallow', until: engine.time + 10, dps: 3 }];
    renderer.drawStatusEffects(renderer.ctx, unit, engine, layout);
    const swallow = structuredClone(window.__verifyBattleStatusFxPerformanceFinal?.());

    return { frozenPoison, burning, swallow };
  });

  expect(result.frozenPoison?.palette?.frozen?.tint).toBe('#2878d8');
  expect(result.frozenPoison?.palette?.frozen?.alpha).toBeGreaterThanOrEqual(0.85);
  expect(result.frozenPoison?.palette?.poisoned?.tint).toBe('#66743a');
  expect(result.frozenPoison?.lastAudit?.frozen).toBeTruthy();
  expect(result.frozenPoison?.lastAudit?.poisoned).toBeTruthy();
  expect(result.frozenPoison?.lastAudit?.burning).toBeFalsy();

  expect(result.burning?.lastAudit?.poisoned).toBeFalsy();
  expect(result.burning?.lastAudit?.burning).toBeTruthy();
  expect(result.burning?.lastAudit?.dotKinds).toEqual(['burn']);

  expect(result.swallow?.lastAudit?.poisoned).toBeFalsy();
  expect(result.swallow?.lastAudit?.burning).toBeFalsy();
  expect(result.swallow?.lastAudit?.dotKinds).toEqual(['swallow']);
});

test('mushroom attack frames are rebaked on a wide multi-column canvas without touching frame edges', async ({ page }) => {
  await openFixture(page);

  const result = await page.evaluate(async () => {
    const response = await fetch('/sprites/unit_anim/58.json', { cache: 'no-store' });
    if (!response.ok) return { ok: false, status: response.status };
    const meta = await response.json();
    const attackEntries = Object.entries(meta.animations ?? {})
      .filter(([key, animation]) => key === 'attacking' || key.startsWith('attack_') || animation?.isAttack);
    const frames = attackEntries.flatMap(([, animation]) => animation.frames ?? []);
    const margins = frames.map((frame) => ({
      left: frame.bounds?.left ?? 0,
      top: frame.bounds?.top ?? 0,
      right: meta.frameW - 1 - (frame.bounds?.right ?? meta.frameW - 1),
      bottom: meta.frameH - 1 - (frame.bounds?.bottom ?? meta.frameH - 1),
    }));
    return {
      ok: true,
      frameW: meta.frameW,
      frameH: meta.frameH,
      sheetLayout: meta.sheetLayout,
      attackFrames: frames.length,
      minMargin: margins.length
        ? Math.min(...margins.flatMap((margin) => [margin.left, margin.top, margin.right, margin.bottom]))
        : -1,
    };
  });

  expect(result.ok).toBeTruthy();
  expect(result.frameW).toBeGreaterThanOrEqual(600);
  expect(result.frameH).toBeGreaterThanOrEqual(600);
  expect(result.sheetLayout?.mode).toBe('columns');
  expect(result.attackFrames).toBeGreaterThan(0);
  expect(result.minMargin).toBeGreaterThan(2);
});

test('attack renderer recognizes hp attack aliases and no longer clamps to the logical grid', async ({ page }) => {
  await openFixture(page);
  const result = await page.evaluate(() => window.__verifyUnitAnimationViewportFinal?.());
  expect(result?.enabled).toBeTruthy();
  expect(result?.fullSourceFrameForAttacks).toBeTruthy();
  expect(result?.scaleUsesUniformBounds).toBeTruthy();
  expect(result?.logicalGridClampRemoved).toBeTruthy();
  expect(result?.recognizesHpAttackState).toBeTruthy();
  expect(result?.recognizesAttackAlias).toBeTruthy();
  expect(result?.ignoresIdleFallback).toBeTruthy();
});

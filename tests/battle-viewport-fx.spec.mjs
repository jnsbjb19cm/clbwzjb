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

test('all confirmed edge-hit units use adaptive extra-wide debug frames then compact without touching runtime edges', async ({ page }) => {
  await openFixture(page);

  const results = await page.evaluate(async () => {
    const ids = [7, 23, 34, 41, 58, 62, 75, 101];
    const output = [];
    for (const id of ids) {
      const response = await fetch(`/sprites/unit_anim/${id}.json`, { cache: 'no-store' });
      if (!response.ok) {
        output.push({ id, ok: false, status: response.status });
        continue;
      }
      const meta = await response.json();
      const frames = Object.values(meta.animations ?? {}).flatMap((animation) => animation.frames ?? []);
      const margins = frames
        .filter((frame) => frame.bounds)
        .map((frame) => ({
          left: frame.bounds.left,
          top: frame.bounds.top,
          right: meta.frameW - 1 - frame.bounds.right,
          bottom: meta.frameH - 1 - frame.bounds.bottom,
        }));
      output.push({
        id,
        ok: true,
        frameW: meta.frameW,
        frameH: meta.frameH,
        compactedFrom: meta.compactedFrom ?? null,
        sheetLayout: meta.sheetLayout,
        frameCount: frames.length,
        minMargin: margins.length
          ? Math.min(...margins.flatMap((margin) => [margin.left, margin.top, margin.right, margin.bottom]))
          : -1,
      });
    }
    return output;
  });

  expect(results).toHaveLength(8);
  for (const result of results) {
    expect(result.ok, `res=${result.id}`).toBeTruthy();
    const debugFrameW = Number(result.compactedFrom?.frameW);
    expect(debugFrameW, `res=${result.id} debug source`).toBeGreaterThanOrEqual(768);
    expect(result.frameW, `res=${result.id} runtime frame`).toBeGreaterThanOrEqual(256);
    expect(result.frameW, `res=${result.id} runtime must be compacted`).toBeLessThan(debugFrameW);
    expect(result.frameH).toBe(result.frameW);
    expect(result.sheetLayout?.mode).toBe('columns');
    expect(result.frameCount).toBeGreaterThan(0);
    expect(result.minMargin, `res=${result.id} safe margin`).toBeGreaterThan(3);
  }
});

test('attack renderer recognizes hp aliases and fly-shoe first special without logical-grid clamps', async ({ page }) => {
  await openFixture(page);
  const result = await page.evaluate(() => window.__verifyUnitAnimationViewportFinal?.());
  expect(result?.enabled).toBeTruthy();
  expect(result?.fullSourceFrameForAttacks).toBeTruthy();
  expect(result?.fullSourceFrameForFirstSpecial).toBeTruthy();
  expect(result?.scaleUsesUniformBounds).toBeTruthy();
  expect(result?.logicalGridClampRemoved).toBeTruthy();
  expect(result?.recognizesHpAttackState).toBeTruthy();
  expect(result?.recognizesAttackAlias).toBeTruthy();
  expect(result?.recognizesFlyShoeFirstSpecial).toBeTruthy();
  expect(result?.ignoresIdleFallback).toBeTruthy();
});

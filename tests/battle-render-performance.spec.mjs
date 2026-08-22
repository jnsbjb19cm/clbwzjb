import { expect, test } from '@playwright/test';

async function enterBattle(page, viewport = { width: 1746, height: 864 }) {
  await page.setViewportSize(viewport);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('.bottom-nav-btn[data-route="battle"]').click();
  await expect(page.locator('.game-room.room-deck-ui-v3')).toBeVisible();
  await page.locator('#room-ready-btn').click();
  await expect(page.locator('#battle-canvas')).toBeVisible();
  await page.waitForTimeout(900);
}

test('unit/projectile/skill rendering performs zero DOM layout reads in the repeated frame path', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(async () => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    const { engine, renderer } = view;
    engine.trainingMode = true;

    const card = engine.deck[0]?.card;
    if (!card) throw new Error('missing battle deck card');
    engine.selectCard(0);
    await engine.deploy(2, 2, 0);
    const unit = engine.units.at(-1);
    const layout = renderer.computeUnitLayout(engine, unit);

    engine.projectiles = [{
      id: 990001,
      launched: true,
      owner: 'player',
      sourceRes: null,
      sourceUid: unit.uid,
      sourceCol: unit.col,
      sourceLane: unit.lane,
      startCol: unit.col,
      lane: unit.lane,
      x: unit.col + 0.5,
      y: unit.lane,
      hitCol: unit.col + 4,
      hitLane: unit.lane,
      progress: 0.12,
      arcOffset: 0,
      trajectory: 'straight',
      color: '#fff',
    }];
    engine.skillFx = [{
      kind: 'aoe_damage',
      targetLane: 2,
      targetCol: 5,
      lane: 2,
      col: 5,
      radius: 1,
      skillId: 500,
      t: 0.2,
      duration: 1.2,
      loop: false,
      fullScreen: false,
    }];
    engine.skillEffects = engine.skillFx;

    const original = Element.prototype.getBoundingClientRect;
    let reads = 0;
    Element.prototype.getBoundingClientRect = function countedLayoutRead(...args) {
      reads += 1;
      return original.apply(this, args);
    };
    try {
      for (let i = 0; i < 30; i += 1) {
        renderer.drawUnitHalo(renderer.ctx, unit, layout);
        renderer.drawUnitSprite(renderer.ctx, engine, unit, layout, { advanceClock: false });
        renderer.drawProjectiles(renderer.ctx, engine);
        renderer.drawSkillFx(renderer.ctx, engine);
      }
    } finally {
      Element.prototype.getBoundingClientRect = original;
    }
    return {
      reads,
      cachedCompensation: renderer.battleDisplayCompensation,
      unitSize: window.__verifyBattlefieldUnitSizeFinal?.(),
      runtimeCoords: window.__verifyBattlefieldRuntimeCoordinateFinal?.(),
      halo: window.__verifyBattleUnitHaloFinal?.(),
      stability: window.__verifyBattlefieldRuntimeStability20260810?.(),
    };
  });

  expect(result.reads).toBe(0);
  expect(result.cachedCompensation).toBeGreaterThan(0);
  expect(result.unitSize?.usesCachedDisplayCompensation).toBeTruthy();
  expect(result.runtimeCoords?.pureFieldMath).toBeTruthy();
  expect(result.halo?.animatedQualityLightCircle).toBeTruthy();
  expect(result.halo?.sourcePack).toBe('qualityLightCircle');
  expect(result.stability?.enabled).toBeTruthy();
  expect(result.stability?.persistentQualityHaloRemoved).toBeTruthy();
  expect(result.stability?.duplicateMushroomBubbleRemoved).toBeTruthy();
  expect(result.stability?.impactPlaybackRate).toBe(1);
  expect(result.stability?.visibleGridReinstalledLast).toBeTruthy();
});

test('freeze/poison use one tinted unit pass and persistent quality green glow is gone', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(async () => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    const { engine, renderer } = view;
    engine.trainingMode = true;

    engine.selectCard(0);
    await engine.deploy(2, 2, 0);
    engine.selectCard(0);
    await engine.deploy(3, 2, 0);
    const frozen = engine.units.at(-2);
    const poisoned = engine.units.at(-1);
    frozen.frozenUntil = engine.time + 5;
    poisoned.dots = [{ kind: 'poison', dps: 3, every: 1, until: engine.time + 5 }];

    const frozenLayout = renderer.computeUnitLayout(engine, frozen);
    const poisonedLayout = renderer.computeUnitLayout(engine, poisoned);
    const statusBefore = window.__verifyBattleStatusFxPerformanceFinal?.()?.maskCanvasAllocations ?? 0;

    renderer.drawUnitSprite(renderer.ctx, engine, frozen, frozenLayout, { advanceClock: false });
    renderer.drawStatusEffects(renderer.ctx, frozen, engine, frozenLayout);
    const frozenAudit = window.__verifyBattlefieldRuntimeStability20260810?.()?.status;

    renderer.drawUnitSprite(renderer.ctx, engine, poisoned, poisonedLayout, { advanceClock: false });
    for (let i = 0; i < 20; i += 1) {
      renderer.drawStatusEffects(renderer.ctx, poisoned, engine, poisonedLayout);
    }
    const poisonAudit = window.__verifyBattlefieldRuntimeStability20260810?.()?.status;
    const statusAfter = window.__verifyBattleStatusFxPerformanceFinal?.()?.maskCanvasAllocations ?? 0;

    const originalGradient = CanvasRenderingContext2D.prototype.createRadialGradient;
    let radialGradients = 0;
    CanvasRenderingContext2D.prototype.createRadialGradient = function countedGradient(...args) {
      radialGradients += 1;
      return originalGradient.apply(this, args);
    };
    try {
      renderer.drawUnitHalo(renderer.ctx, poisoned, poisonedLayout);
      renderer.drawDeployEffects(renderer.ctx, engine);
    } finally {
      CanvasRenderingContext2D.prototype.createRadialGradient = originalGradient;
    }

    return {
      frozenAudit,
      poisonAudit,
      statusAllocDelta: statusAfter - statusBefore,
      radialGradients,
      stability: window.__verifyBattlefieldRuntimeStability20260810?.(),
    };
  });

  expect(result.frozenAudit?.frozen).toBeTruthy();
  expect(result.frozenAudit?.singleSpritePass).toBeTruthy();
  expect(result.frozenAudit?.offscreenUnitRedraw).toBeFalsy();
  expect(result.poisonAudit?.poisoned).toBeTruthy();
  expect(result.poisonAudit?.singleSpritePass).toBeTruthy();
  expect(result.poisonAudit?.palette?.frozen?.body).toBe('#2477dc');
  expect(result.poisonAudit?.palette?.poisoned?.body).toBe('#66743a');
  expect(result.statusAllocDelta).toBe(0);
  expect(result.radialGradients).toBe(0);
  expect(result.stability?.persistentQualityHaloRemoved).toBeTruthy();
});

test('long gameplay status does not leave its cast animation on the battlefield', async ({ page }) => {
  await enterBattle(page);
  const result = await page.evaluate(() => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    const { engine } = view;
    engine.skillFx.length = 0;
    engine.skills.showEffect(503, {
      kind: 'freeze_all_enemies',
      duration: 8,
      freezeSec: 5,
      slowSec: 3,
      needsTarget: false,
    }, null);
    const fx = engine.skillFx.at(-1);
    const before = fx ? { duration: fx.duration, loop: fx.loop } : null;
    if (fx) fx.t = fx.duration + 0.05;
    engine.updateFx(0);
    return {
      before,
      remainingFx: engine.skillFx.length,
      verify: window.__verifyBattleSkillVisualLifetimeFinal?.(),
    };
  });

  expect(result.before).toBeTruthy();
  expect(result.before.loop).toBeFalsy();
  expect(result.before.duration).toBeLessThan(3);
  expect(result.remainingFx).toBe(0);
  expect(result.verify?.castVisualUsesGameplayDuration).toBeFalsy();
});

test('targeted active skill can be released by real button click then real battlefield click', async ({ page }) => {
  await enterBattle(page);

  const before = await page.evaluate(() => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    view.engine.trainingMode = false;
    view.engine.heroMp = 999;
    view.engine.heroMpMax = 999;
    view.engine.skillLoadout = [500];
    view.engine.skills.cooldowns[500] = 0;
    view.lastSkillKey = '';
    view.__stableSkillLoadoutKey = null;
    view.renderSkillPanel(view.viewRoot);
    return {
      cooldown: view.engine.skills.cooldowns[500] ?? 0,
      fx: view.engine.skillFx.length,
    };
  });

  const skillButton = page.locator('#skill-slots [data-skill-slot="0"]');
  await expect(skillButton).toBeVisible();
  await skillButton.click();

  const pending = await page.evaluate(() => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    return view.engine.skills.pendingSkillId;
  });
  expect(pending).toBe(500);

  const cell = page.locator('.place-grid-cell[data-lane="2"][data-col="5"]');
  await expect(cell).toBeVisible();
  const box = await cell.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(80);

  const after = await page.evaluate(() => {
    const view = document.querySelector('.battlefield-wrap')?.__battleView
      ?? document.querySelector('.game-container')?.__battleView;
    return {
      pending: view.engine.skills.pendingSkillId,
      cooldown: view.engine.skills.cooldowns[500] ?? 0,
      fx: view.engine.skillFx.length,
      targetError: view.engine.skillTargetError,
    };
  });

  expect(after.pending).toBeNull();
  expect(after.cooldown).toBeGreaterThan(before.cooldown);
  expect(after.fx).toBeGreaterThan(before.fx);
  expect(after.targetError).toBe('');
});

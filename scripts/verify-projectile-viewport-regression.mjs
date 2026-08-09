import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

globalThis.window = globalThis;
globalThis.Image = class {};
globalThis.fetch = async () => ({ ok: false });
globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };

const { BattleRenderer } = await import(pathToFileURL(join(ROOT, 'src/battle/BattleRenderer.js')));
const { installProjectileViewportFinal } = await import(
  pathToFileURL(join(ROOT, 'src/ui/ProjectileViewportFinal.js'))
);
const {
  ENEMY_BASE_FRAC,
  FIELD_W,
  PLAYER_BASE_FRAC,
  colFracToX,
} = await import(pathToFileURL(join(ROOT, 'src/battle/BattleConfig.js')));
installProjectileViewportFinal();

function makeCtx() {
  const arcs = [];
  return {
    arcs,
    beginPath() {},
    arc(x, y, r) { arcs.push({ x, y, r }); },
    fill() {},
    stroke() {},
    fillText() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    set fillStyle(_value) {},
    set strokeStyle(_value) {},
    set lineWidth(_value) {},
    set font(_value) {},
    set textAlign(_value) {},
    set textBaseline(_value) {},
  };
}

const ctx = makeCtx();
const renderer = new BattleRenderer({ getContext: () => ctx });
const engine = {
  time: 0,
  battleTick: 0,
  projectiles: [
    {
      launched: true,
      x: ENEMY_BASE_FRAC,
      y: 2,
      arcOffset: 0,
      sourceRes: null,
      trajectory: 'straight',
      owner: 'player',
      color: '#4ade80',
      icon: '●',
      hitCol: ENEMY_BASE_FRAC,
      startCol: 10,
      lane: 2,
      hitLane: 2,
    },
    {
      launched: true,
      x: PLAYER_BASE_FRAC,
      y: 2,
      arcOffset: 0,
      sourceRes: null,
      trajectory: 'straight',
      owner: 'enemy',
      color: '#f87171',
      icon: '●',
      hitCol: PLAYER_BASE_FRAC,
      startCol: 1,
      lane: 2,
      hitLane: 2,
    },
  ],
};

renderer.drawProjectiles(ctx, engine);
assert.equal(ctx.arcs.length, 2, '两枚基地弹道都必须进入实际渲染路径');

const expectedRightX = colFracToX(ENEMY_BASE_FRAC);
const expectedLeftX = colFracToX(PLAYER_BASE_FRAC);
assert.ok(expectedRightX > FIELD_W, '测试前置：敌方基地中心必须位于 12x5 FIELD 右侧之外');
assert.ok(expectedLeftX < 0, '测试前置：我方基地中心必须位于 12x5 FIELD 左侧之外');
assert.ok(
  Math.abs(ctx.arcs[0].x - expectedRightX) < 0.001,
  `右侧基地弹道不得 clamp 到 FIELD_W-10；expected=${expectedRightX}, actual=${ctx.arcs[0].x}`,
);
assert.ok(
  Math.abs(ctx.arcs[1].x - expectedLeftX) < 0.001,
  `左侧基地弹道必须使用真实全视口坐标；expected=${expectedLeftX}, actual=${ctx.arcs[1].x}`,
);
assert.equal(
  globalThis.__verifyProjectileViewportFinal?.().logicalGridIsNotProjectileClip,
  true,
  'full-viewport projectile patch 必须实际安装',
);

console.log('projectile viewport regression: PASS');

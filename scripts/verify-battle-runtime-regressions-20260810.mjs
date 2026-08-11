import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Projectile } from '../src/battle/Projectile.js';
import { isOverflowAnimationState } from '../src/battle/AnimationViewportPolicy.js';
import { BattleSkillSystem } from '../src/systems/BattleSkillSystem.js';
import { installBattleSkillVisualLifetimeFinal } from '../src/ui/BattleSkillVisualLifetimeFinal.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

// 0) 单位动画的 source frame 不能再按“攻击状态白名单”决定是否允许越过人物框。
// 法阵、武器、尾迹、飞行/受击/死亡等都可能超出人物 uniformBounds；任何状态都应
// 使用完整源帧，uniformBounds 只负责人物尺寸和脚点锚定。
{
  const statesThatMayOverflow = [
    'default',
    'default_100',
    'moving',
    'stun',
    'death',
    'flying',
    'toGround',
    'jump',
    'secondAttackStatus',
    'attacking',
    'attacking_100',
    'attack_60',
  ];
  for (const state of statesThatMayOverflow) {
    assert.equal(
      isOverflowAnimationState(state),
      true,
      `animation state ${state} can still be cropped by character bounds`,
    );
  }
}

// 1) PvZ-style non-homing projectiles commit their flight path at launch.
// Moving targets must not bend/rebuild the projectile route after it has left the attacker.
{
  const straight = new Projectile({
    owner: 'player',
    lane: 2,
    startCol: 2,
    hitLane: 2,
    hitCol: 8,
    damage: 10,
    trajectory: 'straight',
    delay: 0,
  });
  straight.update(0.15);
  straight.hitCol = 10;
  straight.hitLane = 3;
  for (let i = 0; i < 200 && !straight.done; i += 1) straight.update(0.025);
  assert.ok(straight.done, 'straight projectile did not complete');
  assert.ok(Math.abs(straight.x - 8) < 1e-6, `straight projectile chased moved target to x=${straight.x}`);
  assert.ok(Math.abs(straight.y - 2) < 1e-6, `straight projectile changed lane to y=${straight.y}`);

  const lob = new Projectile({
    owner: 'player',
    lane: 1,
    startCol: 2,
    hitLane: 1,
    hitCol: 8,
    damage: 10,
    trajectory: 'parabola',
    delay: 0,
  });
  lob.update(0.15);
  lob.hitCol = 5;
  lob.hitLane = 3;
  for (let i = 0; i < 200 && !lob.done; i += 1) lob.update(0.025);
  assert.ok(lob.done, 'lobbed projectile did not complete');
  assert.ok(Math.abs(lob.x - 8) < 1e-6, `lobbed projectile retargeted to x=${lob.x}`);
  assert.ok(Math.abs(lob.y - 1) < 1e-6, `lobbed projectile retargeted to y=${lob.y}`);
  assert.equal(lob.arcOffset, 0, 'lobbed projectile must land with zero height');
}

// 1b) 即使外部代码误写 hitCol，飞行中的视觉前进方向也绝不能倒退。
{
  const projectile = new Projectile({
    owner: 'player',
    lane: 2,
    startCol: 2,
    hitLane: 2,
    hitCol: 8,
    damage: 10,
    delay: 0,
  });
  projectile.update(0.5);
  const beforeRetarget = projectile.x;
  projectile.hitCol = 2.2;
  projectile.update(0.01);
  assert.ok(
    projectile.x + 1e-9 >= beforeRetarget,
    `player projectile moved backward: ${beforeRetarget} -> ${projectile.x}`,
  );

  const enemyProjectile = new Projectile({
    owner: 'enemy',
    lane: 2,
    startCol: 9,
    hitLane: 2,
    hitCol: 3,
    damage: 10,
    delay: 0,
  });
  enemyProjectile.update(0.5);
  const enemyBeforeRetarget = enemyProjectile.x;
  enemyProjectile.hitCol = 8.8;
  enemyProjectile.update(0.01);
  assert.ok(
    enemyProjectile.x - 1e-9 <= enemyBeforeRetarget,
    `enemy projectile moved backward: ${enemyBeforeRetarget} -> ${enemyProjectile.x}`,
  );
}

// 1c) 抛物线必须是“高抛”，且弧高在发射时确定，不能因目标移动而突然塌陷/抬升。
{
  const projectile = new Projectile({
    owner: 'player',
    lane: 2,
    startCol: 2,
    hitLane: 2,
    hitCol: 8,
    damage: 10,
    trajectory: 'parabola',
    delay: 0,
  });

  let maxArc = 0;
  while (!projectile.done) {
    projectile.update(0.025);
    maxArc = Math.max(maxArc, projectile.arcOffset);
  }
  assert.ok(maxArc >= 2.2, `parabola is too low: apex=${maxArc.toFixed(3)} cells`);

  const tracked = new Projectile({
    owner: 'player',
    lane: 2,
    startCol: 2,
    hitLane: 2,
    hitCol: 9,
    damage: 10,
    trajectory: 'parabola',
    delay: 0,
  });
  tracked.update(0.2);
  const launchArcHeight = tracked._arcHeight;
  tracked.hitCol = 6;
  tracked.update(0.05);
  assert.ok(Number.isFinite(launchArcHeight), 'parabola must store a launch-time arc height');
  assert.equal(tracked._arcHeight, launchArcHeight, 'retargeting must not change the stored arc height');
}

// 2) 持续状态/场地效果可以持续数秒，但“施法动画”只播放一次，不能残留循环到状态结束。
{
  globalThis.window = globalThis;
  installBattleSkillVisualLifetimeFinal();
  const pushed = [];
  const engine = {
    time: 0,
    pushSkillEffect(...args) { pushed.push(args); },
  };
  const skills = new BattleSkillSystem(engine, { getById: () => null });
  skills.showEffect(503, {
    kind: 'freeze_all_enemies',
    duration: 8,
    needsTarget: false,
  }, null);
  assert.equal(pushed.length, 1);
  const [, , , , visualDuration, loop] = pushed[0];
  assert.equal(loop, false, 'cast animation must not loop for gameplay/status duration');
  assert.ok(visualDuration < 3, `cast animation retained too long: ${visualDuration}s`);
}

// 3) 日常启动必须只启动客户端；资源烘焙应是显式准备/构建步骤，不能每次 dev:all 都重写动画。
{
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const client = String(pkg.scripts?.['dev:client'] ?? '');
  assert.ok(client, 'missing dev:client script');
  assert.ok(!/bake:anims|build:sprites|extract:sprites/.test(client), `dev:client rewrites runtime assets: ${client}`);
}

console.log('battle runtime regressions 20260811: PASS');
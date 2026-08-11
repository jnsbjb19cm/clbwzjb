import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Projectile, PROJECTILE_SPEED } from '../src/battle/Projectile.js';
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

  // 不只测手写状态名：把当前全部卡牌烘焙动画的真实 state key 都扫一遍，
  // 以后新卡/新状态一旦重新引入“只有攻击允许越界”的白名单，CI 会直接红。
  const unitAnimDir = path.join(root, 'assets', 'sprites', 'unit_anim');
  const files = fs.existsSync(unitAnimDir)
    ? fs.readdirSync(unitAnimDir).filter((name) => name.endsWith('.json'))
    : [];
  let checkedStates = 0;
  for (const file of files) {
    const meta = JSON.parse(fs.readFileSync(path.join(unitAnimDir, file), 'utf8'));
    for (const state of Object.keys(meta?.animations ?? {})) {
      checkedStates += 1;
      assert.equal(
        isOverflowAnimationState(state),
        true,
        `unit animation ${file}:${state} is not full-source-frame safe`,
      );
    }
  }
  assert.ok(checkedStates > 0, 'unit animation state audit did not inspect any baked card state');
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

// 1a) 直线弹是固定速度，不允许因快照/目标位置变化而加速、减速或反向；
// 子弹素材自身的播放时钟也必须跟随真实离膛时间推进。
{
  const projectile = new Projectile({
    owner: 'player',
    lane: 2,
    startCol: 1,
    hitLane: 2,
    hitCol: 7,
    damage: 10,
    trajectory: 'straight',
    delay: 0,
  });
  const startX = projectile.x;
  projectile.update(0.1);
  const firstStep = projectile.x - startX;
  projectile.update(0.1);
  const secondStep = projectile.x - startX - firstStep;
  assert.ok(Math.abs(firstStep - PROJECTILE_SPEED * 0.1) < 1e-9, `straight projectile speed drifted: ${firstStep}`);
  assert.ok(Math.abs(secondStep - firstStep) < 1e-9, `straight projectile step changed: ${firstStep} -> ${secondStep}`);
  assert.ok(Math.abs(projectile.flightT - 0.2) < 1e-9, `projectile sprite clock stopped: ${projectile.flightT}`);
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

// 1c) 抛物线必须是“高抛”，且弧高/重力解在发射时确定，不能因目标移动突然塌陷/抬升。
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
  assert.ok(projectile._arcVelocity > 0, 'lobbed projectile must have positive launch z velocity');
  assert.ok(projectile._arcAcceleration < 0, 'lobbed projectile must have downward constant gravity');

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
  const launchGravity = tracked._arcAcceleration;
  tracked.hitCol = 6;
  tracked.update(0.05);
  assert.ok(Number.isFinite(launchArcHeight), 'parabola must store a launch-time arc height');
  assert.equal(tracked._arcHeight, launchArcHeight, 'retargeting must not change the stored arc height');
  assert.equal(tracked._arcAcceleration, launchGravity, 'retargeting must not rebuild projectile gravity');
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

// 3) 日常启动不得无条件重烘焙全部资源，但无论用户用 `npm run dev` 还是
// `npm run dev:client`，都必须先检查关键运行时动画是否还是旧窄画布。CI/build 会重烘焙，
// 如果普通 dev 不检查，就会出现“自动测试全绿、用户本地蘑菇法阵仍然被 220px 源帧裁掉”。
{
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const dev = String(pkg.scripts?.dev ?? '');
  const client = String(pkg.scripts?.['dev:client'] ?? '');
  assert.ok(dev, 'missing dev script');
  assert.ok(client, 'missing dev:client script');
  assert.match(dev, /ensure-runtime-assets\.mjs/, `plain npm run dev can serve stale clipped animation assets: ${dev}`);
  assert.match(client, /ensure-runtime-assets\.mjs/, `dev:client can serve stale clipped animation assets: ${client}`);
  assert.ok(!/bake:anims|build:sprites|extract:sprites/.test(client), `dev:client unconditionally rewrites runtime assets: ${client}`);
}

console.log('battle runtime regressions 20260811: PASS');
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Projectile } from '../src/battle/Projectile.js';
import { BattleSkillSystem } from '../src/systems/BattleSkillSystem.js';
import { installBattleSkillVisualLifetimeFinal } from '../src/ui/BattleSkillVisualLifetimeFinal.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

// 1) 追踪移动目标时，子弹只能沿发射方向前进，目标回走不能让弹体“回弹”。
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

// 1b) 抛物线必须是“高抛”，且弧高在发射时确定，不能因目标移动而突然塌陷/抬升。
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

console.log('battle runtime regressions 20260810: PASS');

import { BattleEngine } from './BattleEngine.js';
import { Projectile } from './Projectile.js';

const PATCH_FLAG = Symbol.for('clbwzzz.mushroomProjectileFinal');
const MUSHROOM_RES = 58;
const HIT_OFFSET = 0.42;

function isMushroomVisualProjectile(projectile) {
  return Boolean(
    projectile?.visualOnly
    && Number(projectile?.sourceRes) === MUSHROOM_RES
    && projectile?._mushroomToxicVisual,
  );
}

function hitColFor(team, targetCol) {
  const col = Number(targetCol) || 0;
  return team === 'player' ? col - HIT_OFFSET : col + HIT_OFFSET;
}

export function installMushroomProjectileFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousTryMushroomAttack = BattleEngine.prototype.tryMushroomAttack;
  BattleEngine.prototype.tryMushroomAttack = function tryMushroomAttackWithToxicProjectiles(unit) {
    const targets = this.units.filter((target) => this.isValidEnemyTarget(unit, target));
    const beforeCount = this.projectiles.length;
    const result = previousTryMushroomAttack.call(this, unit);
    if (!result || Number(unit?.res) !== MUSHROOM_RES || !targets.length) return result;

    // 如果核心实现以后自己生成了同类视觉弹道，这里不重复添加。
    const coreAlreadyCreated = this.projectiles
      .slice(beforeCount)
      .some((projectile) => projectile.visualOnly && Number(projectile.sourceRes) === MUSHROOM_RES);
    if (coreAlreadyCreated) return result;

    const bubbleFx = [...(this.skillFx ?? [])]
      .reverse()
      .find((fx) => fx?.kind === 'mushroom_bubble' && Number(fx?.skillId) === MUSHROOM_RES);
    const launchDelay = Math.max(0, Number(bubbleFx?.startAt) - Number(this.time) || 0);

    for (const target of targets) {
      const hitCol = hitColFor(unit.team, target.col);
      const projectile = new Projectile({
        owner: unit.team,
        lane: unit.lane,
        startCol: unit.col,
        hitLane: target.lane,
        hitCol,
        resolveCol: hitCol,
        damage: 0,
        trajectory: 'straight',
        targetUid: target.uid,
        sourceUid: unit.uid,
        sourceRes: unit.res,
        icon: '●',
        delay: launchDelay,
        attackerCol: unit.col,
        attackerLane: unit.lane,
        visualOnly: true,
        pierce: true,
      });
      projectile._mushroomToxicVisual = true;
      this.projectiles.push(projectile);
    }
    return result;
  };

  const previousUpdateProjectiles = BattleEngine.prototype.updateProjectiles;
  BattleEngine.prototype.updateProjectiles = function updateProjectilesWithVisualImpact(dt) {
    const watched = this.projectiles.filter(isMushroomVisualProjectile);
    const result = previousUpdateProjectiles.call(this, dt);

    // Projectile.resolveProjectileHit 对 visualOnly 有意不结算伤害；但视觉弹道抵达时仍要
    // 播放 Bullet58 的 baoza 命中特效。伤害继续由蘑菇仙人原有 pendingDamageEvents
    // 在攻击出手帧统一结算，避免一枚视觉弹道再扣一次血。
    for (const projectile of watched) {
      if (!projectile.done || projectile._visualImpactSpawned) continue;
      projectile._visualImpactSpawned = true;
      const target = this.units.find(
        (candidate) => candidate.uid === projectile.targetUid
          && candidate.alive
          && candidate.team !== projectile.owner,
      );
      const lane = Number(target?.lane ?? projectile.hitLane);
      const col = Number(target?.col ?? projectile.resolveCol ?? projectile.hitCol);
      if (!Number.isFinite(lane) || !Number.isFinite(col)) continue;
      this.spawnImpactFx(lane, col, 0, projectile.sourceRes);
      const impact = this.impactFx?.at?.(-1);
      if (impact) impact._mushroomToxicVisual = true;
    }
    return result;
  };
}

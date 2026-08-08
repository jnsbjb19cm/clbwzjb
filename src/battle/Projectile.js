let pid = 0;

/** 子弹飞行速度 */
export const PROJECTILE_SPEED = 6;

export class Projectile {
  constructor({
    owner, lane, startCol, hitLane, hitCol, damage,
    trajectory = 'straight', color, targetUid = null, targetBase = null,
    sourceUid, sourceRes = null, icon = '●', resolveCol = null, delay = 0,
    attackPattern = null, attackerCol = 0, attackerLane = 0, visualOnly = false,
    pierce = false,
  }) {
    this.id = ++pid;
    this.owner = owner;
    this.lane = lane;
    this.startCol = startCol;
    this.hitLane = hitLane;
    this.hitCol = hitCol;
    this.resolveCol = resolveCol ?? hitCol;
    this.damage = damage;
    this.trajectory = trajectory;
    this.color = color ?? (owner === 'player' ? '#4ade80' : '#f87171');
    this.targetUid = targetUid;
    this.targetBase = targetBase;
    this.sourceUid = sourceUid;
    this.sourceRes = sourceRes;
    this.icon = icon;
    this.delay = Math.max(0, Number(delay) || 0);
    this.launched = this.delay <= 0;
    this.progress = 0;
    this.flightT = 0;
    this.done = false;
    this.x = startCol;
    this.y = lane;
    this.arcOffset = 0;
    this.attackPattern = attackPattern;
    this.attackerCol = attackerCol;
    this.attackerLane = attackerLane;
    this.visualOnly = visualOnly;
    this.pierce = pierce;
    this.collidedUnit = null;
  }

  update(dt) {
    if (this.done) return;
    let travelDt = dt;
    if (this.delay > 0) {
      if (travelDt <= this.delay) {
        this.delay -= travelDt;
        return;
      }
      travelDt -= this.delay;
      this.delay = 0;
      this.launched = true;
    }
    const distance = Math.max(0.001, Math.hypot(this.hitCol - this.startCol, this.hitLane - this.lane));
    this.progress = Math.min(1, this.progress + (travelDt * PROJECTILE_SPEED) / distance);
    this.x = this.startCol + (this.hitCol - this.startCol) * this.progress;
    if (this.hitLane !== this.lane) {
      const align = 0.12;
      this.y = this.progress < align
        ? this.lane + (this.hitLane - this.lane) * (this.progress / align)
        : this.hitLane;
    } else {
      this.y = this.lane;
    }
    if (this.trajectory === 'parabola') {
      const arcH = Math.min(2.4, 0.9 + Math.abs(this.hitCol - this.startCol) * 0.14);
      this.arcOffset = Math.sin(this.progress * Math.PI) * arcH;
    } else {
      this.arcOffset = 0;
    }
    if (this.progress >= 1) this.done = true;
  }
}

/* ── splash helper ── */
function splashVictims(proj, primary, engine) {
  const p = proj.attackPattern;
  const dir = proj.owner === 'player' ? 1 : -1;
  const ctr = Math.round(primary.col);
  const selfC = Math.round(proj.attackerCol);
  const selfL = proj.attackerLane;
  const es = engine.units.filter(u => u.alive && u.team !== proj.owner && !u.isLowTarget());
  const check = (u) => {
    const c = Math.round(u.col);
    const dl = Math.abs(u.lane - primary.lane);
    const dc = Math.abs(c - ctr);
    const ah = dir * (c - selfC);
    switch (p.kind) {
      case 'forward':     return u.lane === selfL && ah >= -0.15 && ah <= p.cells + 0.5;
      case 'row_splash':  return u.lane === primary.lane && dc <= p.radius;
      case 'col_splash':  return Math.abs(u.lane - primary.lane) <= p.radius && Math.abs(c - ctr) <= 0.5;
      case 'square':      return dl <= p.radius && dc <= p.radius;
      case 'square_self': return Math.abs(u.lane - selfL) <= p.radius && Math.abs(c - selfC) <= p.radius;
      case 'x':           return dl === dc && dl <= p.radius;
      case 'cross':       return (dl === 0 || dc === 0) && Math.max(dl, dc) <= p.radius;
      case 'rect':        return dl <= p.laneRadius && dir*(c-ctr) >= -p.colBack && dir*(c-ctr) <= p.colForward;
      default:            return u.uid === primary.uid;
    }
  };
  const v = es.filter(check);
  if (primary.alive && !v.some(u => u.uid === primary.uid)) v.unshift(primary);
  return v;
}

export function resolveProjectileHit(proj, engine, collisionTarget = null) {
  if (proj.visualOnly) return;
  if (proj.targetBase) {
    const dmg = engine.damageBase(proj.targetBase, proj.damage);
    const side = proj.targetBase === 'enemy' ? 'player' : 'enemy';
    engine.spawnImpactFx?.(proj.hitLane, proj.resolveCol ?? proj.hitCol, proj.damage, proj.sourceRes);
    if (dmg > 0) engine.spawnFloat(proj.hitLane, engine.getOpponentBaseEdgeCol(side), -dmg);
    return;
  }

  let primary = proj.collidedUnit
    ?? collisionTarget
    ?? engine.units.find(u => u.uid === proj.targetUid && u.alive && u.team !== proj.owner);
  if (!primary) {
    const dl = Math.round(proj.hitLane), dc = Math.round(proj.resolveCol ?? proj.hitCol);
    const v = engine.getUnitsAt(dl, dc).filter(u => u.alive && u.team !== proj.owner && !u.isLowTarget());
    if (v.length) primary = v[0];
  }

  // 正式战斗统一交给 BattleEngine 结算，保证溅射目标也经过特性、状态和死亡链路。
  if (primary && typeof engine.resolveProjectileImpact === 'function') {
    engine.spawnImpactFx?.(primary.lane, primary.col, proj.damage, proj.sourceRes);
    engine.resolveProjectileImpact(proj, primary);
    return;
  }

  // 无 BattleEngine 的兼容回退。
  if (primary && proj.attackPattern && proj.attackPattern.kind !== 'all') {
    engine.spawnImpactFx?.(primary.lane, primary.col, proj.damage, proj.sourceRes);
    for (const vic of splashVictims(proj, primary, engine)) {
      if (!vic.alive) continue;
      const a = vic.takeDamage(proj.damage, engine.time);
      if (a > 0) engine.spawnFloat(vic.lane, vic.col, -a);
      if (!vic.alive) engine.onUnitDeath(vic);
    }
    return;
  }

  if (primary) {
    engine.spawnImpactFx?.(primary.lane, primary.col, proj.damage, proj.sourceRes);
    const a = primary.takeDamage(proj.damage, engine.time);
    if (a > 0) engine.spawnFloat(primary.lane, primary.col, -a);
    if (!primary.alive) engine.onUnitDeath(primary);
    return;
  }

  const dc = Math.round(proj.resolveCol ?? proj.hitCol);
  const dl = Math.round(proj.hitLane);
  if (proj.owner === 'player' && dc >= 11) {
    engine.spawnImpactFx?.(dl, proj.resolveCol ?? proj.hitCol, proj.damage, proj.sourceRes);
    const d = engine.damageBase('enemy', proj.damage);
    if (d > 0) engine.spawnFloat(dl, engine.getOpponentBaseEdgeCol('player'), -d);
  } else if (proj.owner === 'enemy' && dc <= 0) {
    engine.spawnImpactFx?.(dl, proj.resolveCol ?? proj.hitCol, proj.damage, proj.sourceRes);
    const d = engine.damageBase('player', proj.damage);
    if (d > 0) engine.spawnFloat(dl, engine.getOpponentBaseEdgeCol('enemy'), -d);
  }
}

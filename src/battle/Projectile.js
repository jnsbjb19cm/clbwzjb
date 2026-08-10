let pid = 0;

/** 子弹飞行速度 */
export const PROJECTILE_SPEED = 6;

/**
 * 高抛弹道高度在“发射时”确定，之后即使目标移动也不重新计算。
 * 这样不会出现追踪目标时弧线突然塌陷/抬升；中程投掷至少抬高约 2.2 个格高。
 */
export function getProjectileArcHeight(startCol, hitCol) {
  const start = Number(startCol);
  const end = Number(hitCol);
  const distance = Number.isFinite(start) && Number.isFinite(end)
    ? Math.abs(end - start)
    : 0;
  return Math.min(4.2, Math.max(2.2, 1.72 + distance * 0.18));
}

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
    this.sourceCol = startCol;
    this.sourceLane = lane;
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
    this._arcHeight = trajectory === 'parabola'
      ? getProjectileArcHeight(startCol, hitCol)
      : 0;
    this.attackPattern = attackPattern;
    this.attackerCol = attackerCol;
    this.attackerLane = attackerLane;
    this.visualOnly = visualOnly;
    this.pierce = pierce;
    this.collidedUnit = null;
    this._travelledDistance = 0;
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

    const targetX = Number(this.hitCol);
    const targetY = Number(this.hitLane);
    const currentX = Number(this.x);
    const currentY = Number(this.y);
    if (![targetX, targetY, currentX, currentY].every(Number.isFinite)) {
      this.done = true;
      return;
    }

    // 追踪移动目标时必须从“当前位置”增量逼近当前目标，绝不能再次用
    // startCol + (newTarget-startCol)*oldProgress 重建位置；后者会在目标回走时
    // 把已经飞出去的子弹向后拉，产生肉眼可见的回弹。
    const ownerDir = this.owner === 'enemy' ? -1 : 1;
    const remainingForward = ownerDir * (targetX - currentX);
    if (remainingForward <= 1e-6 && Math.abs(targetY - currentY) <= 0.08) {
      // 目标已经移动到弹体身后/弹体已经到达目标前沿：在当前位置结束，
      // 命中结算仍通过 targetUid/resolveProjectileHit 找真实目标。
      this.progress = 1;
      this.done = true;
      this.arcOffset = 0;
      return;
    }

    const dx = targetX - currentX;
    const dy = targetY - currentY;
    const remaining = Math.max(0.000001, Math.hypot(dx, dy));
    const step = Math.max(0, travelDt * PROJECTILE_SPEED);
    const ratio = Math.min(1, step / remaining);
    let nextX = currentX + dx * ratio;
    let nextY = currentY + dy * ratio;

    // 水平方向永远只能沿发射方前进；跨路仍允许 y 朝当前目标路线平滑追踪。
    nextX = this.owner === 'enemy'
      ? Math.min(currentX, nextX)
      : Math.max(currentX, nextX);

    this.x = nextX;
    this.y = nextY;
    const moved = Math.hypot(this.x - currentX, this.y - currentY);
    this._travelledDistance += moved;
    const remainingAfter = Math.hypot(targetX - this.x, targetY - this.y);
    const routeNow = Math.max(0.000001, this._travelledDistance + remainingAfter);
    this.progress = Math.min(1, this._travelledDistance / routeNow);

    if (this.trajectory === 'parabola') {
      // _arcHeight 只在构造/发射时计算一次。追踪目标只改变落点，不改变弧线高度。
      if (!(this._arcHeight > 0)) {
        this._arcHeight = getProjectileArcHeight(this.startCol, targetX);
      }
      this.arcOffset = Math.sin(this.progress * Math.PI) * this._arcHeight;
    } else {
      this.arcOffset = 0;
    }

    if (ratio >= 1 || remainingAfter <= 1e-5) {
      this.x = targetX;
      this.y = targetY;
      this.progress = 1;
      this.arcOffset = 0;
      this.done = true;
    }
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

  // 正式战斗统一交给 BattleEngine 结算。impact 也由该入口统一创建，
  // 避免这里先 spawn 一次、resolveProjectileImpact 内又 spawn 一次造成重复特效和额外绘制。
  if (primary && typeof engine.resolveProjectileImpact === 'function') {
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

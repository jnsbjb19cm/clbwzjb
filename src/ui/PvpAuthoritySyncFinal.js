import { App } from './App.js';
import { BattleView } from './BattleView.js';
import { BattleUnit } from '../battle/BattleUnit.js';
import { Projectile } from '../battle/Projectile.js';
import { calculateCardStats } from '../battle/CardStatFormula.js';
import { unitAnimPlayer } from '../battle/UnitAnimPlayer.js';

const PATCH_FLAG = Symbol.for('clbwzzz.pvpAuthoritySyncFinal');
const COLS = 12;
const VISUAL_SMOOTHING = 14;
const PROJECTILE_SMOOTHING = 22;
const PROJECTILE_EXTRAPOLATE_SEC = 0.12;
const UI_SYNC_INTERVAL = 0.1;

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function isRedPerspective(view) {
  return String(view.pvp?.team || 'blue') === 'red';
}

function localTeam(view, canonicalTeam) {
  if (canonicalTeam === 'neutral') return 'neutral';
  if (!isRedPerspective(view)) return canonicalTeam;
  return canonicalTeam === 'player' ? 'enemy' : canonicalTeam === 'enemy' ? 'player' : canonicalTeam;
}

function localCol(view, canonicalCol) {
  const col = finite(canonicalCol);
  return isRedPerspective(view) ? COLS - 1 - col : col;
}

function localBase(view, canonicalBase) {
  if (!isRedPerspective(view)) return canonicalBase;
  if (canonicalBase === 'player') return 'enemy';
  if (canonicalBase === 'enemy') return 'player';
  return canonicalBase;
}

function mapAsset(view, side) {
  // 场景优先：房间 dice 随机选择（pvp.mapScene）→ 默认黄沙（PVP 轮换核心）
  const chosen = view?.pvp?.mapScene;
  const scene = chosen === 'ice' || chosen === 'grass' ? chosen : 'rock';
  const right = side === 'right';
  if (scene === 'ice') return `/battle/background/${right ? 'rightice' : 'leftice'}.png`;
  if (scene === 'grass') return `/battle/background/${right ? 'mushroomright' : 'mushroomleft'}.png`;
  return `/battle/background/${right ? 'rightrock' : 'leftrock'}.png`;
}

function ensureColumns(view) {
  const wrap = view.viewRoot?.querySelector?.('.battle-game-wrap');
  if (!wrap) return;
  wrap.querySelectorAll('[data-pvp-authority-column]').forEach((node) => node.remove());

  for (const side of ['left', 'right']) {
    const column = document.createElement('div');
    column.className = `pvp-authority-column ${side}`;
    column.dataset.pvpAuthorityColumn = side;
    column.setAttribute('aria-hidden', 'true');
    column.style.backgroundImage = `url('${mapAsset(view, side)}')`;
    wrap.prepend(column);
  }
}

function removeColumns(view) {
  view.viewRoot?.querySelectorAll?.('[data-pvp-authority-column]')?.forEach((node) => node.remove());
}

function ensureStatus(view, text = '正在同步服务器战场…') {
  const page = view.viewRoot?.querySelector?.('.battle-page');
  if (!page) return null;
  let status = page.querySelector('.pvp-authority-status');
  if (!status) {
    status = document.createElement('div');
    status.className = 'pvp-authority-status';
    page.append(status);
  }
  status.textContent = text;
  return status;
}

function setStatus(view, text, synced = false) {
  const status = ensureStatus(view, text);
  status?.classList.toggle('synced', synced);
}

function updateUnitFromSnapshot(view, unit, data, immediate) {
  const engine = view.engine;
  const targetCol = localCol(view, data.col);
  const targetLane = finite(data.lane);

  unit._prevRenderX = unit.col;
  unit.team = localTeam(view, data.team);
  unit.hp = finite(data.hp, unit.hp);
  unit.maxHp = Math.max(1, finite(data.maxHp, unit.maxHp));
  unit.atk = finite(data.atk, unit.atk);
  const state = data.animState || data.state || 'default';
  const alive = data.alive !== false && state !== 'death';
  unit.craftQuality = Math.max(
    1,
    Math.min(5, Math.round(finite(data.craftQuality, unit.craftQuality || 1))),
  );
  unit.strengthLv = Math.max(0, Math.round(finite(data.strengthLv, unit.strengthLv || 0)));
  unit.star = unit.strengthLv;
  // 状态时间按快照战斗时间(t)基准对齐；与本地值取 max（保留本地引擎减速/冰冻）
  const snapshot = view.__pvpLatestSnapshot;
  const timeOffset = Number(engine.time) - Number(snapshot?.t || engine.time);
  unit.slowedUntil = Math.max(Number(unit.slowedUntil || 0), Math.max(0, finite(data.slowedUntil) + timeOffset));
  unit.frozenUntil = Math.max(Number(unit.frozenUntil || 0), Math.max(0, finite(data.frozenUntil) + timeOffset));
  unit.stunnedUntil = Math.max(Number(unit.stunnedUntil || 0), Math.max(0, finite(data.stunnedUntil) + timeOffset));
  unit.dots = (Array.isArray(data.dots) ? data.dots : []).map((dot) => ({
    kind: String(dot?.kind ?? ''),
    dps: finite(dot?.dps),
    every: finite(dot?.every, 1),
    until: finite(dot?.until),
  }));
  unit.alive = alive;
  if (!alive) {
    unit._deathAnimStartedAt = finite(data.deathStartedAt, engine.time);
    unit._deathUntil = Math.max(
      engine.time + 0.02,
      finite(data.deathUntil, engine.time + 0.02),
    );
  } else {
    unit._deathAnimStartedAt = undefined;
    unit._deathUntil = undefined;
  }
  unit.pvpRemote = true;
  unit.pvpNeutral = data.neutral === true || data.team === 'neutral';
  unit.__authorityUid = data.uid;
  unit.__authorityTargetCol = targetCol;
  unit.__authorityTargetLane = targetLane;

  if (immediate || Math.abs(unit.col - targetCol) > 2.5) {
    unit.col = targetCol;
    unit.lane = targetLane;
  }
  unit.renderX = unit.col;
  unit.renderY = unit.lane;

  unit.attackingBase = Boolean(data.attackingBase);
  if (state === 'attacking') unit._attackAnimUntil = Math.max(unit._attackAnimUntil ?? 0, engine.time + 0.22);
  if (state === 'jump') unit._jumpUntil = Math.max(unit._jumpUntil ?? 0, engine.time + 0.22);
  unit.stunnedUntil = state === 'stun' ? Math.max(unit.stunnedUntil ?? 0, engine.time + 0.2) : unit.stunnedUntil;
  unit.frozenUntil = state === 'frozen' ? Math.max(unit.frozenUntil ?? 0, engine.time + 0.2) : unit.frozenUntil;
}

function buildOrUpdateProjectile(view, existing, data, immediate, snapshotDt) {
  const owner = localTeam(view, data.owner);
  const startCol = localCol(view, data.startCol);
  const hitCol = localCol(view, data.hitCol);
  const resolveCol = localCol(view, data.resolveCol ?? data.hitCol);
  const attackerCol = localCol(view, data.attackerCol ?? data.startCol);
  const targetX = localCol(view, data.x ?? data.startCol);
  const targetY = finite(data.y, data.lane);

  const projectile = existing ?? new Projectile({
    owner,
    lane: finite(data.lane),
    startCol,
    hitLane: finite(data.hitLane, data.lane),
    hitCol,
    resolveCol,
    damage: finite(data.damage),
    trajectory: data.trajectory,
    color: data.color,
    targetUid: data.targetUid,
    targetBase: localBase(view, data.targetBase),
    sourceUid: data.sourceUid,
    sourceRes: data.sourceRes,
    icon: data.icon,
    attackPattern: data.attackPattern,
    attackerCol,
    attackerLane: finite(data.attackerLane, data.lane),
    visualOnly: Boolean(data.visualOnly),
    pierce: Boolean(data.pierce),
  });

  const oldTargetX = finite(projectile.__authorityTargetX, targetX);
  const oldTargetY = finite(projectile.__authorityTargetY, targetY);
  const dt = Math.max(0.001, finite(snapshotDt, 0.05));
  const canBootstrapLaunchVelocity = !existing
    && data.launched !== false
    && (data.trajectory === 'straight' || data.trajectory === 'parabola');
  projectile.__authorityVx = existing
    ? (targetX - oldTargetX) / dt
    : (canBootstrapLaunchVelocity ? finite(projectile._flightVx) : 0);
  projectile.__authorityVy = existing
    ? (targetY - oldTargetY) / dt
    : (canBootstrapLaunchVelocity ? finite(projectile._flightVy) : 0);
  projectile.__authorityReceivedAt = performance.now();

  projectile.id = data.id;
  projectile.owner = owner;
  projectile.lane = finite(data.lane);
  projectile.startCol = startCol;
  projectile.hitLane = finite(data.hitLane, data.lane);
  projectile.hitCol = hitCol;
  projectile.resolveCol = resolveCol;
  projectile.targetBase = localBase(view, data.targetBase);
  projectile.attackerCol = attackerCol;
  projectile.attackerLane = finite(data.attackerLane, data.lane);
  projectile.progress = finite(data.progress);
  projectile.flightT = finite(data.flightT);
  projectile.arcOffset = finite(data.arcOffset);
  projectile.launched = data.launched !== false;
  projectile.done = false;
  projectile.__authorityTargetX = targetX;
  projectile.__authorityTargetY = targetY;
  if (immediate || !existing) {
    projectile.x = targetX;
    projectile.y = targetY;
  }
  return projectile;
}

function applySnapshot(view, snapshot, { force = false } = {}) {
  if (!view.engine || !snapshot) return;
  const seq = Number(snapshot.seq) || 0;
  if (!force && seq && seq <= (view.__pvpAuthoritySeq || 0)) return;
  view.__pvpAuthoritySeq = Math.max(view.__pvpAuthoritySeq || 0, seq);
  view.__pvpLatestSnapshot = snapshot;

  const engine = view.engine;
  const previousSnapshotTime = finite(view.__pvpAuthoritySnapshotTime, finite(snapshot.t));
  const nextSnapshotTime = finite(snapshot.t, previousSnapshotTime);
  const snapshotDt = Math.max(0.001, nextSnapshotTime - previousSnapshotTime || 0.05);
  view.__pvpAuthoritySnapshotTime = nextSnapshotTime;
  const firstSnapshot = !view.__pvpHasAuthoritySnapshot;
  view.__pvpHasAuthoritySnapshot = true;
  // 快照切换引擎时间时，把本地引擎设置的状态时间(减速/冰冻/眩晕)按偏移平移，
  // 否则本地减速(本地时间基准)会被快照时间覆盖后立刻失效 → PVP 减速特效不显示。
  const previousEngineTime = engine.time;
  const timeShift = nextSnapshotTime - previousEngineTime;
  if (firstSnapshot || Math.abs(timeShift) > 0.0001) {
    for (const unit of engine.units ?? []) {
      if (unit.slowedUntil && unit.slowedUntil > previousEngineTime) unit.slowedUntil += timeShift;
      if (unit.frozenUntil && unit.frozenUntil > previousEngineTime) unit.frozenUntil += timeShift;
      if (unit.stunnedUntil && unit.stunnedUntil > previousEngineTime) unit.stunnedUntil += timeShift;
      if (Array.isArray(unit.dots)) {
        for (const dot of unit.dots) {
          if (dot.until && dot.until > previousEngineTime) dot.until += timeShift;
        }
      }
    }
  }
  engine.time = nextSnapshotTime;

  const existingUnits = new Map((engine.units ?? []).map((unit) => [Number(unit.__authorityUid ?? unit.uid), unit]));
  const units = [];
  const incomingUnitIds = new Set();
  for (const data of snapshot.units ?? []) {
    const card = view.db?.getById?.(data.cardId);
    if (!card) continue;
    let unit = existingUnits.get(Number(data.uid));
    if (!unit || Number(unit.cardId) !== Number(data.cardId)) {
      unit = new BattleUnit({
        card,
        lane: finite(data.lane),
        col: localCol(view, data.col),
        team: localTeam(view, data.team),
        instance: {
          craftQuality: data.craftQuality,
          strengthLv: data.strengthLv,
          star: data.strengthLv,
        },
      });
      unit.uid = Number(data.uid);
    }
    updateUnitFromSnapshot(view, unit, data, firstSnapshot || force);
    units.push(unit);
    incomingUnitIds.add(Number(data.uid));
    view.renderer?.requestSprite?.(card.spriteRes);
    view.renderer?.requestBullet?.(card.spriteRes);
  }
  // A death packet can be lost between two snapshots. Never let a unit simply
  // disappear: synthesize the death window locally and retain explicit dead
  // units until their animation has completed.
  for (const [uid, unit] of existingUnits) {
    if (incomingUnitIds.has(uid)) continue;
    if (unit.alive !== false) {
      unit.alive = false;
      unit.hp = 0;
      unitAnimPlayer.markDeath(unit, engine);
    }
    if (finite(unit._deathUntil) > engine.time) units.push(unit);
  }
  engine.units = units;
  engine.lootDrops = (snapshot.lootDrops ?? engine.lootDrops ?? []).map((drop) => ({
    ...drop,
    lane: finite(drop.lane),
    col: localCol(view, drop.col),
    createdAt: finite(drop.createdAt),
  }));

  const existingProjectiles = new Map((engine.projectiles ?? []).map((item) => [Number(item.id), item]));
  engine.projectiles = (snapshot.projectiles ?? []).map((data) =>
    buildOrUpdateProjectile(
      view,
      existingProjectiles.get(Number(data.id)),
      data,
      firstSnapshot || force,
      snapshotDt,
    ));

  const ownTeam = String(view.pvp?.team || 'blue');
  const enemyTeam = ownTeam === 'red' ? 'blue' : 'red';
  engine.heroHp = finite(snapshot.heroHp?.[ownTeam], engine.heroHp);
  engine.enemyHeroHp = finite(snapshot.heroHp?.[enemyTeam], engine.enemyHeroHp);
  engine.heroMaxHp = Math.max(1, finite(snapshot.heroMaxHp?.[ownTeam], engine.heroMaxHp));
  engine.enemyHeroMaxHp = Math.max(1, finite(snapshot.heroMaxHp?.[enemyTeam], engine.enemyHeroMaxHp));

  const energy = finite(snapshot.energy?.[ownTeam], engine.sunlight);
  engine.sunlight = energy;
  engine.food = energy;

  engine.status = snapshot.status === 'finished'
    ? (snapshot.winner === ownTeam ? 'win' : 'lose')
    : 'playing';
  engine.waveNumber = 0;
  engine.totalWaves = 0;

  // 权威快照只替换权威状态，不能抹掉客户端尚未播放完的视觉反馈。
  // floats/deploy/impact/bump 由各自真实时间生命周期自行清理。
  engine.floats ??= [];
  engine.deployEffects ??= [];
  engine.impactFx ??= [];
  engine.bumpFx ??= [];

  view.lastHandKey = '';
  view.lastInfoKey = '';
  view.lastSkillKey = '';
  setStatus(view, `服务器同步 · ${snapshot.t?.toFixed?.(1) ?? snapshot.t ?? 0}s`, true);
}

function advanceAuthorityVisuals(view, dt) {
  const amount = Math.min(1, Math.max(0, dt) * VISUAL_SMOOTHING);
  for (const unit of view.engine?.units ?? []) {
    unit._prevRenderX = unit.col;
    if (Number.isFinite(unit.__authorityTargetCol)) unit.col += (unit.__authorityTargetCol - unit.col) * amount;
    if (Number.isFinite(unit.__authorityTargetLane)) unit.lane += (unit.__authorityTargetLane - unit.lane) * amount;
    unit.renderX = unit.col;
    unit.renderY = unit.lane;
  }

  const projectileAmount = Math.min(1, Math.max(0, dt) * PROJECTILE_SMOOTHING);
  const now = performance.now();
  for (const projectile of view.engine?.projectiles ?? []) {
    const age = Math.min(
      PROJECTILE_EXTRAPOLATE_SEC,
      Math.max(0, (now - finite(projectile.__authorityReceivedAt, now)) / 1000),
    );
    let targetX = finite(projectile.__authorityTargetX, projectile.x)
      + finite(projectile.__authorityVx) * age;
    let targetY = finite(projectile.__authorityTargetY, projectile.y)
      + finite(projectile.__authorityVy) * age;

    // 视觉外推不能越过服务器给出的实际命中点。
    const endX = finite(projectile.hitCol, targetX);
    const vx = finite(projectile.__authorityVx);
    if (vx > 0) targetX = Math.min(targetX, endX);
    else if (vx < 0) targetX = Math.max(targetX, endX);
    targetY = Math.max(-0.5, Math.min(4.5, targetY));

    projectile.x += (targetX - projectile.x) * projectileAmount;
    projectile.y += (targetY - projectile.y) * projectileAmount;
  }
}

function syncAuthorityUi(view) {
  if (!view.viewRoot) return;
  view.renderHand(view.viewRoot);
  view.syncCooldownOverlay(view.viewRoot);
  view.renderCardInfo(view.viewRoot);
  view.syncHud(view.viewRoot);
  view.syncPlaceGridOverlay(view.viewRoot);
}

function authorityOutroRemaining(view) {
  const engine = view.engine;
  if (!engine) return 0;
  let remaining = 0;
  for (const unit of engine.units ?? []) {
    if (unit.alive === false) {
      remaining = Math.max(remaining, finite(unit._deathUntil) - engine.time);
    }
  }
  for (const fx of engine.skillFx ?? engine.skillEffects ?? []) {
    remaining = Math.max(remaining, finite(fx.duration) - finite(fx.t));
  }
  return Math.max(0, remaining);
}

function scheduleAuthorityResultOverlay(view) {
  clearTimeout(view.__pvpAuthorityResultTimer);
  const show = () => {
    syncAuthorityUi(view);
    view.updateResultOverlay?.(view.viewRoot);
  };
  const delayMs = Math.ceil(authorityOutroRemaining(view) * 1000);
  if (delayMs <= 0) queueMicrotask(show);
  else view.__pvpAuthorityResultTimer = setTimeout(show, delayMs);
}

function startAuthorityLoop(view) {
  view.stopLoop();
  view.lastTs = performance.now();
  view.__authorityUiElapsed = 0;

  const tick = (timestamp) => {
    if (!view.__pvpAuthorityActive || !view.engine || !view.renderer) {
      view.raf = null;
      return;
    }
    const dt = Math.min(0.05, Math.max(0, (timestamp - view.lastTs) / 1000));
    view.lastTs = timestamp;
    view.engine.time += dt;
    advanceAuthorityVisuals(view, dt);
    view.engine.cooldowns = (view.engine.cooldowns ?? []).map((cooldown) => Math.max(0, cooldown - dt));
    view.renderer.draw(view.engine);

    view.__authorityUiElapsed += dt;
    if (view.__authorityUiElapsed >= UI_SYNC_INTERVAL) {
      view.__authorityUiElapsed = 0;
      syncAuthorityUi(view);
    }

    if (view.engine.status === 'playing' || authorityOutroRemaining(view) > 0) {
      view.raf = requestAnimationFrame(tick);
    } else {
      view.raf = null;
    }
  };

  view.raf = requestAnimationFrame(tick);
}

function catchUpAuthorityPresentation(view, elapsedSeconds) {
  const elapsed = Math.max(0, finite(elapsedSeconds));
  if (!view.engine || elapsed <= 0) return;

  view.engine.cooldowns = (view.engine.cooldowns ?? [])
    .map((cooldown) => Math.max(0, finite(cooldown) - elapsed));
  view.engine.updateFloats?.(elapsed);
  view.engine.updateDeployEffects?.(elapsed);
  view.engine.updateFx?.(elapsed);

  // The renderer owns the normal-frame visual clock. Reset it after the explicit
  // wall-clock catch-up so the first resumed draw cannot age the queues twice.
  if (view.renderer) view.renderer.__pvpVisualClockMs = performance.now();
}

function installVisibilityRecovery(view) {
  if (view.__pvpVisibilityHandler) document.removeEventListener('visibilitychange', view.__pvpVisibilityHandler);
  view.__pvpVisibilityHandler = () => {
    view.lastTs = performance.now();
    if (view.__pvpLatestSnapshot) applySnapshot(view, view.__pvpLatestSnapshot, { force: true });
    if (document.hidden) {
      view.__pvpHiddenWallClockMs = Date.now();
      return;
    }

    const hiddenAt = finite(view.__pvpHiddenWallClockMs, Date.now());
    view.__pvpHiddenWallClockMs = null;
    catchUpAuthorityPresentation(view, (Date.now() - hiddenAt) / 1000);
    view.fitBattleScale?.(view.viewRoot);
    requestAnimationFrame(() => view.fitBattleScale?.(view.viewRoot));
    if (!view.raf && (view.engine?.status === 'playing' || authorityOutroRemaining(view) > 0)) {
      startAuthorityLoop(view);
    }
  };
  document.addEventListener('visibilitychange', view.__pvpVisibilityHandler);
}

async function joinAuthority(view) {
  if (!view.pvpSocket?.emitAck) {
    setStatus(view, '当前为本地测试模式');
    return;
  }
  try {
    const response = await view.pvpSocket.emitAck('pvp:authority:join', { roomId: view.pvp?.roomId });
    if (response?.team) view.pvp.team = response.team;
    if (response?.snapshot) applySnapshot(view, response.snapshot, { force: true });
  } catch (error) {
    setStatus(view, `服务器同步失败：${error.message}`);
  }
}

function installAuthorityForView(view) {
  if (!view.pvp || view.__pvpAuthorityInstalled) return;
  view.__pvpAuthorityInstalled = true;
  view.__pvpAuthorityActive = true;
  view.pvpUnsub?.();
  view.pvpUnsub = null;

  ensureColumns(view);
  ensureStatus(view);
  view.viewRoot?.querySelector?.('#settings-restart')?.remove?.();
  view.viewRoot?.querySelector?.('#result-retry')?.remove?.();
  view.viewRoot?.querySelector?.('#result-next')?.remove?.();

  if (view.pvpSocket?.on) {
    view.__pvpAuthoritySnapshotUnsub = view.pvpSocket.on('pvp:authority:snapshot', (snapshot) => applySnapshot(view, snapshot));
    view.__pvpAuthorityFinishedUnsub = view.pvpSocket.on('pvp:authority:finished', (snapshot) => {
      applySnapshot(view, snapshot, { force: true });
      scheduleAuthorityResultOverlay(view);
    });
  }

  installVisibilityRecovery(view);
  startAuthorityLoop(view);
  view.fitBattleScale?.(view.viewRoot);
  requestAnimationFrame(() => {
    view.fitBattleScale?.(view.viewRoot);
    ensureColumns(view);
  });
  void joinAuthority(view);
}

function cleanupAuthority(view) {
  view.__pvpAuthorityActive = false;
  clearTimeout(view.__pvpAuthorityResultTimer);
  view.__pvpAuthorityResultTimer = null;
  view.__pvpHiddenWallClockMs = null;
  view.__pvpAuthoritySnapshotUnsub?.();
  view.__pvpAuthorityFinishedUnsub?.();
  view.__pvpAuthoritySnapshotUnsub = null;
  view.__pvpAuthorityFinishedUnsub = null;
  if (view.__pvpVisibilityHandler) {
    document.removeEventListener('visibilitychange', view.__pvpVisibilityHandler);
    view.__pvpVisibilityHandler = null;
  }
  removeColumns(view);
}

export function installPvpAuthoritySyncFinal() {
  if (globalThis[PATCH_FLAG]) return;
  globalThis[PATCH_FLAG] = true;

  const previousNavigate = App.prototype.navigate;
  App.prototype.navigate = function navigateWithSharedHeroSkills(...args) {
    globalThis.__clbwzHeroSkills = this.heroSkills;
    return previousNavigate.apply(this, args);
  };

  const previousEnterBattle = BattleView.prototype.enterBattle;
  BattleView.prototype.enterBattle = function enterBattleWithPvpSkills(...args) {
    if (this.pvp && !this.heroSkills) this.heroSkills = globalThis.__clbwzHeroSkills ?? null;
    return previousEnterBattle.apply(this, args);
  };

  const previousRenderBattle = BattleView.prototype.renderBattle;
  BattleView.prototype.renderBattle = async function renderAuthoritativePvp(root) {
    const result = await previousRenderBattle.call(this, root);
    if (this.pvp) installAuthorityForView(this);
    return result;
  };

  const previousCanDragCard = BattleView.prototype.canDragCard;
  BattleView.prototype.canDragCard = function canDragAuthorityCard(handIndex) {
    if (!this.pvp || !this.__pvpAuthorityActive) return previousCanDragCard.call(this, handIndex);
    const entry = this.engine?.deck?.[handIndex];
    const card = entry?.card;
    if (!card) return false;
    const cost = Math.max(1, Math.round(finite(card.costA ?? card.cost_a ?? card.cost, 1)));
    return this.engine.status === 'playing'
      && finite(this.engine.sunlight) >= cost
      && finite(this.engine.cooldowns?.[handIndex]) <= 0
      && !this.__pvpDeployPending;
  };

  const previousTryDeployAt = BattleView.prototype.tryDeployAt;
  BattleView.prototype.tryDeployAt = async function deployThroughAuthority(root, lane, col, handIndex = this.engine?.selectedHandIndex) {
    if (!this.pvp || !this.__pvpAuthorityActive || !this.pvpSocket?.emitAck) {
      return previousTryDeployAt.call(this, root, lane, col, handIndex);
    }
    if (this.__pvpDeployPending || !Number.isInteger(handIndex) || handIndex < 0) return false;
    const entry = this.engine?.deck?.[handIndex];
    if (!entry?.card) return false;

    this.__pvpDeployPending = true;
    try {
      const canonicalCol = isRedPerspective(this) ? COLS - 1 - Number(col) : Number(col);
      const response = await this.pvpSocket.emitAck('pvp:authority:deploy', {
        cardId: entry.card.id,
        lane: Number(lane),
        col: canonicalCol,
      });
      if (response?.snapshot) applySnapshot(this, response.snapshot, { force: true });
      const stats = calculateCardStats(
        entry.card,
        entry.instance?.craftQuality ?? 1,
        entry.instance?.star ?? entry.instance?.strengthLv ?? 0,
        entry.instance?.attributeRoll ?? null,
      );
      this.engine.cooldowns[handIndex] = Math.max(0, finite(stats.cd));
      this.engine.cancelPlacing();
      this.renderer?.setHover?.(-1, -1);
      this.renderer?.requestSprite?.(entry.card.spriteRes);
      this.renderer?.requestBullet?.(entry.card.spriteRes);
      this.lastHandKey = '';
      this.lastInfoKey = '';
      return true;
    } catch (error) {
      this.engine.lastDeployError = error.message || '服务器拒绝放置';
      this.lastInfoKey = '';
      this.renderCardInfo(root);
      return false;
    } finally {
      this.__pvpDeployPending = false;
    }
  };

  const previousRestartBattle = BattleView.prototype.restartBattle;
  BattleView.prototype.restartBattle = async function restartAuthorityBattle(...args) {
    if (!this.pvp || !this.__pvpAuthorityActive) return previousRestartBattle.apply(this, args);
    await joinAuthority(this);
    return undefined;
  };

  const previousDestroy = BattleView.prototype.destroy;
  BattleView.prototype.destroy = function destroyPvpAuthority() {
    cleanupAuthority(this);
    return previousDestroy.call(this);
  };

  window.__verifyPvpAuthoritySyncFinal = () => {
    const battle = document.querySelector('.pvp-wilderness-battle');
    const wrap = battle?.querySelector('.battle-game-wrap');
    const rect = wrap?.getBoundingClientRect();
    return {
      enabled: true,
      active: Boolean(battle),
      authoritative: Boolean(document.querySelector('.pvp-authority-status')),
      viewport: { width: window.innerWidth, height: window.innerHeight },
      battleRect: rect ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : null,
      columns: document.querySelectorAll('[data-pvp-authority-column]').length,
      projectileExtrapolateSec: PROJECTILE_EXTRAPOLATE_SEC,
      uiSyncInterval: UI_SYNC_INTERVAL,
      preservesVisualQueues: true,
    };
  };
}

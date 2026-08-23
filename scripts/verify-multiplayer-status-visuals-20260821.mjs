import assert from 'node:assert/strict';

const cdpBase = process.env.CLBWZ_CDP_URL ?? 'http://127.0.0.1:9239';
const appUrl = process.env.CLBWZ_APP_URL ?? 'http://127.0.0.1:4173';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function pageTarget() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const targets = await fetch(`${cdpBase}/json/list`).then((response) => response.json());
      const page = targets.find((target) => target.type === 'page');
      if (page?.webSocketDebuggerUrl) return page;
    } catch {
      // Browser may still be starting.
    }
    await delay(100);
  }
  throw new Error('CDP page target unavailable');
}

const target = await pageTarget();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});

let commandId = 0;
const pending = new Map();
const events = new Map();
socket.addEventListener('message', (event) => {
  const message = JSON.parse(String(event.data));
  if (message.id) {
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    if (message.error) waiter.reject(new Error(message.error.message));
    else waiter.resolve(message.result);
    return;
  }
  for (const resolve of events.get(message.method) ?? []) resolve(message.params);
  events.delete(message.method);
});

function command(method, params = {}) {
  const id = ++commandId;
  socket.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

function nextEvent(method) {
  return new Promise((resolve) => {
    const list = events.get(method) ?? [];
    list.push(resolve);
    events.set(method, list);
  });
}

async function evaluate(expression) {
  const result = await command('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(
      result.exceptionDetails.exception?.description
        || result.exceptionDetails.text
        || 'browser evaluation failed',
    );
  }
  return result.result.value;
}

async function waitFor(expression, label, timeoutMs = 10000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await evaluate(`Boolean(${expression})`)) return;
    await delay(50);
  }
  throw new Error(`timeout: ${label}`);
}

await command('Runtime.enable');
await command('Page.enable');
await command('Emulation.setDeviceMetricsOverride', {
  width: 1440,
  height: 900,
  deviceScaleFactor: 1,
  mobile: false,
});
const loaded = nextEvent('Page.loadEventFired');
await command('Page.navigate', { url: appUrl });
await loaded;

async function probeMode({ mode, fixtureHook, battleName, socketName }) {
  await waitFor(`window.${fixtureHook}`, `${mode} fixture hook`);
  await evaluate(`window.${fixtureHook}()`);
  await waitFor(`window.${battleName}?.engine`, `${mode} battle`);

  const active = await evaluate(`(async () => {
    const view = window.${battleName};
    const fixtureSocket = window.${socketName};
    if (${JSON.stringify(mode)} === 'boss') fixtureSocket.spawnMinion(28, 2, 10);
    else fixtureSocket.emitFixture('pvp:deploy', { team: 'blue', cardId: 28, lane: 2, col: 2 });
    await new Promise((resolve) => setTimeout(resolve, 100));

    const snapshot = fixtureSocket.getSnapshot();
    snapshot.seq += 1000;
    const data = [...snapshot.units].reverse().find((unit) => Number(unit.cardId) === 28);
    data.craftQuality = 5;
    data.strengthLv = 4;
    data.slowedUntil = Number(snapshot.t) + 8;
    data.frozenUntil = 0;
    data.stunnedUntil = 0;
    data.dots = [{ kind: 'poison', dps: 1, every: 1, until: Number(snapshot.t) + 8 }];
    data.alive = true;
    data.state = 'default';
    data.animState = 'default';
    fixtureSocket.emitFixture('pvp:authority:snapshot', snapshot);
    await new Promise((resolve) => setTimeout(resolve, 140));

    const unit = view.engine.units.find((candidate) => Number(candidate.uid) === Number(data.uid));
    await view.renderer.preloadForEngine(view.engine);
    const layout = view.renderer.computeUnitLayout(view.engine, unit);
    view.renderer.drawUnitHalo(view.renderer.ctx, unit, layout);
    view.renderer.drawStatusEffects(view.renderer.ctx, unit, view.engine, layout);
    const halo = [...(view.renderer._unitHaloAudit ?? [])]
      .reverse()
      .find((entry) => Number(entry.uid) === Number(unit.uid));
    const status = view.renderer._statusFxAudit;
    return {
      uid: unit.uid,
      quality: unit.craftQuality,
      strength: unit.strengthLv,
      slowed: unit.slowedUntil > view.engine.time,
      halo,
      qualityPack: {
        cached: view.renderer.fxPacks?.has?.('qualityLightCircle'),
        ready: Boolean(view.renderer.fxPacks?.get?.('qualityLightCircle')),
        loading: view.renderer.fxLoading?.has?.('qualityLightCircle'),
      },
      status,
      layout: { footY: layout.footY, isDying: layout.isDying },
    };
  })()`);

  assert.equal(active.quality, 5, `${mode}: authoritative quality was lost`);
  assert.equal(active.strength, 4, `${mode}: authoritative strength was lost`);
  assert.equal(active.slowed, true, `${mode}: authoritative slow was lost`);
  assert.equal(active.halo?.quality, 5, `${mode}: quality pedestal did not render`);
  assert.ok(active.halo?.pedestalLayers >= 3, `${mode}: quality pedestal layers are missing`);
  assert.equal(
    active.halo?.animatedQualityLightCircle,
    true,
    `${mode}: original quality animation did not render (${JSON.stringify(active.qualityPack)})`,
  );
  assert.equal(active.halo?.sourcePack, 'qualityLightCircle', `${mode}: quality pedestal used a substitute asset`);
  assert.ok(active.halo?.centerY < active.halo?.footY, `${mode}: quality pedestal is below the unit row`);
  assert.equal(active.status?.slowed, true, `${mode}: slow accent did not render`);
  assert.equal(active.status?.poisoned, true, `${mode}: poison accent did not render`);
  assert.ok(active.status?.dotKinds?.includes('poison'), `${mode}: authoritative poison DOT was lost`);
  assert.equal(active.status?.palette?.slowed?.tint, '#4d9fd1', `${mode}: slow incorrectly used a purple tint`);
  assert.equal(active.status?.palette?.poisoned?.tint, '#5f7d2b', `${mode}: poison palette is incorrect`);

  const missingDeath = await evaluate(`(async () => {
    const view = window.${battleName};
    const fixtureSocket = window.${socketName};
    const snapshot = fixtureSocket.getSnapshot();
    snapshot.seq += 1500;
    const data = [...snapshot.units].reverse().find((unit) => Number(unit.cardId) === 28);
    snapshot.units = snapshot.units.filter((unit) => Number(unit.uid) !== Number(data.uid));
    fixtureSocket.emitFixture('pvp:authority:snapshot', snapshot);
    await new Promise((resolve) => setTimeout(resolve, 120));
    const unit = view.engine.units.find((candidate) => Number(candidate.uid) === Number(data.uid));
    const layout = unit ? view.renderer.computeUnitLayout(view.engine, unit) : null;
    return {
      retained: Boolean(unit),
      alive: unit?.alive,
      deathUntil: unit?._deathUntil,
      engineTime: view.engine.time,
      layoutDying: layout?.isDying,
    };
  })()`);
  assert.equal(missingDeath.retained, true, `${mode}: a missed death packet made the unit disappear`);
  assert.equal(missingDeath.alive, false, `${mode}: a missing unit did not synthesize death`);
  assert.equal(missingDeath.layoutDying, true, `${mode}: synthesized death did not enter the renderer`);
  assert.ok(missingDeath.deathUntil > missingDeath.engineTime, `${mode}: synthesized death window expired immediately`);

  const dying = await evaluate(`(async () => {
    const view = window.${battleName};
    const fixtureSocket = window.${socketName};
    const snapshot = fixtureSocket.getSnapshot();
    snapshot.seq += 2000;
    const data = [...snapshot.units].reverse().find((unit) => Number(unit.cardId) === 28);
    data.craftQuality = 5;
    data.strengthLv = 4;
    data.hp = 0;
    data.alive = false;
    data.state = 'death';
    data.animState = 'death';
    data.deathStartedAt = Number(snapshot.t);
    data.deathUntil = Number(snapshot.t) + 1.4;
    fixtureSocket.emitFixture('pvp:authority:snapshot', snapshot);
    await new Promise((resolve) => setTimeout(resolve, 160));
    const unit = view.engine.units.find((candidate) => Number(candidate.uid) === Number(data.uid));
    view.renderer.draw(view.engine);
    const layout = view.renderer.computeUnitLayout(view.engine, unit);
    // Draw the dying unit once in isolation so the global viewport audit is not
    // overwritten by a later neutral obstacle in the renderer's sorted pass.
    if (layout) view.renderer.drawUnitSprite(view.renderer.ctx, view.engine, unit, layout);
    return {
      retained: Boolean(unit),
      alive: unit?.alive,
      deathStartedAt: unit?._deathAnimStartedAt,
      deathUntil: unit?._deathUntil,
      engineTime: view.engine.time,
      layoutDying: layout?.isDying,
      animAudit: window.__verifyUnitAnimationViewportFinal?.()?.lastAttack ?? null,
    };
  })()`);

  assert.equal(dying.retained, true, `${mode}: dying unit was removed before animation`);
  assert.equal(dying.alive, false, `${mode}: death snapshot was not applied`);
  assert.equal(dying.layoutDying, true, `${mode}: renderer did not enter death window`);
  assert.ok(dying.deathUntil > dying.engineTime, `${mode}: death animation window already expired`);
  assert.equal(dying.animAudit?.res, 28, `${mode}: death animation asset was not drawn`);
  assert.equal(dying.animAudit?.state, 'death', `${mode}: renderer did not select death animation`);

  const finished = await evaluate(`(async () => {
    const view = window.${battleName};
    const fixtureSocket = window.${socketName};
    const snapshot = fixtureSocket.getSnapshot();
    snapshot.seq += 3000;
    snapshot.status = 'finished';
    snapshot.winner = 'blue';
    const data = [...snapshot.units].reverse().find((unit) => Number(unit.cardId) === 28);
    data.hp = 0;
    data.alive = false;
    data.state = 'death';
    data.animState = 'death';
    data.deathStartedAt = Number(snapshot.t);
    data.deathUntil = Number(snapshot.t) + 1.4;
    fixtureSocket.emitFixture('pvp:authority:finished', snapshot);
    await new Promise((resolve) => setTimeout(resolve, 180));
    const deathStillVisible = view.engine.units.some(
      (unit) => unit.alive === false && Number(unit._deathUntil) > view.engine.time,
    );
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const overlay = view.viewRoot.querySelector('#result-overlay');
    const icon = view.viewRoot.querySelector('#result-icon');
    return {
      status: view.engine.status,
      rafContinues: Boolean(view.raf),
      deathStillVisible,
      resultClasses: [...(overlay?.classList ?? [])],
      resultHidden: overlay?.classList.contains('hidden'),
      resultIcon: { width: icon?.width, height: icon?.height },
      exitVisible: Boolean(view.viewRoot.querySelector('#result-exit')),
    };
  })()`);
  assert.notEqual(finished.status, 'playing', `${mode}: finished snapshot was ignored`);
  assert.equal(finished.deathStillVisible, true, `${mode}: final-kill death vanished at result time`);
  assert.equal(finished.rafContinues, true, `${mode}: animation loop stopped before final death finished`);
  assert.equal(finished.resultHidden, false, `${mode}: result overlay never appeared after death outro`);
  assert.ok(finished.resultClasses.includes('result-enter'), `${mode}: result entrance animation was not armed`);
  assert.ok(finished.resultClasses.includes('result-win'), `${mode}: victory presentation class is missing`);
  assert.ok(finished.resultIcon.width > 0 && finished.resultIcon.height > 0, `${mode}: result icon canvas is empty`);
  assert.equal(finished.exitVisible, true, `${mode}: result overlay has no exit button`);
  return { active, missingDeath, dying, finished };
}

const pvp = await probeMode({
  mode: 'pvp',
  fixtureHook: '__renderPvpWildernessBattleFixture',
  battleName: '__pvpFixtureBattle',
  socketName: '__pvpFixtureSocket',
});
await evaluate('window.__destroyPvpWildernessFixture()');

const boss = await probeMode({
  mode: 'boss',
  fixtureHook: '__renderBossCoopBattleFixture',
  battleName: '__bossCoopFixtureBattle',
  socketName: '__bossCoopFixtureSocket',
});
const bossPosition = await evaluate(`(() => {
  const bossUnit = window.__bossCoopFixtureBattle.engine.units.find((unit) => unit.isBoss || unit.pvpBoss);
  return { lane: bossUnit?.lane, col: bossUnit?.col, movable: bossUnit?.isMovable?.() };
})()`);
assert.deepEqual(bossPosition, { lane: 3, col: 10, movable: false });
await evaluate('window.__destroyBossCoopBattleFixture()');

socket.close();
console.log('multiplayer status visual verification passed', { pvp, boss, bossPosition });

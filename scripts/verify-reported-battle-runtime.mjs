import assert from 'node:assert/strict';

const cdpBase = process.env.CLBWZ_CDP_URL ?? 'http://127.0.0.1:9223';
const appUrl = process.env.CLBWZ_APP_URL ?? 'http://127.0.0.1:4173';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function pageTarget() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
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
socket.addEventListener('message', (messageEvent) => {
  const message = JSON.parse(String(messageEvent.data));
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
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'browser evaluation failed');
  return result.result.value;
}

async function waitFor(expression, label, timeoutMs = 8000) {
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
  width: 960,
  height: 1080,
  deviceScaleFactor: 1,
  mobile: false,
});
const loaded = nextEvent('Page.loadEventFired');
await command('Page.navigate', { url: appUrl });
await loaded;
await waitFor('window.__renderPvpWildernessBattleFixture', 'PVP fixture hook');
await evaluate('window.__renderPvpWildernessBattleFixture()');
await waitFor('window.__pvpFixtureBattle?.engine', 'PVP fixture battle');

await evaluate(`(() => {
  window.__pvpFixtureSocket.emitFixture('pvp:deploy', { team: 'blue', cardId: 7, lane: 1, col: 2 });
  window.__pvpFixtureSocket.emitFixture('pvp:deploy', { team: 'red', cardId: 30, lane: 3, col: 2 });
})()`);
await delay(350);

const geometry = await evaluate(`(() => {
  const view = window.__pvpFixtureBattle;
  const field = view.viewRoot.querySelector('.battlefield-wrap');
  const canvas = view.viewRoot.querySelector('#battle-canvas');
  const fieldRect = field.getBoundingClientRect();
  const canvasRect = canvas.getBoundingClientRect();
  const unitsVisible = view.engine.units.filter((unit) => unit.alive && !unit.pvpNeutral).every((unit) => {
    const layout = view.renderer.computeUnitLayout(view.engine, unit);
    const x = canvasRect.left + (layout.cx * view.renderer.fieldScale + view.renderer.fieldOffsetX)
      * canvasRect.width / canvas.width;
    const y = canvasRect.top + (layout.footY * view.renderer.fieldScale + view.renderer.fieldOffsetY)
      * canvasRect.height / canvas.height;
    return x >= 0 && x <= innerWidth && y >= 0 && y <= innerHeight;
  });
  const projections = view.engine.units.filter((unit) => unit.alive && !unit.pvpNeutral).map((unit) => {
    const layout = view.renderer.computeUnitLayout(view.engine, unit);
    const x = canvasRect.left + (layout.cx * view.renderer.fieldScale + view.renderer.fieldOffsetX)
      * canvasRect.width / canvas.width;
    const y = canvasRect.top + (layout.footY * view.renderer.fieldScale + view.renderer.fieldOffsetY)
      * canvasRect.height / canvas.height;
    const cell = [...field.querySelectorAll('.place-grid-cell')].find((candidate) =>
      Number(candidate.dataset.lane) === Math.round(unit.lane)
      && Number(candidate.dataset.col) === Math.round(unit.col));
    const cellRect = cell?.getBoundingClientRect();
    return {
      uid: unit.uid, team: unit.team, lane: unit.lane, col: unit.col, x, y,
      expectedX: fieldRect.left + (unit.col + 0.5) * fieldRect.width / 12,
      expectedY: fieldRect.top + (unit.lane + 1) * fieldRect.height / 5,
      visible: x >= 0 && x <= innerWidth && y >= 0 && y <= innerHeight,
    };
  });
  const mappings = [...field.querySelectorAll('.place-grid-cell')].map((cell) => {
    const rect = cell.getBoundingClientRect();
    const expected = { lane: Number(cell.dataset.lane), col: Number(cell.dataset.col) };
    const actual = view.pointerToCell({
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    });
    return { expected, actual, width: rect.width, height: rect.height };
  });
  return {
    viewport: { width: innerWidth, height: innerHeight },
    field: { left: fieldRect.left, top: fieldRect.top, width: fieldRect.width, height: fieldRect.height },
    canvas: { left: canvasRect.left, top: canvasRect.top, width: canvasRect.width, height: canvasRect.height },
    projections,
    mappings,
  };
})()`);
const dragProbe = await evaluate(`(async () => {
  const view = window.__pvpFixtureBattle;
  const field = view.viewRoot.querySelector('.battlefield-wrap').getBoundingClientRect();
  const ghost = view.viewRoot.querySelector('#drag-ghost');
  const point = { x: field.left + field.width * 0.31, y: field.top + field.height * 0.44 };
  view.dragHandIndex = 0;
  ghost.classList.remove('hidden');
  document.dispatchEvent(new MouseEvent('dragover', {
    bubbles: true,
    clientX: point.x,
    clientY: point.y,
  }));
  await new Promise((resolve) => queueMicrotask(resolve));
  const rect = ghost.getBoundingClientRect();
  view.dragHandIndex = null;
  ghost.classList.add('hidden');
  return {
    errorX: rect.left + rect.width / 2 - point.x,
    errorY: rect.top + rect.height / 2 - point.y,
  };
})()`);
const projectileProbe = await evaluate(`(async () => {
  const view = window.__pvpFixtureBattle;
  const source = view.engine.units.find((unit) => unit.alive && unit.team === 'player' && !unit.pvpNeutral);
  const projectile = {
    id: 808080,
    owner: 'player',
    lane: source.lane,
    startCol: source.col,
    hitLane: source.lane,
    hitCol: 9,
    resolveCol: 9,
    x: source.col,
    y: source.lane,
    progress: 0,
    flightT: 0,
    arcOffset: 0,
    launched: true,
    done: false,
    sourceUid: source.uid,
    sourceRes: source.res,
    __authorityTargetX: 9,
    __authorityTargetY: source.lane,
  };
  view.engine.projectiles = [projectile];
  const positions = [];
  for (let frame = 0; frame < 14; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    positions.push(view.renderer._coordinateProjectileAudit?.[0]?.drawClientX ?? null);
  }
  view.engine.projectiles = [];
  return positions.filter(Number.isFinite);
})()`);
// GEOMETRY_ASSERTIONS
assert.equal(geometry.projections.some((unit) => unit.team === 'player'), true, 'player unit fixture missing');
assert.equal(geometry.projections.some((unit) => unit.team === 'enemy'), true, 'enemy unit fixture missing');
assert.equal(geometry.projections.every((unit) => unit.visible), true, 'both teams must project inside a half-width viewport');
assert.ok(Math.abs(dragProbe.errorX) <= 2 && Math.abs(dragProbe.errorY) <= 2, 'dragged card must stay under the mouse');
assert.ok(new Set(projectileProbe.map((value) => value.toFixed(1))).size >= 8, 'projectile must advance across animation frames, not only snapshot frames');
assert.equal(projectileProbe.every((value, index) => index === 0 || value >= projectileProbe[index - 1]), true, 'projectile interpolation must not jump backwards');
assert.equal(
  geometry.mappings.every(({ expected, actual }) => expected.lane === actual.lane && expected.col === actual.col),
  true,
  'every DOM cell center must map back to the same lane/column',
);
const sampleCell = geometry.mappings[0];
const cellRatio = sampleCell.width / sampleCell.height;
const maxProjectionError = Math.max(
  ...geometry.projections.map((unit) => Math.abs(unit.x - unit.expectedX)),
);

await command('Emulation.setDeviceMetricsOverride', {
  width: 2048,
  height: 1080,
  deviceScaleFactor: 1,
  mobile: false,
});
await delay(300);
const fullscreen = await evaluate(`(() => {
  const view = window.__pvpFixtureBattle;
  const field = view.viewRoot.querySelector('.battlefield-wrap');
  const canvas = view.viewRoot.querySelector('#battle-canvas');
  const fieldRect = field.getBoundingClientRect();
  const canvasRect = canvas.getBoundingClientRect();
  const unitsVisible = view.engine.units.filter((unit) => unit.alive && !unit.pvpNeutral).every((unit) => {
    const layout = view.renderer.computeUnitLayout(view.engine, unit);
    const x = canvasRect.left + (layout.cx * view.renderer.fieldScale + view.renderer.fieldOffsetX)
      * canvasRect.width / canvas.width;
    const y = canvasRect.top + (layout.footY * view.renderer.fieldScale + view.renderer.fieldOffsetY)
      * canvasRect.height / canvas.height;
    return x >= 0 && x <= innerWidth && y >= 0 && y <= innerHeight;
  });
  const mappingsOk = [...field.querySelectorAll('.place-grid-cell')].every((cell) => {
    const rect = cell.getBoundingClientRect();
    const actual = view.pointerToCell({
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    });
    return Number(cell.dataset.lane) === actual.lane && Number(cell.dataset.col) === actual.col;
  });
  return {
    field: { left: fieldRect.left, top: fieldRect.top, right: fieldRect.right, bottom: fieldRect.bottom, width: fieldRect.width, height: fieldRect.height },
    canvas: { left: canvasRect.left, top: canvasRect.top, width: canvasRect.width, height: canvasRect.height },
    mappingsOk,
    unitsVisible,
    teams: [...new Set(view.engine.units.filter((unit) => unit.alive && !unit.pvpNeutral).map((unit) => unit.team))],
  };
})()`);
assert.ok(fullscreen.field.left >= 0 && fullscreen.field.right <= 2048, 'fullscreen battlefield must keep both sides in view');
assert.ok(Math.abs(fullscreen.field.width / fullscreen.field.height - 12 / 5) <= 0.02, 'fullscreen cells must remain square');
assert.ok(Math.abs(fullscreen.canvas.left - fullscreen.field.left) <= 1 && Math.abs(fullscreen.canvas.width - fullscreen.field.width) <= 1, 'fullscreen canvas must match the DOM grid');
assert.equal(fullscreen.mappingsOk, true, 'fullscreen cell centers must map correctly after half-width resize');
assert.equal(fullscreen.unitsVisible, true, 'both player and enemy units must remain on-screen after fullscreen resize');
assert.deepEqual(fullscreen.teams.sort(), ['enemy', 'player'], 'both teams must remain present after fullscreen resize');

// REALTIME_PROBE
await evaluate(`(() => {
  const view = window.__pvpFixtureBattle;
  view.engine.cooldowns[0] = 5;
  view.engine.pushSkillEffect('runtime-expiry-probe', null, 0, 503, 0.5, false);
})()`);
await evaluate(`(() => {
  globalThis.__runtimeProbeHidden = true;
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => globalThis.__runtimeProbeHidden,
  });
  document.dispatchEvent(new Event('visibilitychange'));
})()`);
await evaluate('window.__pvpFixtureBattle.stopLoop()');
await delay(1600);
await evaluate(`(() => {
  globalThis.__runtimeProbeHidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
})()`);
await delay(250);
const resumed = await evaluate(`(() => ({
  cooldown: window.__pvpFixtureBattle.engine.cooldowns[0],
  effects: window.__pvpFixtureBattle.engine.skillFx.length,
  effectState: window.__pvpFixtureBattle.engine.skillFx.map((effect) => ({
    t: effect.t,
    duration: effect.duration,
    kind: effect.kind,
  })),
}))()`);
assert.equal(resumed.effects, 0, `expired skill effects remain after backgrounding: ${JSON.stringify(resumed.effectState)}`);
assert.ok(resumed.cooldown <= 3.6, `cooldown must use wall time after backgrounding; got ${resumed.cooldown}`);
assert.ok(maxProjectionError <= 2, `rendered unit X is ${maxProjectionError.toFixed(1)}px away from its DOM cell`);
assert.ok(
  cellRatio >= 0.9 && cellRatio <= 1.1,
  `half-width cells must remain square; got ${sampleCell.width.toFixed(1)}x${sampleCell.height.toFixed(1)}`,
);

await evaluate('window.__destroyPvpWildernessFixture()');
socket.close();
console.log('reported battle runtime verification passed', { geometry, resumed });

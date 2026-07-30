import assert from 'node:assert/strict';

const cdpBase = process.env.CLBWZ_CDP_URL ?? 'http://127.0.0.1:9223';
const appUrl = process.env.CLBWZ_APP_URL ?? 'http://127.0.0.1:4173';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getPageTarget() {
  let lastError;
  for (let i = 0; i < 30; i++) {
    try {
      const targets = await fetch(`${cdpBase}/json/list`).then((r) => r.json());
      const page = targets.find((target) => target.type === 'page');
      if (page?.webSocketDebuggerUrl) return page;
    } catch (error) {
      lastError = error;
    }
    await delay(100);
  }
  throw lastError ?? new Error('未找到浏览器页面目标');
}

const target = await getPageTarget();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});

let nextId = 0;
const pending = new Map();
const eventWaiters = new Map();
const runtimeErrors = [];
const consoleErrors = [];
const failedResponses = [];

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

  const waiters = eventWaiters.get(message.method);
  if (waiters?.length) {
    eventWaiters.delete(message.method);
    for (const resolve of waiters) resolve(message.params);
  }

  if (message.method === 'Runtime.exceptionThrown') {
    runtimeErrors.push(message.params.exceptionDetails?.text ?? 'Runtime exception');
  }
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
    consoleErrors.push(
      message.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' '),
    );
  }
  if (
    message.method === 'Network.responseReceived' &&
    message.params.response.status >= 400
  ) {
    failedResponses.push({
      status: message.params.response.status,
      url: message.params.response.url,
    });
  }
});

function command(method, params = {}) {
  const id = ++nextId;
  socket.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

function waitForEvent(method) {
  return new Promise((resolve) => {
    const list = eventWaiters.get(method) ?? [];
    list.push(resolve);
    eventWaiters.set(method, list);
  });
}

async function evaluate(expression) {
  const result = await command('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text ?? '页面脚本执行失败');
  }
  return result.result.value;
}

async function waitFor(expression, label, timeoutMs = 5000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await evaluate(`Boolean(${expression})`)) return;
    await delay(50);
  }
  throw new Error(`等待超时：${label}`);
}

async function click(selector) {
  const ok = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
  assert.equal(ok, true, `找不到可点击元素 ${selector}`);
}

await command('Runtime.enable');
await command('Page.enable');
await command('Network.enable');
await command('Page.addScriptToEvaluateOnNewDocument', {
  source: `
    (() => {
      const tracked = new Map([['mousemove', new Set()], ['mouseup', new Set()]]);
      const add = document.addEventListener.bind(document);
      const remove = document.removeEventListener.bind(document);
      document.addEventListener = (type, listener, options) => {
        tracked.get(type)?.add(listener);
        return add(type, listener, options);
      };
      document.removeEventListener = (type, listener, options) => {
        tracked.get(type)?.delete(listener);
        return remove(type, listener, options);
      };
      window.__trackedDocumentListeners = () => Object.fromEntries(
        [...tracked].map(([type, listeners]) => [type, listeners.size]),
      );
    })();
  `,
});

const loaded = waitForEvent('Page.loadEventFired');
await command('Page.navigate', { url: appUrl });
await loaded;
await waitFor(`document.querySelector('.main-city')`, '主城渲染');

assert.match(await evaluate(`document.body.innerText`), /丛林勇士/);

async function enterAndExitBattle() {
  await click('.city-building[data-route=battle]');
  await waitFor(`document.querySelector('.deck-select-page')`, '选卡页渲染');
  assert.ok(await evaluate(`document.querySelectorAll('.deck-pool-card').length`) > 0);
  await click('#deck-start-btn');
  await waitFor(`document.querySelector('#battle-canvas')`, '战斗画布渲染');
  await waitFor(`document.querySelectorAll('#hand .deck-slot.filled').length > 0`, '战斗手牌渲染');

  assert.deepEqual(await evaluate(`window.__trackedDocumentListeners()`), {
    mousemove: 1,
    mouseup: 1,
  });

  await click('#battle-settings');
  await click('#settings-mute');
  const mutedState = await evaluate(`({ local: document.querySelector('#settings-mute').textContent, global: document.querySelector('#mute-btn').textContent })`);
  assert.match(mutedState.local, /🔇/);
  assert.equal(mutedState.global, '🔇');
  await click('#settings-mute');
  const unmutedState = await evaluate(`({ local: document.querySelector('#settings-mute').textContent, global: document.querySelector('#mute-btn').textContent })`);
  assert.match(unmutedState.local, /🔊/);
  assert.equal(unmutedState.global, '🔊');

  await click('#settings-restart');
  await waitFor(`document.querySelector('#battle-time').textContent === '0'`, '战斗重开');
  await click('#battle-back');
  await waitFor(`document.querySelector('.main-city')`, '退出战斗返回主城');
  assert.deepEqual(await evaluate(`window.__trackedDocumentListeners()`), {
    mousemove: 0,
    mouseup: 0,
  });
}

await enterAndExitBattle();
await enterAndExitBattle();

await click('.bottom-nav-btn[data-route=bag]');
await waitFor(`document.querySelector('.bag-page')`, '背包渲染');
await click('.bag-mode-tab[data-mode=card]');
assert.ok(await evaluate(`document.querySelectorAll('.card-bag-slot').length`) > 0);

await click('.bottom-nav-btn[data-route=gallery]');
await waitFor(`document.querySelector('#card-grid')`, '图鉴渲染');

await click('.bottom-nav-btn[data-route=smithy]');
await waitFor(`document.querySelector('.smithy-page')`, '铁匠铺渲染');

await click('.bottom-nav-btn[data-route=worldmap]');
await waitFor(`document.querySelector('.worldmap-page')`, 'world map render');
assert.equal(await evaluate(`Boolean(document.querySelector('.worldmap-art'))`), true);
assert.ok(await evaluate(`document.querySelectorAll('.worldmap-node.unlocked').length`) > 0);
await click('.worldmap-node.unlocked');
await waitFor(`document.querySelector('.ch-stage-view')`, 'chapter stage render');
await click('#ch-back');
await waitFor(`document.querySelector('.worldmap-page')`, 'return world map');

await click('.bottom-nav-btn[data-route=quest]');
await waitFor(`document.querySelector('.quest-page')`, 'quest page render');
assert.ok(await evaluate(`document.querySelectorAll('.quest-category-btn').length`) >= 4);
assert.ok(await evaluate(`document.querySelectorAll('.quest-list-item').length`) > 0);
await click('.quest-category-btn[data-category=side]');
await waitFor(`document.querySelector('.quest-list-item')`, 'side quest list render');
assert.equal(await evaluate(`Boolean(document.querySelector('.quest-detail-parchment'))`), true);
await click('.bottom-nav-btn[data-route=main]');
await waitFor(`document.querySelector('.main-city')`, '返回主城');
await click('.city-building[data-route=talent]');
await waitFor(`document.querySelector('.talent-page')`, '天赋页渲染');

await delay(500);
socket.close();

assert.deepEqual(runtimeErrors, [], `运行时异常：${runtimeErrors.join('\n')}`);
assert.deepEqual(consoleErrors, [], `console.error：${consoleErrors.join('\n')}`);
assert.deepEqual(
  failedResponses,
  [],
  `资源请求失败：${failedResponses.map((item) => `${item.status} ${item.url}`).join('\n')}`,
);

console.log('browser checks passed');

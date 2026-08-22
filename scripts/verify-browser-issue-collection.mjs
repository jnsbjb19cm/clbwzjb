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
    runtimeErrors.push(`${message.params.exceptionDetails?.exception?.description ?? message.params.exceptionDetails?.text ?? 'Runtime exception'} @ ${message.params.exceptionDetails?.url ?? 'unknown'}:${message.params.exceptionDetails?.lineNumber ?? 0}`);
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
  const state = await evaluate(`(() => ({
    url: location.href,
    readyState: document.readyState,
    bodyText: document.body?.innerText?.slice(0, 800) ?? '',
    bodyClass: document.body?.className ?? '',
  }))()`);
  throw new Error(`等待超时：${label}; state=${JSON.stringify(state)}; runtime=${JSON.stringify(runtimeErrors)}; responses=${JSON.stringify(failedResponses)}`);
}

async function click(selector) {
  const ok = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
  assert.equal(ok, true, `找不到可点击元素 ${selector}`);
}

await command('Runtime.enable');
await command('Page.enable');
await command('Network.enable');
await command('Page.addScriptToEvaluateOnNewDocument', {
  source: `localStorage.setItem('clbwz_auth_token_v1', 'browser-issue-local-ui-token');`,
});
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

assert.match(await evaluate(`document.body.innerText`), /游戏大厅/);

async function enterAndExitBattle() {
  await click('.bottom-nav-btn[data-route=battle]');
  await waitFor(`document.querySelector('.deck-select-page')`, '选卡页渲染');
  assert.ok(await evaluate(`document.querySelectorAll('.drawer-card').length`) > 0);
  await click('#room-ready-btn');
  await waitFor(`document.querySelector('#battle-canvas')`, '战斗画布渲染');
  await waitFor(`document.querySelectorAll('#hand .deck-slot.filled').length > 0`, '战斗手牌渲染');

  assert.deepEqual(await evaluate(`window.__trackedDocumentListeners()`), {
    mousemove: 0,
    mouseup: 0,
  });

  /* Legacy settings panel was intentionally removed by the minimal battle HUD.
  await click('#battle-settings');
  await click('#settings-mute');
  const mutedState = await evaluate(`document.querySelector('#settings-mute').textContent`);
  assert.match(mutedState, /🔇/);
  await click('#settings-mute');
  const unmutedState = await evaluate(`document.querySelector('#settings-mute').textContent`);
  assert.match(unmutedState, /🔊/);

  await click('#settings-restart');
  await waitFor(`document.querySelector('#battle-time').textContent === '0'`, '战斗重开');
  */
  await command('Emulation.setDeviceMetricsOverride', {
    width: 960,
    height: 540,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await delay(150);
  await command('Emulation.setDeviceMetricsOverride', {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await delay(250);
  const layout = await evaluate(`(() => {
    const viewport=document.querySelector('.battle-game-wrap').getBoundingClientRect();
    const field=document.querySelector('.battlefield-wrap').getBoundingClientRect();
    const canvas=document.querySelector('#battle-canvas').getBoundingClientRect();
    return {viewport:{left:viewport.left,right:viewport.right},field:{left:field.left,right:field.right},canvas:{width:canvas.width,height:canvas.height}};
  })()`);
  assert.ok(layout.canvas.width > 0 && layout.canvas.height > 0, 'battle canvas must remain visible after viewport expansion');
  assert.ok(layout.field.left >= layout.viewport.left - 2 && layout.field.right <= layout.viewport.right + 2, 'both battlefield sides must remain inside the fullscreen viewport');
  await click('#battle-back');
  await waitFor(`document.querySelector('.main-city')`, '退出战斗返回主城');
  assert.deepEqual(await evaluate(`window.__trackedDocumentListeners()`), {
    mousemove: 0,
    mouseup: 0,
  });
}

await enterAndExitBattle();
await enterAndExitBattle();

await click('.bottom-nav-btn[data-route=gallery]');
await waitFor(`document.querySelector('#card-grid')`, '图鉴渲染');
assert.ok(
  await evaluate(`document.querySelectorAll('#card-grid .card-item').length > 0`),
  '图鉴应至少渲染一张卡牌',
);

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

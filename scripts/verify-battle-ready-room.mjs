import fs from 'node:fs';
import path from 'node:path';

const cdpBase = process.env.CLBWZ_CDP_URL ?? 'http://127.0.0.1:9223';
const appUrl = process.env.CLBWZ_APP_URL ?? 'http://127.0.0.1:4173';
const screenshotPath = path.resolve('scripts/output/battle-ready-room-repro.png');
const [viewportWidth, viewportHeight] = (process.env.CLBWZ_VIEWPORT ?? '1600x1000')
  .split('x')
  .map(Number);
const viewport = { width: viewportWidth, height: viewportHeight };
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getPageTarget() {
  let lastError;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const targets = await fetch(`${cdpBase}/json/list`).then((response) => response.json());
      const page = targets.find((candidate) => candidate.type === 'page');
      if (page?.webSocketDebuggerUrl) return page;
    } catch (error) {
      lastError = error;
    }
    await delay(100);
  }
  throw lastError ?? new Error('No browser page target');
}

const target = await getPageTarget();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});

let nextId = 0;
const pending = new Map();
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

  if (message.method === 'Runtime.exceptionThrown') {
    const details = message.params.exceptionDetails;
    runtimeErrors.push(details.exception?.description ?? details.text ?? 'Runtime exception');
  }
  if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
    consoleErrors.push(
      message.params.args.map((argument) => argument.value ?? argument.description ?? '').join(' '),
    );
  }
  if (
    message.method === 'Network.responseReceived'
    && message.params.response.status >= 400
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

async function evaluate(expression) {
  const result = await command('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(
      result.exceptionDetails.exception?.description
        ?? result.exceptionDetails.text
        ?? 'Page evaluation failed',
    );
  }
  return result.result.value;
}

async function waitFor(expression, label, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await evaluate(`Boolean(${expression})`)) return;
    await delay(50);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function physicalClick(selector) {
  const point = await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  if (!point) return false;
  await command('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: point.x,
    y: point.y,
  });
  await command('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: point.x,
    y: point.y,
    button: 'left',
    clickCount: 1,
  });
  await command('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: point.x,
    y: point.y,
    button: 'left',
    clickCount: 1,
  });
  return true;
}

const checks = [];
function record(name, pass, details) {
  checks.push({ name, pass: Boolean(pass), details });
}

function rectsOverlap(first, second) {
  const width = Math.max(0, Math.min(first.right, second.right) - Math.max(first.left, second.left));
  const height = Math.max(0, Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top));
  return { overlaps: width > 0 && height > 0, width, height, area: width * height };
}

await command('Runtime.enable');
await command('Page.enable');
await command('Network.enable');
await command('Page.addScriptToEvaluateOnNewDocument', {
  source: `localStorage.setItem('clbwz_auth_token_v1', 'room-verify-local-ui-token');`,
});
await command('Emulation.setDeviceMetricsOverride', {
  ...viewport,
  deviceScaleFactor: 1,
  mobile: false,
});

const navigationToken = `room-verify-${Date.now()}`;
const navigationUrl = new URL(appUrl);
navigationUrl.searchParams.set('__room_verify', navigationToken);
await command('Page.navigate', { url: navigationUrl.href });
await waitFor(
  `location.search.includes(${JSON.stringify(navigationToken)}) && document.readyState === 'complete'`,
  'fresh application document',
);
await waitFor(`document.querySelector('.main-city')`, 'main city');
const entered = await evaluate(`(() => {
  const entry = document.querySelector('.bottom-nav-btn[data-route=battle]');
  if (!entry) return false;
  entry.click();
  return true;
})()`);
record('battle-entry-exists', entered, { selector: '.bottom-nav-btn[data-route=battle]' });
await waitFor(`document.querySelector('.deck-select-page .game-room')`, 'battle ready room');
await delay(200);

const geometry = await evaluate(`(() => {
  const root = document.querySelector('.deck-select-page .game-room');
  const left = root.querySelector('.room-left-side');
  const right = root.querySelector('.room-right-side');
  const owner = left?.querySelector('.member-slot.owner');
  const memberRow = left?.querySelector('.member-slots-row');
  const topEnemy = right?.querySelector('.top-enemy');
  const enemyRow = right?.querySelector('.enemy-slots-row');
  const topBar = root.querySelector('.room-top-bar');
  const center = root.querySelector('.room-center-area');
  const vs = [...root.querySelectorAll('*')].find(
    (element) => element.children.length === 0 && element.textContent.trim() === 'VS',
  );
  const dice = root.querySelector('.dice-btn');
  const skill = root.querySelector('.skill-btn');
  const team = root.querySelector('.team-btn');
  const actions = root.querySelector('.room-mid-actions');
  const ready = root.querySelector('#room-ready-btn');
  const bottomBar = root.querySelector('.room-bottom-bar');
  const rect = (element) => {
    if (!element) return null;
    const value = element.getBoundingClientRect();
    return {
      left: value.left,
      top: value.top,
      right: value.right,
      bottom: value.bottom,
      width: value.width,
      height: value.height,
      centerX: value.left + value.width / 2,
      centerY: value.top + value.height / 2,
    };
  };
  const computed = (element, properties) => {
    if (!element) return null;
    const style = getComputedStyle(element);
    return Object.fromEntries(properties.map((property) => [property, style.getPropertyValue(property)]));
  };
  return {
    selectors: {
      root: root?.className ?? null,
      left: left?.className ?? null,
      right: right?.className ?? null,
      vs: vs?.className ?? null,
    },
    root: rect(root),
    left: rect(left),
    right: rect(right),
    owner: rect(owner),
    memberRow: rect(memberRow),
    topEnemy: rect(topEnemy),
    enemyRow: rect(enemyRow),
    topBar: rect(topBar),
    center: rect(center),
    vs: rect(vs),
    dice: rect(dice),
    skill: rect(skill),
    team: rect(team),
    actions: rect(actions),
    ready: rect(ready),
    bottomBar: rect(bottomBar),
    styles: {
      topEnemy: computed(topEnemy, ['position', 'left', 'right', 'width', 'height']),
      actions: computed(actions, ['display', 'left', 'width', 'grid-template-columns']),
      team: computed(team, ['display', 'width', 'height']),
      ready: computed(ready, ['left', 'width', 'height']),
    },
  };
})()`);

record(
  'left-and-right-camps-exist',
  geometry.left && geometry.right,
  { left: geometry.left, right: geometry.right },
);
if (geometry.left && geometry.right && geometry.root) {
  const widthDifference = Math.abs(geometry.left.width - geometry.right.width);
  const leftInset = geometry.left.left - geometry.root.left;
  const rightInset = geometry.root.right - geometry.right.right;
  const positionDifference = Math.abs(leftInset - rightInset);
  record(
    'red-camp-width-matches-blue',
    widthDifference <= 4,
    { widthDifference, blueWidth: geometry.left.width, redWidth: geometry.right.width },
  );
  record(
    'red-camp-position-mirrors-blue',
    geometry.right.centerX > geometry.root.centerX && positionDifference <= 4,
    { leftInset, rightInset, positionDifference, redCenterX: geometry.right.centerX },
  );
}

if (geometry.left && geometry.owner && geometry.memberRow) {
  const ownerWidthRatio = geometry.owner.width / geometry.left.width;
  record(
    'blue-top-slot-is-left-half',
    ownerWidthRatio >= 0.46
      && ownerWidthRatio <= 0.51
      && Math.abs(geometry.owner.left - geometry.left.left) <= 3,
    { ownerWidthRatio, owner: geometry.owner, blueCamp: geometry.left },
  );
  record(
    'blue-lower-row-spans-camp',
    Math.abs(geometry.memberRow.width - geometry.left.width) <= 4,
    { lowerRow: geometry.memberRow, blueCamp: geometry.left },
  );
}

if (geometry.right && geometry.topEnemy && geometry.enemyRow) {
  const topEnemyWidthRatio = geometry.topEnemy.width / geometry.right.width;
  record(
    'red-top-slot-is-right-half',
    topEnemyWidthRatio >= 0.46
      && topEnemyWidthRatio <= 0.51
      && Math.abs(geometry.topEnemy.right - geometry.right.right) <= 3,
    {
      topEnemyWidthRatio,
      topEnemy: geometry.topEnemy,
      redCamp: geometry.right,
      computedStyle: geometry.styles.topEnemy,
    },
  );
  record(
    'red-lower-row-spans-camp',
    Math.abs(geometry.enemyRow.width - geometry.right.width) <= 4,
    { lowerRow: geometry.enemyRow, redCamp: geometry.right },
  );
}

if (geometry.root && geometry.owner && geometry.topEnemy && geometry.topBar && geometry.center) {
  const minimumSpan = geometry.root.width * 0.55;
  record(
    'header-and-deck-span-upper-center-gap',
    geometry.topBar.width >= minimumSpan
      && geometry.center.width >= minimumSpan
      && geometry.topBar.left >= geometry.owner.right
      && geometry.topBar.right <= geometry.topEnemy.left + 3
      && geometry.center.left >= geometry.owner.right
      && geometry.center.right <= geometry.topEnemy.left + 3,
    {
      minimumSpan,
      ownerRight: geometry.owner.right,
      enemyLeft: geometry.topEnemy.left,
      topBar: geometry.topBar,
      center: geometry.center,
    },
  );
}

if (geometry.vs && geometry.root) {
  const centerDeviation = geometry.vs.centerX - geometry.root.centerX;
  record(
    'vs-is-horizontally-centered',
    Math.abs(centerDeviation) <= 0.5,
    { centerDeviation, vsCenterX: geometry.vs.centerX, roomCenterX: geometry.root.centerX },
  );
} else {
  record('vs-is-horizontally-centered', false, { vs: geometry.vs, root: geometry.root });
}

for (const [name, first, second] of [
  ['random-map-vs-skill', geometry.dice, geometry.skill],
  ['skill-vs-team', geometry.skill, geometry.team],
  ['team-vs-start', geometry.team, geometry.ready],
  ['random-map-vs-start', geometry.dice, geometry.ready],
  ['skill-vs-start', geometry.skill, geometry.ready],
]) {
  const overlap = first && second ? rectsOverlap(first, second) : { overlaps: true, missing: true };
  record(`no-overlap-${name}`, !overlap.overlaps, overlap);
}

if (geometry.root && geometry.actions && geometry.team && geometry.ready) {
  const actionWidthRatio = geometry.actions.width / geometry.root.width;
  const readyWidthRatio = geometry.ready.width / geometry.root.width;
  record(
    'pve-shows-three-action-buttons',
    geometry.team.width > 0
      && geometry.team.height > 0
      && actionWidthRatio >= 0.28
      && actionWidthRatio <= 0.40,
    {
      actionWidthRatio,
      actions: geometry.actions,
      team: geometry.team,
      actionStyle: geometry.styles.actions,
      teamStyle: geometry.styles.team,
    },
  );
  record(
    'start-button-is-reference-narrow-column',
    readyWidthRatio >= 0.09
      && readyWidthRatio <= 0.13
      && geometry.ready.right <= geometry.root.right,
    {
      readyWidthRatio,
      ready: geometry.ready,
      root: geometry.root,
      computedStyle: geometry.styles.ready,
    },
  );
}

const swapHitTest = await evaluate(`(() => {
  const button = document.querySelector('#swap-card-btn');
  if (!button) return { buttonExists: false };
  const rect = button.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const target = document.elementFromPoint(x, y);
  return {
    buttonExists: true,
    x,
    y,
    targetTag: target?.tagName ?? null,
    targetClass: target?.className ?? null,
    targetId: target?.id ?? null,
    buttonReceivesPointer: target === button || button.contains(target),
  };
})()`);
await evaluate(`(() => {
  const button = document.querySelector('#swap-card-btn');
  const drawer = document.querySelector('.card-drawer');
  const room = document.querySelector('.game-room');
  window.__swapClickTrace = [];
  const push = (phase, event) => window.__swapClickTrace.push({
    phase,
    target: event?.target?.id || event?.target?.className || null,
    drawerOpen: drawer?.classList.contains('open') || false,
  });
  button?.addEventListener('click', (event) => push('button-capture', event), true);
  button?.addEventListener('click', (event) => queueMicrotask(() => push('button-microtask', event)));
  room?.addEventListener('click', (event) => push('room-bubble', event));
  new MutationObserver(() => push('drawer-class-change')).observe(drawer, {
    attributes: true,
    attributeFilter: ['class'],
  });
})()`);
const drawerClicked = await physicalClick('#swap-card-btn');
await delay(100);
const drawerOpened = await evaluate(`document.querySelector('.card-drawer')?.classList.contains('open')`);
const swapClickTrace = await evaluate(`window.__swapClickTrace`);
record(
  'physical-swap-card-click-opens-drawer',
  drawerClicked && swapHitTest.buttonReceivesPointer && drawerOpened,
  { selector: '#swap-card-btn', drawerClicked, drawerOpened, hitTest: swapHitTest, swapClickTrace },
);
if (!drawerOpened) {
  throw new Error(`Physical swap-card click did not open the drawer: ${JSON.stringify({ swapHitTest, swapClickTrace })}`);
}

async function inspectFilter(filter) {
  const clicked = await physicalClick(`[data-filter=${filter}]`);
  await delay(50);
  const state = await evaluate(`(() => {
    const drawer = document.querySelector('.card-drawer.open');
    const visible = [...drawer.querySelectorAll('.drawer-card')].filter((card) => {
      const style = getComputedStyle(card);
      const rect = card.getBoundingClientRect();
      return !card.hidden
        && style.display !== 'none'
        && style.visibility !== 'hidden'
        && Number(style.opacity) > 0
        && rect.width > 0
        && rect.height > 0;
    });
    return {
      totalNodes: drawer.querySelectorAll('.drawer-card').length,
      visibleCount: visible.length,
      groups: [...new Set(visible.map((card) => card.dataset.cardGroup))],
      cards: visible.slice(0, 8).map((card) => {
        const cardRect = card.getBoundingClientRect();
        const cost = card.querySelector('.room-card-cost');
        const icon = cost?.querySelector('i');
        const type = card.querySelector('.room-card-type');
        const costRect = cost?.getBoundingClientRect();
        const iconRect = icon?.getBoundingClientRect();
        const typeRect = type?.getBoundingClientRect();
        const costStyle = cost ? getComputedStyle(cost) : null;
        const iconStyle = icon ? getComputedStyle(icon) : null;
        const typeStyle = type ? getComputedStyle(type) : null;
        return {
          group: card.dataset.cardGroup,
          card: {
            left: cardRect.left,
            right: cardRect.right,
            width: cardRect.width,
            height: cardRect.height,
          },
          cost: costRect ? {
            left: costRect.left,
            right: costRect.right,
            width: costRect.width,
            height: costRect.height,
            resource: cost.dataset.resource ?? '',
            value: cost.textContent.trim(),
            computedLeft: costStyle.left,
            computedRight: costStyle.right,
            fontSize: costStyle.fontSize,
          } : null,
          costIcon: iconRect ? {
            width: iconRect.width,
            height: iconRect.height,
            fontSize: iconStyle.fontSize,
            computedWidth: iconStyle.width,
            computedHeight: iconStyle.height,
            flexBasis: iconStyle.flexBasis,
          } : null,
          type: typeRect ? {
            left: typeRect.left,
            right: typeRect.right,
            width: typeRect.width,
            height: typeRect.height,
            function: type.dataset.function ?? '',
            backgroundImage: typeStyle.backgroundImage,
            computedLeft: typeStyle.left,
            computedRight: typeStyle.right,
            inlineStyle: type.getAttribute('style'),
          } : null,
        };
      }),
    };
  })()`);
  return { clicked, ...state };
}

const plants = await inspectFilter('植物');
record(
  'plant-filter-generates-visible-cards',
  plants.clicked && plants.visibleCount > 0 && plants.groups.every((group) => group === '植物'),
  {
    clicked: plants.clicked,
    totalNodes: plants.totalNodes,
    visibleCount: plants.visibleCount,
    groups: plants.groups,
  },
);
const monsters = await inspectFilter('怪物');
record(
  'monster-filter-generates-visible-cards',
  monsters.clicked && monsters.visibleCount > 0 && monsters.groups.every((group) => group === '怪物'),
  {
    clicked: monsters.clicked,
    totalNodes: monsters.totalNodes,
    visibleCount: monsters.visibleCount,
    groups: monsters.groups,
  },
);

const inspectedCards = [...plants.cards, ...monsters.cards];
const costFailures = inspectedCards.filter((item) => (
  !item.cost
  || !item.costIcon
  || item.cost.width <= 0
  || item.costIcon.width <= 0
  || !item.cost.resource
  || item.cost.left >= item.card.left + item.card.width / 2
));
record(
  'cards-show-resource-cost-on-left',
  inspectedCards.length > 0 && costFailures.length === 0,
  { inspected: inspectedCards.length, failureCount: costFailures.length, failures: costFailures.slice(0, 2) },
);

const typeFailures = inspectedCards.filter((item) => (
  !item.type
  || item.type.width <= 0
  || !item.type.function
  || item.type.backgroundImage === 'none'
  || item.type.left < item.card.left + item.card.width / 2
));
record(
  'cards-show-function-info-on-right',
  inspectedCards.length > 0 && typeFailures.length === 0,
  { inspected: inspectedCards.length, failureCount: typeFailures.length, failures: typeFailures.slice(0, 2) },
);

await physicalClick('#drawer-close');
await waitFor(`!document.querySelector('.card-drawer.open')`, 'closed card drawer');
const reopenedClick = await physicalClick('#swap-card-btn');
await delay(100);
const drawerReopened = await evaluate(`document.querySelector('.card-drawer')?.classList.contains('open')`);
record(
  'swap-card-button-reopens-after-close',
  reopenedClick && drawerReopened,
  { reopenedClick, drawerReopened },
);
if (!drawerReopened) throw new Error('Swap-card drawer could not reopen after closing');
await physicalClick('#drawer-close');
await waitFor(`!document.querySelector('.card-drawer.open')`, 'closed reopened card drawer');

const swapToggleCycles = [];
for (let cycle = 1; cycle <= 20; cycle += 1) {
  const openClick = await physicalClick('#swap-card-btn');
  await delay(25);
  const opened = await evaluate(`document.querySelector('.card-drawer')?.classList.contains('open')`);
  const closeClick = opened ? await physicalClick('#drawer-close') : false;
  await delay(25);
  const closed = await evaluate(`!document.querySelector('.card-drawer')?.classList.contains('open')`);
  swapToggleCycles.push({ cycle, openClick, opened, closeClick, closed });
  if (!openClick || !opened || !closeClick || !closed) break;
}
record(
  'swap-card-drawer-survives-20-physical-toggle-cycles',
  swapToggleCycles.length === 20
    && swapToggleCycles.every((cycle) => cycle.openClick && cycle.opened && cycle.closeClick && cycle.closed),
  { cyclesCompleted: swapToggleCycles.length, lastCycle: swapToggleCycles.at(-1) },
);

async function inspectTool(action, pageSelector) {
  const clicked = await evaluate(`(() => {
    const button = document.querySelector('.bottom-btn[data-action=${action}]');
    if (!button) return false;
    button.click();
    return true;
  })()`);
  if (!clicked) return { clicked, action };
  await waitFor(`document.querySelector('.room-tool-overlay')`, `${action} overlay`);
  await delay(100);
  const state = await evaluate(`(() => {
    const room = document.querySelector('.game-room');
    const overlay = document.querySelector('.room-tool-overlay');
    const surface = overlay?.querySelector('.room-tool-surface');
    const page = overlay?.querySelector('${pageSelector}');
    const rect = (element) => {
      if (!element) return null;
      const value = element.getBoundingClientRect();
      return {
        left: value.left,
        top: value.top,
        right: value.right,
        bottom: value.bottom,
        width: value.width,
        height: value.height,
      };
    };
    const pageRect = page.getBoundingClientRect();
    const structuralSelectors = '${action}' === 'bag'
      ? ['.bag-header', '.bag-mode-tabs', '.bag-toolbar', '.bag-body', '.bag-grid', '.bag-detail']
      : ['.smithy-header', '.smithy-tabs', '.smithy-body', '.smithy-layout', '.smithy-craft-layout', '.starup-layout'];
    const structuralRegions = structuralSelectors.flatMap((selector) => (
      [...page.querySelectorAll(selector)].map((element) => {
        const value = element.getBoundingClientRect();
        return {
          selector,
          rect: {
            left: value.left,
            top: value.top,
            right: value.right,
            bottom: value.bottom,
            width: value.width,
            height: value.height,
          },
          overflowX: element.scrollWidth - element.clientWidth,
          overflowY: element.scrollHeight - element.clientHeight,
        };
      })
    ));
    const structuralOverflows = structuralRegions.filter((region) => {
      const value = region.rect;
      return value.left < pageRect.left - 2
        || value.top < pageRect.top - 2
        || value.right > pageRect.right + 2
        || value.bottom > pageRect.bottom + 2;
    });
    const horizontalOverflows = structuralRegions.filter((region) => (
      ['.bag-grid', '.bag-detail', '.smithy-layout', '.smithy-craft-layout', '.starup-layout']
        .includes(region.selector)
      && region.overflowX > 2
    ));
    const visibleDescendants = [...page.querySelectorAll('*')].filter((element) => {
      const style = getComputedStyle(element);
      const value = element.getBoundingClientRect();
      return style.display !== 'none'
        && style.visibility !== 'hidden'
        && Number(style.opacity) > 0
        && value.width > 0
        && value.height > 0;
    });
    return {
      action: '${action}',
      room: rect(room),
      overlay: rect(overlay),
      surface: rect(surface),
      page: rect(page),
      surfaceOverflowX: surface ? surface.scrollWidth - surface.clientWidth : null,
      surfaceOverflowY: surface ? surface.scrollHeight - surface.clientHeight : null,
      pageDisplay: page ? getComputedStyle(page).display : null,
      pageVisibility: page ? getComputedStyle(page).visibility : null,
      visibleDescendantCount: visibleDescendants.length,
      structuralRegions,
      structuralOverflowCount: structuralOverflows.length,
      structuralOverflows,
      horizontalOverflowCount: horizontalOverflows.length,
      horizontalOverflows,
    };
  })()`);
  const toolScreenshot = await command('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
  });
  const toolScreenshotPath = path.resolve(`scripts/output/battle-ready-room-${action}.png`);
  fs.writeFileSync(toolScreenshotPath, Buffer.from(toolScreenshot.data, 'base64'));
  await evaluate(`(() => {
    const overlay = document.querySelector('.room-tool-overlay');
    const close = overlay?.querySelector('.room-tool-close, [data-action=close], .close-btn');
    if (close) close.click();
    else overlay?.remove();
  })()`);
  await delay(50);
  return { clicked, screenshotPath: toolScreenshotPath, ...state };
}

function toolLooksHealthy(tool) {
  if (!tool.clicked || !tool.room || !tool.overlay || !tool.surface || !tool.page) return false;
  const withinRoom = tool.surface.left >= tool.room.left - 1
    && tool.surface.top >= tool.room.top - 1
    && tool.surface.right <= tool.room.right + 1
    && tool.surface.bottom <= tool.room.bottom + 1;
  return withinRoom
    && tool.surface.width >= 400
    && tool.surface.height >= 300
    && tool.page.width > 0
    && tool.page.height > 0
    && tool.pageDisplay !== 'none'
    && tool.pageVisibility !== 'hidden'
    && tool.surfaceOverflowX <= 2
    && tool.structuralOverflowCount === 0
    && tool.horizontalOverflowCount === 0;
}

const bag = await inspectTool('bag', '.bag-page');
record('bag-tool-layout-is-visible-and-contained', toolLooksHealthy(bag), bag);
const smithy = await inspectTool('smithy', '.smithy-page');
record('smithy-tool-layout-is-visible-and-contained', toolLooksHealthy(smithy), smithy);

await delay(150);
record(
  'no-console-errors',
  runtimeErrors.length === 0 && consoleErrors.length === 0,
  { runtimeErrors, consoleErrors },
);
record(
  'no-failed-network-responses',
  failedResponses.length === 0,
  { failedResponses },
);

const screenshot = await command('Page.captureScreenshot', {
  format: 'png',
  captureBeyondViewport: false,
});
fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
fs.writeFileSync(screenshotPath, Buffer.from(screenshot.data, 'base64'));

socket.close();

const failures = checks.filter((check) => !check.pass);
console.log(JSON.stringify({
  viewport,
  reproduction: [
    'Open the main city',
    'Click 游戏大厅',
    'Wait for the battle ready room',
    'Measure camps, VS, and action regions',
    'Open 换卡 and click 植物, then 怪物',
    'Inspect visible card cost/function metadata',
    'Open 背包, close it, then open 打造',
  ],
  checks,
  failureCount: failures.length,
  screenshotPath,
}, null, 2));

if (failures.length > 0) process.exitCode = 1;

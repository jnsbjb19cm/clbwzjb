import assert from 'node:assert/strict';
import { installPvpGameplayFinal } from '../server/battle/PvpGameplayInstall.js';
import { installPvpCombatPolishFinal } from '../server/battle/PvpCombatPolishFinal.js';
import { PvpBattle } from '../server/battle/PvpBattle.js';
import { getPvpCardDb } from '../server/battle/PvpCardDb.js';

// 精确复现 server/index.js 中会影响 deploy 的真实安装顺序。
installPvpGameplayFinal();
installPvpCombatPolishFinal();

const db = getPvpCardDb();
const battle = new PvpBattle({
  roomId: 2026081901,
  teamBlue: [{ userId: 1, nickname: 'blue' }],
  teamRed: [{ userId: 2, nickname: 'red' }],
  db,
});
for (const userId of [1, 2]) {
  const resource = battle.resourcesOf(userId);
  resource.sun = 999;
  resource.food = 999;
}

const first = battle.deploy(1, { cardId: 3, lane: 0, col: 0 });
assert.equal(first.unit.cardId, 3);
assert.throws(
  () => battle.deploy(1, { cardId: 5, lane: 0, col: 0 }),
  /已有己方可移动|已有.*可移动/,
  '生产安装顺序下，可移动卡应沿用原规则：同格已有己方可移动单位时不能再放第二个',
);

const ownFixed = battle.deploy(1, { cardId: 1, lane: 1, col: 1 });
assert.equal(ownFixed.unit.cardId, 1);
const movableOnFixed = battle.deploy(1, { cardId: 3, lane: 1, col: 1 });
assert.equal(movableOnFixed.unit.cardId, 3, '己方不可移动卡不阻止可移动卡按原规则放置');

const blueEdgeFixed = battle.deploy(1, { cardId: 1, lane: 3, col: 4 });
assert.equal(blueEdgeFixed.unit.cardId, 1, '生产安装顺序下，蓝方不可移动卡应允许己方5x5边缘 col=4');
assert.throws(
  () => battle.deploy(1, { cardId: 1, lane: 3, col: 5 }),
  /己方5列|己方半场|5列/,
  '生产安装顺序下，蓝方不可移动卡不得越出己方5x5',
);

const redEdgeFixed = battle.deploy(2, { cardId: 1, lane: 3, col: 7 });
assert.equal(redEdgeFixed.unit.cardId, 1, '生产安装顺序下，红方不可移动卡应允许己方5x5边缘 col=7');
assert.throws(
  () => battle.deploy(2, { cardId: 1, lane: 3, col: 6 }),
  /己方5列|己方半场|5列/,
  '生产安装顺序下，红方不可移动卡不得越出己方5x5',
);

assert.throws(
  () => battle.deploy(1, { cardId: 2, lane: 3, col: 4 }),
  /不可移动|已有/,
  '生产安装顺序下，同格已有不可移动卡仍必须阻止第二张普通不可移动卡',
);

console.log('Production placement install-order regression: PASS');
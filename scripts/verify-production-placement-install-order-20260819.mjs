import assert from 'node:assert/strict';
import { installPvpGameplayFinal } from '../server/battle/PvpGameplayInstall.js';
import { installPvpCombatPolishFinal } from '../server/battle/PvpCombatPolishFinal.js';
import { PvpBattle } from '../server/battle/PvpBattle.js';
import { getPvpCardDb } from '../server/battle/PvpCardDb.js';

// 精确复现 server/index.js 中会覆盖 deploy 的前两段真实安装顺序。
installPvpGameplayFinal();
installPvpCombatPolishFinal();

const db = getPvpCardDb();
const battle = new PvpBattle({
  roomId: 2026081901,
  teamBlue: [{ userId: 1, nickname: 'blue' }],
  teamRed: [{ userId: 2, nickname: 'red' }],
  db,
});
const resource = battle.resourcesOf(1);
resource.sun = 999;
resource.food = 999;

const first = battle.deploy(1, { cardId: 3, lane: 0, col: 0 });
const second = battle.deploy(1, { cardId: 5, lane: 0, col: 0 });
assert.equal(first.unit.cardId, 3);
assert.equal(second.unit.cardId, 5, '生产安装顺序下，同格第二个可移动卡也必须允许');

const fixedAnywhere = battle.deploy(1, { cardId: 1, lane: 3, col: 8 });
assert.equal(fixedAnywhere.unit.cardId, 1, '生产安装顺序下，不可移动卡不得被旧己方五列规则恢复');

assert.throws(
  () => battle.deploy(1, { cardId: 2, lane: 3, col: 8 }),
  /不可移动|已有/,
  '生产安装顺序下，同格已有不可移动卡仍必须阻止第二张普通不可移动卡',
);

console.log('Production placement install-order regression: PASS');

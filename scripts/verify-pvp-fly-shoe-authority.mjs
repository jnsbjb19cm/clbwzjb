import assert from 'node:assert/strict';
import { getPvpCardDb } from '../server/battle/PvpCardDb.js';
import { PvpBattle } from '../server/battle/PvpBattle.js';
import { installPvpGameplayFinal } from '../server/battle/PvpGameplayInstall.js';
import { installPvpCombatPolishFinal } from '../server/battle/PvpCombatPolishFinal.js';
import { BattleUnit } from '../src/battle/BattleUnit.js';
import { unitAnimPlayer } from '../src/battle/UnitAnimPlayer.js';

// 与 server/index.js 的生产安装链一致：基础 gameplay 先装，snapshot/动画装饰随后装。
installPvpGameplayFinal();
installPvpCombatPolishFinal();

const db = getPvpCardDb();
const battle = new PvpBattle({
  roomId: 23023,
  teamBlue: [{ userId: 1, nickname: 'blue' }],
  teamRed: [{ userId: 2, nickname: 'red' }],
  db,
});

battle.engine.units = [];
const shoe = new BattleUnit({ card: db.getById(23), lane: 2, col: 4, team: 'player' });
const target = new BattleUnit({ card: db.getById(5), lane: 2, col: 4.5, team: 'enemy' });
shoe.uid = 23001;
target.uid = 23002;
battle.engine.units.push(shoe, target);

assert.equal(
  unitAnimPlayer.hasAnimState(23, 'secondAttackStatus'),
  false,
  'test precondition: real headless server must not depend on loading client animation packs',
);

const triggered = battle.engine.tryFirstContactStun(shoe);
assert.equal(triggered, true, 'headless authority must resolve Flying Shoe first contact');
assert.equal(shoe._firstContactStun, true, 'server must authoritatively mark first contact consumed');
assert.ok(target.stunnedUntil >= battle.engine.time + 2.49, 'server must authoritatively apply the 2.5s stun');
assert.equal(
  shoe._forcedAnimState,
  'secondAttackStatus',
  'server must publish the Flying Shoe special animation state even without client animation assets',
);
assert.equal(
  shoe._forcedAnimStartedAt,
  battle.engine.time,
  'special animation start time must be authoritative, not packet-receipt time',
);
assert.ok(shoe._forcedAnimUntil > battle.engine.time, 'special animation window must be visible in snapshots');

const publicUnit = battle.publicUnit(shoe);
assert.equal(publicUnit.animState, 'secondAttackStatus', 'production PVP snapshot decoration must expose the special state');
assert.ok(Number(publicUnit.forcedToken) > 0, 'PVP snapshot must expose a forcedToken for client reconciliation');

console.log('PVP Flying Shoe headless authority regression: PASS');

import assert from 'node:assert/strict';
import { getPvpCardDb } from '../server/battle/PvpCardDb.js';
import { PvpBattle } from '../server/battle/PvpBattle.js';
import { installPvpGameplayFinal } from '../server/battle/PvpGameplayInstall.js';
import { installPvpCombatPolishFinal } from '../server/battle/PvpCombatPolishFinal.js';
import { installPvpSpecialSymmetryFinal } from '../server/battle/PvpSpecialSymmetryFinal.js';
import { installPvpBaseDamageSymmetryFinal } from '../server/battle/PvpBaseDamageSymmetryFinal.js';
import { installPvpRound2Gameplay } from '../server/battle/PvpRound2Gameplay.js';
import { BattleUnit } from '../src/battle/BattleUnit.js';

installPvpGameplayFinal();
installPvpCombatPolishFinal();
installPvpSpecialSymmetryFinal();
installPvpBaseDamageSymmetryFinal();
installPvpRound2Gameplay();

const db = getPvpCardDb();
const battle = new PvpBattle({
  roomId: 602,
  teamBlue: [{ userId: 1, nickname: '蓝方' }],
  teamRed: [{ userId: 2, nickname: '红方' }],
  db,
});

battle.tick(0.05);
const barriers = battle.engine.units.filter((unit) => unit.pvpNeutral && unit.cardId === 1000);
assert.equal(barriers.length, 10, '中间两列应有10个冰山');
for (const barrier of barriers) {
  assert.equal(barrier.maxHp, 220, '中立冰山生命上限应为220');
  assert.equal(barrier.hp, 220, '中立冰山初始生命应为220');
}

const barrier = barriers[0];
const redAttacker = new BattleUnit({
  card: db.getById(5),
  lane: barrier.lane,
  col: barrier.col + 1,
  team: 'enemy',
});
redAttacker.uid = 900001;
redAttacker.pvpOwnerUserId = 2;
redAttacker.atk = 20;
battle.engine.units.push(redAttacker);
barrier.hp = 1;
battle.engine.applyCardHit(redAttacker, barrier, 20, { ranged: false });

const spirit = battle.engine.units.find((unit) => unit.__pvpBarrierSummon && unit.cardId === 1005);
assert.ok(spirit, '冰山被击碎后应召唤冰精灵');
assert.equal(spirit.team, 'enemy', '最后一击为红方时精灵应归红方');
assert.equal(spirit.pvpOwnerUserId, 2, '精灵应记录最后一击玩家');
assert.equal(spirit.maxHp, 220, '精灵生命上限应为220');
assert.equal(spirit.hp, 220, '精灵初始生命应为220');
assert.equal(spirit.atk, 8, '精灵攻击应为8');

spirit.moveSpeed = 0;
spirit.atkTimer = 999;
const blueTarget = new BattleUnit({
  card: db.getById(2),
  lane: spirit.lane,
  col: spirit.col,
  team: 'player',
});
blueTarget.uid = 900002;
blueTarget.hp = 1000;
blueTarget.maxHp = 1000;
battle.engine.units.push(blueTarget);
battle.tick(1.05);
assert.ok(blueTarget.slowedUntil > battle.engine.time, '冰精灵3×3范围应持续减速敌方单位');

const snapshot = battle.snapshot();
const wallData = snapshot.units.find((unit) => unit.pvpNeutral && unit.cardId === 1000);
const spiritData = snapshot.units.find((unit) => unit.neutralSpirit && unit.cardId === 1005);
assert.equal(wallData?.maxHp, 220, '权威快照应发送220墙血量');
assert.equal(spiritData?.maxHp, 220, '权威快照应发送220精灵血量');
assert.equal(spiritData?.atk, 8, '权威快照应发送8点精灵攻击');
assert.deepEqual(snapshot.neutralBarrierRule, {
  hp: 220,
  summonHp: 220,
  summonAtk: 8,
  ownership: 'last-hit-team',
});

console.log('PVP round-two gameplay verification passed.');

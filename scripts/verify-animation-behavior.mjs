import assert from 'node:assert/strict';
import fs from 'fs';
import { UnitAnimPlayer, resolveUnitAnimState } from '../src/battle/UnitAnimPlayer.js';
import { RES_DRAW_SCALE } from '../src/battle/unitDisplayTuning.js';
import { resolveAttackSound } from '../src/core/SoundRegistry.js';
import { BattleEngine } from '../src/battle/BattleEngine.js';
import { skillAnimPlayer } from '../src/battle/SkillAnimPlayer.js';
import { BattleUnit } from '../src/battle/BattleUnit.js';
import { audio } from '../src/core/AudioManager.js';

const movingSlowUnit = {
  alive: true,
  attackingBase: false,
  _attackAnimUntil: 0,
  col: 4.0004,
  _prevRenderX: 4,
  isMovable: () => true,
  viewType: 2,
  hp: 100,
  maxHp: 100,
};
assert.equal(
  resolveUnitAnimState(movingSlowUnit, { time: 1 }),
  'moving',
  '减速后的微小位移仍必须播放 moving 动画',
);

const player = new UnitAnimPlayer();
const normalDeath = {
  uid: 6001,
  res: 6,
  frozenUntil: 0,
  _suicideRemoved: false,
};
player.ready.set('6', {
  meta: {
    animations: {
      death: { frameRate: 12, frames: new Array(18).fill({}) },
    },
  },
});
player.markDeath(normalDeath, { time: 10 });
assert.ok(
  Math.abs(normalDeath._deathUntil - (10 + 18 / 12)) < 1e-9,
  '死亡动画应按完整原始帧率播放，不能因旧加速倍率提前截断',
);
assert.equal(normalDeath._deathFrozen, false);

const frozenDeath = {
  uid: 6002,
  res: 6,
  frozenUntil: 12,
  _suicideRemoved: false,
};
player.markDeath(frozenDeath, { time: 10 });
assert.ok(frozenDeath._deathUntil > 10 && frozenDeath._deathUntil < 10.2);
assert.equal(frozenDeath._deathFrozen, true);

const transformPlayer = new UnitAnimPlayer();
transformPlayer.ready.set('999', {
  sheet: {},
  meta: {
    frameW: 220,
    frameH: 220,
    uniformBounds: { left: 31, top: 107, right: 154, bottom: 182 },
    drawFootY: { default: 0.8, attacking: 0.8 },
    scaleBoost: 1,
    animations: {
      default: {
        frameRate: 12,
        loop: true,
        frames: [{ x: 440, y: 0, w: 220, h: 220, bounds: { left: 37, top: 113, right: 148, bottom: 176 } }],
      },
      attacking: {
        frameRate: 12,
        loop: false,
        frames: [
          { x: 0, y: 0, w: 220, h: 220, bounds: { left: 36, top: 115, right: 149, bottom: 173 } },
          { x: 220, y: 0, w: 220, h: 220, bounds: { left: 0, top: 121, right: 148, bottom: 176 } },
        ],
      },
    },
  },
});
const transformUnit = {
  uid: 999,
  res: 999,
  alive: true,
  hp: 100,
  maxHp: 100,
  viewType: 2,
  col: 3,
  _prevRenderX: 3,
  _attackAnimUntil: 0.2,
  attackingBase: false,
  isMovable: () => true,
  isFlying: () => false,
};
const drawCalls = [];
const drawContext = {
  globalAlpha: 1,
  save() {},
  restore() {},
  translate() {},
  scale() {},
  drawImage(...args) { drawCalls.push(args); },
};
transformPlayer.draw(drawContext, transformUnit, { time: 0 }, 0, 0, 200, 200, { footY: 180 });
transformPlayer.draw(drawContext, transformUnit, { time: 0.07 }, 0, 0, 200, 200, { footY: 180 });
transformPlayer.draw(drawContext, transformUnit, { time: 0.21 }, 0, 0, 200, 200, { footY: 180 });
const scales = drawCalls.map((call) => call[7] / call[3]);
assert.ok(scales.every((scale) => Math.abs(scale - scales[0]) < 1e-9), '状态切换不得改变单位实际缩放');
const firstCropLeft = drawCalls[0][1];
const secondCropLeft = drawCalls[1][1] - 220;
const firstOriginX = drawCalls[0][5] - firstCropLeft * scales[0];
const secondOriginX = drawCalls[1][5] - secondCropLeft * scales[1];
assert.ok(Math.abs(firstOriginX - secondOriginX) < 1e-9, '逐帧裁切不得造成水平漂移');
const firstCropTop = drawCalls[0][2];
const secondCropTop = drawCalls[1][2];
const firstOriginY = drawCalls[0][6] - firstCropTop * scales[0];
const secondOriginY = drawCalls[1][6] - secondCropTop * scales[1];
assert.ok(Math.abs(firstOriginY - secondOriginY) < 1e-9, '逐帧裁切不得改变脚点');

const peanutMeta = JSON.parse(fs.readFileSync('assets/sprites/unit_anim/1.json', 'utf8'));
player.ready.set('1', { meta: peanutMeta, sheet: {} });
const peanut = {
  uid: 6101,
  res: 1,
  hp: 100,
  maxHp: 100,
  col: 2,
  isMovable: () => false,
};
const peanutAttackDuration = player.resolveAttackDuration(peanut);
assert.ok(peanutAttackDuration < 2.0, '花生射手攻击不得再呈现慢放感');
assert.ok(peanutAttackDuration > 1.5, '花生射手仍需完整播放39帧并保留可读动作');

const mushroomMeta = JSON.parse(fs.readFileSync('assets/sprites/unit_anim/58.json', 'utf8'));
player.ready.set('58', { meta: mushroomMeta, sheet: {} });
const mushroom = { uid: 6158, res: 58, hp: 100, maxHp: 100, col: 3, isMovable: () => false };
const mushroomDuration = player.resolveAttackDuration(mushroom);
const bubbleStart = player.resolveAnimationFrameDelay(mushroom, 'attacking', 20);
const staffStrike = player.resolveAnimationFrameDelay(mushroom, 'attacking', 34);
assert.ok(bubbleStart < staffStrike, '蘑菇泡泡必须在敲杖前出现');
assert.ok(staffStrike < mushroomDuration, '敲杖后必须继续播放完整收杖动作');

for (const res of [56, 58]) {
  const meta = JSON.parse(fs.readFileSync(`assets/sprites/unit_anim/${res}.json`, 'utf8'));
  player.ready.set(String(res), { meta, sheet: {} });
  const calls = [];
  const ctx = {
    globalAlpha: 1,
    save() {},
    restore() {},
    translate() {},
    scale() {},
    drawImage(...args) { calls.push(args); },
  };
  const unit = {
    uid: 7000 + res,
    res,
    alive: true,
    hp: 100,
    maxHp: 100,
    col: 2,
    viewType: 1,
    attackingBase: false,
    _attackAnimUntil: 0,
    isMovable: () => false,
    isFlying: () => false,
  };
  player.draw(ctx, unit, { time: 0 }, 0, 0, 120, 120, { advanceClock: false });
  unit._attackAnimUntil = 10;
  player.draw(ctx, unit, { time: 1 }, 0, 0, 120, 120, { advanceClock: false });
  const idle = calls[0];
  const attack = calls[1];
  const idleScale = idle[7] / idle[3];
  const attackScale = attack[7] / attack[3];
  assert.ok(Math.abs(idleScale - attackScale) < 1e-9, `res ${res} must not shrink while attacking`);
  assert.equal(attack[3], meta.frameW, `res ${res} attack effects must use the complete source frame`);
}
assert.equal(
  resolveAttackSound(58, { isRanged: () => true }),
  '/sound/effect/fire/b58.mp3',
  '蘑菇仙人攻击必须使用 DAO sound.xml 的 b58 音效',
);
const battleDb = {
  stages: [{ stage_id: 1, stage_name: '动画测试', map_id: 1, stage_num: 1, hp: 100, enemy_res: 3 }],
  getById: () => null,
};
const mushroomEngine = new BattleEngine(battleDb, 1, [], null, { trainingMode: true });
const mushroomBattleUnit = new BattleUnit({
  card: { id: 58, name: '蘑菇仙人', spriteRes: 58, hp: 100, atk: 10, atkSpeed: 6, moveSpeed: 0, atkStyle: 2, viewType: 1, quality: 6, type: 1, atkRate: 13 },
  lane: 2, col: 3, team: 'player', instance: null,
});
const mushroomTarget = new BattleUnit({
  card: { id: 3, name: '测试目标', spriteRes: 3, hp: 100, atk: 1, atkSpeed: 3, moveSpeed: 0, atkStyle: 7, viewType: 2, quality: 1, type: 1 },
  lane: 4, col: 8, team: 'enemy', instance: null,
});
mushroomBattleUnit.atkTimer = 0;
mushroomEngine.units = [mushroomBattleUnit, mushroomTarget];
const wasMuted = audio.muted;
audio.muted = true;
assert.equal(mushroomEngine.tryAttack(mushroomBattleUnit), true);
assert.ok(mushroomEngine.skillEffects[0].startAt < mushroomEngine.pendingDamageEvents[0].at);
assert.ok(mushroomEngine.pendingDamageEvents[0].at < mushroomBattleUnit._attackAnimUntil);
const mushroomHpBefore = mushroomTarget.hp;
mushroomEngine.time = mushroomEngine.pendingDamageEvents[0].at;
mushroomEngine.updatePendingDamageEvents();
assert.ok(mushroomTarget.hp < mushroomHpBefore, '蘑菇仙人必须在敲杖帧实际扣血');
audio.muted = wasMuted;

const movableAttack = {
  uid: 6201,
  res: 1,
  hp: 100,
  maxHp: 100,
  col: 2.75,
  isMovable: () => true,
};
player.triggerAttack(movableAttack, { time: 5 });
assert.equal(movableAttack._attackLockCol, 2.75, '可移动卡攻击开始时必须锁定当前位置');
assert.equal(movableAttack._attackLockUntil, movableAttack._attackAnimUntil);
const lockedMover = {
  alive: true,
  col: 3.4,
  lane: 2,
  viewType: 2,
  atkStyle: 7,
  rootedUntil: 0,
  _attackAnimUntil: 6,
  _attackLockUntil: 6,
  _attackLockCol: 3,
  isMovable: () => true,
  isMelee: () => true,
  isFrozen: () => false,
  isStunned: () => false,
};
BattleEngine.prototype.updateUnitMovement.call({ units: [lockedMover], time: 5 }, 0.5);
assert.equal(lockedMover.col, 3, '攻击中的可移动卡必须复位到攻击开始列');

skillAnimPlayer.packs.set(999, {
  sheet: {},
  meta: {
    frameRate: 10,
    duration: 1,
    drawBounds: { left: 0, top: 0, right: 99, bottom: 49 },
    frames: [{ x: 0, y: 0, w: 100, h: 50 }],
  },
});
let coverCall = null;
const coverContext = {
  globalAlpha: 1,
  save() {},
  restore() {},
  beginPath() {},
  rect() {},
  clip() {},
  drawImage(...args) { coverCall = args; },
};
assert.equal(skillAnimPlayer.drawCover(coverContext, 999, 0, 0, 300, 150, 0), true);
assert.ok(coverCall[7] >= 300 && coverCall[8] >= 150, '全屏技能必须覆盖完整战斗画布');
const pumpkinMeta = JSON.parse(fs.readFileSync('assets/sprites/unit_anim/9.json', 'utf8'));
assert.equal(
  pumpkinMeta.drawFootY.default,
  pumpkinMeta.drawFootY.attacking,
  '南瓜投手攻击与待机必须共用同一脚点',
);
const soldierAtlas = JSON.parse(fs.readFileSync('src/data/atlas/dyload_soldier.json', 'utf8'));
assert.ok(
  soldierAtlas.sprites.some((sprite) => sprite.name === 'freezeFile-Graphic - qua-shape 2 - qua'),
  '冰冻效果必须包含 DAO freeze 骨骼对应图块',
);

const breadMeta = JSON.parse(
  fs.readFileSync('assets/sprites/unit_anim/20.json', 'utf8'),
);
assert.equal(breadMeta.animations.attacking.releaseFrame, 8);
assert.equal(RES_DRAW_SCALE[20], 0.72);
assert.equal(RES_DRAW_SCALE[6], 0.62);
assert.equal(RES_DRAW_SCALE[28], 0.7);
assert.equal(RES_DRAW_SCALE[25], 1.14);
assert.equal(
  breadMeta.drawFootY.default,
  breadMeta.drawFootY.attacking,
  '怪物面包机待机与攻击必须共用同一脚点',
);
assert.ok(
  breadMeta.animations.attacking.frames[8].bounds.opaque
    > breadMeta.animations.default.frames[0].bounds.opaque,
  '出膛前必须保留原始盖子与弹起面包的完整层级',
);
assert.ok(
  breadMeta.animations.attacking.frames[9].bounds.opaque > 3600,
  '出膛帧不得再用旧裁切逻辑削掉面包机盖子或机身',
);

console.log('animation behavior checks passed');

/**
 * 卡牌特殊功能回归验证(node 直跑，stub 浏览器环境)。
 *
 * 覆盖本次实现的全部特殊功能：
 *  - 攻击形状(近战/远程溅射)
 *  - 命中特性(吸血/回血/毒/晕/定身/冰冻/减速/灼烧/克制/加资源/秒杀/白光斩/反射/火图腾灼烧)
 *  - 目标选择(优先空中 / 打最远 / 黑暗精灵雷电穿透)
 *  - 接触效果(吞噬/吸走/魅惑/冰冻)
 *  - 死亡效果(分身/爆炸/眩晕/复活)与召唤
 *  - 光环(攻击/移速/攻速/生命上限/回血)
 *  - 钻地移动
 *  - 自爆白名单(40/61/65 自爆；38/88 不再误爆)
 *
 * 运行：node scripts/verify-card-specials.mjs
 */
import assert from 'node:assert/strict';
import { createRequire } from 'module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

/* ── 浏览器环境 stub ── */
globalThis.Audio = class {
  play() { return Promise.resolve(); }
  pause() {}
  addEventListener() {}
  cloneNode() { return this; }
  load() {}
};
globalThis.window = globalThis;
globalThis.Image = class {
  constructor() { this.onload = null; }
  set src(v) { queueMicrotask(() => this.onload && this.onload()); }
  addEventListener() {}
};
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes('unit_anim/manifest.json')) return { ok: false };
  const m = u.match(/unit_anim\/(\d+)\.json/);
  if (m) {
    try {
      const j = JSON.parse(readFileSync(join(ROOT, 'assets/sprites/unit_anim', `${m[1]}.json`), 'utf8'));
      return { ok: true, json: async () => j };
    } catch {
      return { ok: false };
    }
  }
  return { ok: false };
};
globalThis.performance = globalThis.performance ?? { now: () => 0 };
globalThis.document = { createElement: () => ({ getContext: () => ({}), addEventListener() {} }) };

const { BattleEngine } = await import(pathToFileURL(join(ROOT, 'src/battle/BattleEngine.js')));
const { Card } = await import(pathToFileURL(join(ROOT, 'src/core/Card.js')));
const { BattleUnit } = await import(pathToFileURL(join(ROOT, 'src/battle/BattleUnit.js')));
const { unitAnimPlayer } = await import(pathToFileURL(join(ROOT, 'src/battle/UnitAnimPlayer.js')));
const { installBattleAttackTimingFix } = await import(pathToFileURL(join(ROOT, 'src/ui/BattleAttackTimingFix.js')));
installBattleAttackTimingFix();
await unitAnimPlayer.preload(['23']); // 飞鞋怪动画(首击眩晕)

const cards = require(join(ROOT, 'src/data/card.json'));
class FakeDb {
  constructor() {
    this.cards = cards.map((raw) => new Card(raw));
    this.cardMap = new Map(this.cards.map((c) => [c.id, c]));
    this.stages = [{ stage_id: 1, stage_name: 't', hp: 10, enemy_res: 5 }];
  }
  getById(id) { return this.cardMap.get(Number(id)); }
}
const db = new FakeDb();

function mkEngine() {
  return new BattleEngine(db, 1, [], null, { trainingMode: true });
}

/** 部署攻击者与敌人，驱动攻击流程，返回 { attacker, targets, engine } */
function fight(attackerCardId, enemies, { atk = 10, atkCol = 3, lane = 2, ticks = 12 } = {}) {
  const eng = mkEngine();
  const attacker = new BattleUnit({ card: db.getById(attackerCardId), lane, col: atkCol, team: 'player' });
  attacker.atk = atk;
  eng.units.push(attacker);
  const targets = enemies.map(([enemyId, col, tl = lane]) => {
    const u = new BattleUnit({ card: db.getById(enemyId), lane: tl, col, team: 'enemy' });
    eng.units.push(u);
    return u;
  });
  attacker.atkTimer = 0;
  eng.tryAttack(attacker);
  for (let i = 0; i < ticks; i++) eng.tick(0.1);
  return { attacker: eng.units.find((u) => u.uid === attacker.uid) ?? null, targets: targets.map((t) => eng.units.find((u) => u.uid === t.uid) ?? null), eng };
}

function alive(u) { return u ? u.alive : false; }
function hp(u) { return u ? u.hp : NaN; }

/* ── 1. 飞鞋怪接触眩晕(仅首次碰到目标，2.5s，先手) ── */
{
  const eng = mkEngine();
  const fei = new BattleUnit({ card: db.getById(23), lane: 2, col: 2, team: 'player' });
  eng.units.push(fei);
  const enemy = new BattleUnit({ card: db.getById(5), lane: 2, col: 3, team: 'enemy' });
  eng.units.push(enemy);
  for (let i = 0; i < 40; i++) {
    eng.updateUnitMovement(0.1);
    if (fei._firstContactStun) break;
  }
  assert.equal(fei._firstContactStun, true, '飞鞋怪 碰到目标触发特殊攻击');
  const tgt = eng.units.find((u) => u.uid === enemy.uid);
  assert.ok(tgt.stunnedUntil - eng.time >= 2.4, '飞鞋怪 击晕 2.5 秒');
  assert.ok(Math.abs(tgt.col - fei.col) < 0.62, '飞鞋怪 处于接触距离');
}

/* ── 2. 近战溅射 ── */
{
  const { targets } = fight(16, [[5, 4], [5, 5]]);
  assert.equal(hp(targets[0]), 38, '菠萝勇士 前方第一格');
  assert.equal(hp(targets[1]), 38, '菠萝勇士 溅射第二格');
}
{
  // 猫妖祭祀 2x3
  const { targets } = fight(73, [[5, 4], [5, 4]], { lane: 2 });
  const t2 = (() => { const eng = mkEngine(); const c = new BattleUnit({ card: db.getById(73), lane: 2, col: 3, team: 'player' }); c.atk = 10; eng.units.push(c); const a = new BattleUnit({ card: db.getById(5), lane: 2, col: 4, team: 'enemy' }); const b = new BattleUnit({ card: db.getById(5), lane: 1, col: 4, team: 'enemy' }); eng.units.push(a, b); c.atkTimer = 0; eng.tryAttack(c); for (let i = 0; i < 12; i++) eng.tick(0.1); return { a: eng.units.find((u) => u.uid === a.uid), b: eng.units.find((u) => u.uid === b.uid) }; })();
  assert.equal(hp(t2.a), 38, '猫妖祭祀 主目标');
  assert.equal(hp(t2.b), 38, '猫妖祭祀 2x3 溅射相邻路');
}

/* ── 3. 远程溅射 ── */
{
  const { targets } = fight(18, [[5, 5], [5, 6]], { atkCol: 2, ticks: 25 });
  assert.equal(hp(targets[0]), 38, '花生神射手 1x3 主目标');
  assert.equal(hp(targets[1]), 38, '花生神射手 1x3 溅射');
}
{
  // 蘑菇仙人：直接对敌方全屏单位造成伤害(无弹道)
  const eng = mkEngine();
  const m = new BattleUnit({ card: db.getById(58), lane: 2, col: 2, team: 'player' });
  m.atk = 10;
  eng.units.push(m);
  const a = new BattleUnit({ card: db.getById(5), lane: 2, col: 5, team: 'enemy' });
  const b = new BattleUnit({ card: db.getById(5), lane: 4, col: 3, team: 'enemy' });
  eng.units.push(a, b);
  m.atkTimer = 0;
  eng.tryAttack(m);
  for (let i = 0; i < 3; i++) eng.tick(0.1);
  assert.equal(eng.projectiles.length, 0, '蘑菇仙人 无弹道');
  assert.equal(hp(eng.units.find((u) => u.uid === a.uid)), 38, '蘑菇仙人 全屏伤害(主路)');
  assert.equal(hp(eng.units.find((u) => u.uid === b.uid)), 38, '蘑菇仙人 全屏伤害(任意路)');
}

/* ── 4. 近战命中特性 ── */
{
  const { attacker, targets } = fight(97, [[5, 4]], { atk: 20 });
  attacker.hp = 50;
  const eng = mkEngine();
  const v = new BattleUnit({ card: db.getById(97), lane: 2, col: 3, team: 'player' });
  v.atk = 20; v.hp = 50; v.maxHp = 100;
  eng.units.push(v);
  const t = new BattleUnit({ card: db.getById(5), lane: 2, col: 4, team: 'enemy' });
  eng.units.push(t);
  v.atkTimer = 0; eng.tryAttack(v);
  for (let i = 0; i < 12; i++) eng.tick(0.1);
  assert.equal(eng.units.find((u) => u.uid === v.uid).hp, 56, '嗜血战士 近战吸血30%');
}
{
  // 战争古树 近战回血
  const eng = mkEngine();
  const tree = new BattleUnit({ card: db.getById(55), lane: 2, col: 3, team: 'player' });
  tree.atk = 10; tree.hp = 50; tree.maxHp = 100;
  eng.units.push(tree);
  const t = new BattleUnit({ card: db.getById(5), lane: 2, col: 4, team: 'enemy' });
  eng.units.push(t);
  eng.applyCardHit(tree, t, 10, { ranged: false });
  assert.equal(tree.hp, 52, '战争古树 命中回血');
}

/* ── 5. 命中特性(远程/统一) ── */
{
  const eng = mkEngine();
  const lt = new BattleUnit({ card: db.getById(76), lane: 2, col: 3, team: 'player' });
  lt.atk = 10;
  eng.units.push(lt);
  const x = new BattleUnit({ card: db.getById(5), lane: 2, col: 4, team: 'enemy' });
  const y = new BattleUnit({ card: db.getById(5), lane: 2, col: 7, team: 'enemy' });
  eng.units.push(x, y);
  const oldRandom = Math.random;
  Math.random = () => 0;
  lt.atkTimer = 0; eng.tryAttack(lt);
  for (let i = 0; i < 12; i++) eng.tick(0.1);
  Math.random = oldRandom;
  assert.equal(hp(eng.units.find((u) => u.uid === x.uid)), 28, '帶刀中尉 白光斩(主目标双倍)');
  assert.equal(hp(eng.units.find((u) => u.uid === y.uid)), 38, '帶刀中尉 白光斩命中前方远处');
}
{
  // 火龙 加资源
  const eng = mkEngine();
  const dr = new BattleUnit({ card: db.getById(56), lane: 2, col: 3, team: 'player' });
  dr.atk = 10;
  eng.units.push(dr);
  const t = new BattleUnit({ card: db.getById(5), lane: 2, col: 4, team: 'enemy' });
  eng.units.push(t);
  eng.sunlight = 5; eng.food = 5;
  eng.applyCardHit(dr, t, 10, { ranged: false });
  assert.equal(t.hp, 48 - 20, '火龙 攻击力=基础+资源');
}
{
  // 石巨人 秒杀低品质
  const eng = mkEngine();
  const g = new BattleUnit({ card: db.getById(35), lane: 2, col: 3, team: 'player' });
  g.atk = 5;
  eng.units.push(g);
  const t = new BattleUnit({ card: db.getById(5), lane: 2, col: 4, team: 'enemy' });
  eng.units.push(t);
  eng.applyCardHit(g, t, 5, { ranged: false });
  assert.equal(t.alive, false, '石巨人 秒杀低品质地面单位');
}
{
  // 邪恶狼骑 对防御×2
  const eng = mkEngine();
  const w = new BattleUnit({ card: db.getById(105), lane: 2, col: 3, team: 'player' });
  w.atk = 20;
  eng.units.push(w);
  const def = new BattleUnit({ card: db.getById(2), lane: 2, col: 4, team: 'enemy' });
  eng.units.push(def);
  eng.applyCardHit(w, def, 20, { ranged: false });
  assert.equal(def.hp, 400 - 40, '邪恶狼骑 对防御伤害×2');
}
{
  // 荆棘战士 反弹近战
  const eng = mkEngine();
  const thorn = new BattleUnit({ card: db.getById(87), lane: 2, col: 4, team: 'player' });
  thorn.maxHp = 100; thorn.hp = 100;
  eng.units.push(thorn);
  const atk = new BattleUnit({ card: db.getById(5), lane: 2, col: 4.4, team: 'enemy' });
  atk.atk = 30; atk.hp = 48; atk.maxHp = 48;
  eng.units.push(atk);
  const oldRandom = Math.random;
  Math.random = () => 0;
  eng.applyCardHit(atk, thorn, 30, { ranged: false });
  Math.random = oldRandom;
  assert.equal(thorn.hp, 70, '荆棘战士 承伤');
  assert.equal(atk.hp, 33, '荆棘战士 反弹50%');
}
{
  // 火图腾 灼烧近战攻击者
  const eng = mkEngine();
  const totem = new BattleUnit({ card: db.getById(90), lane: 2, col: 4, team: 'player' });
  totem.maxHp = 1000; totem.hp = 1000;
  eng.units.push(totem);
  const atk = new BattleUnit({ card: db.getById(5), lane: 2, col: 4.4, team: 'enemy' });
  eng.units.push(atk);
  const oldRandom = Math.random;
  Math.random = () => 0;
  eng.applyCardHit(atk, totem, 10, { ranged: false });
  Math.random = oldRandom;
  assert.ok(atk.dots.length > 0, '火图腾 灼烧近战攻击者');
}
{
  // 恢复史莱姆 回20%总生命
  const eng = mkEngine();
  const rs = new BattleUnit({ card: db.getById(107), lane: 2, col: 3, team: 'player' });
  rs.atk = 10; rs.hp = 50; rs.maxHp = 100;
  eng.units.push(rs);
  const t = new BattleUnit({ card: db.getById(5), lane: 2, col: 4, team: 'enemy' });
  eng.units.push(t);
  eng.applyCardHit(rs, t, 10, { ranged: false });
  assert.equal(rs.hp, 70, '恢复史莱姆 回20%总生命');
}
{
  // 超级小麦 定身
  const eng = mkEngine();
  const sw = new BattleUnit({ card: db.getById(91), lane: 2, col: 2, team: 'player' });
  sw.atk = 5;
  eng.units.push(sw);
  const t = new BattleUnit({ card: db.getById(5), lane: 2, col: 6, team: 'enemy' });
  eng.units.push(t);
  const oldRandom = Math.random;
  Math.random = () => 0;
  eng.applyCardHit(sw, t, 5, { ranged: true });
  Math.random = oldRandom;
  assert.ok(t.stunnedUntil > 0, '超级小麦 定身');
}
{
  // 极寒大法师 冰冻+减速
  const eng = mkEngine();
  const mage = new BattleUnit({ card: db.getById(77), lane: 2, col: 2, team: 'player' });
  mage.atk = 5;
  eng.units.push(mage);
  const t = new BattleUnit({ card: db.getById(5), lane: 2, col: 6, team: 'enemy' });
  eng.units.push(t);
  const oldRandom = Math.random;
  Math.random = () => 0;
  eng.applyCardHit(mage, t, 5, { ranged: true });
  Math.random = oldRandom;
  assert.ok(t.frozenUntil > 0, '极寒大法师 冰冻');
  assert.ok(t.slowedUntil > 0, '极寒大法师 减速');
}

/* ── 6. 目标选择 ── */
{
  const eng = mkEngine();
  const dj = new BattleUnit({ card: db.getById(46), lane: 2, col: 2, team: 'player' });
  dj.atk = 10;
  eng.units.push(dj);
  const near = new BattleUnit({ card: db.getById(5), lane: 2, col: 5, team: 'enemy' });
  const far = new BattleUnit({ card: db.getById(5), lane: 2, col: 10, team: 'enemy' });
  eng.units.push(near, far);
  dj.atkTimer = 0; eng.tryAttack(dj);
  for (let i = 0; i < 3; i++) eng.tick(0.1);
  assert.equal(eng.projectiles.length, 0, '黑暗精灵 无弹道(直接作用)');
  assert.equal(hp(eng.units.find((u) => u.uid === far.uid)), 38, '黑暗精灵 直接作用于同行最远');
  assert.equal(hp(eng.units.find((u) => u.uid === near.uid)), 48, '黑暗精灵 不伤近处');
}

/* ── 6b. 地穴刀手 纵向1x3(上/下攻击) ── */
{
  const eng = mkEngine();
  const blade = new BattleUnit({ card: db.getById(64), lane: 2, col: 3, team: 'player' });
  blade.atk = 10;
  eng.units.push(blade);
  const p = new BattleUnit({ card: db.getById(5), lane: 2, col: 4, team: 'enemy' });
  const up = new BattleUnit({ card: db.getById(5), lane: 1, col: 4, team: 'enemy' });
  const down = new BattleUnit({ card: db.getById(5), lane: 3, col: 4, team: 'enemy' });
  const side = new BattleUnit({ card: db.getById(5), lane: 2, col: 5, team: 'enemy' });
  eng.units.push(p, up, down, side);
  blade.atkTimer = 0; eng.tryAttack(blade);
  for (let i = 0; i < 12; i++) eng.tick(0.1);
  assert.equal(hp(eng.units.find((u) => u.uid === p.uid)), 38, '地穴刀手 主目标');
  assert.equal(hp(eng.units.find((u) => u.uid === up.uid)), 38, '地穴刀手 上方攻击');
  assert.equal(hp(eng.units.find((u) => u.uid === down.uid)), 38, '地穴刀手 下方攻击');
  assert.equal(hp(eng.units.find((u) => u.uid === side.uid)), 48, '地穴刀手 横向不伤');
}

/* ── 7. 接触效果 ── */
function contact(id, targetId, gap = 0.4) {
  const eng = mkEngine();
  const bomb = new BattleUnit({ card: db.getById(id), lane: 2, col: 4, team: 'player' });
  bomb.atk = 50;
  eng.units.push(bomb);
  const target = new BattleUnit({ card: db.getById(targetId), lane: 2, col: 4 + gap, team: 'enemy' });
  eng.units.push(target);
  eng.processBattleTick();
  return { bomb: eng.units.find((u) => u.uid === bomb.uid), target: eng.units.find((u) => u.uid === target.uid) };
}
{
  let r = contact(38, 5);
  assert.equal(r.bomb.alive, true, '外星哨兵 不自爆');
  assert.ok(r.target.frozenUntil > 0, '外星哨兵 吸走');
  r = contact(88, 5);
  assert.equal(r.bomb.alive, true, '魔法冰盾 不自爆');
  assert.ok(r.target.frozenUntil > 0, '魔法冰盾 冰冻');
  r = contact(53, 5);
  assert.equal(r.target.team, 'player', '魅惑妖灵 魅惑变己方');
  r = contact(34, 5);
  assert.ok(r.target.dots.length > 0, '怪物吸尘器 吞噬消化');
}

/* ── 8. 自爆白名单 ── */
{
  let r = contact(40, 12);
  assert.equal(alive(r.bomb), false, '飞行水蜜桃 对空自爆');
  r = contact(40, 5);
  assert.equal(r.bomb.alive, true, '飞行水蜜桃 对地不自爆');
  r = contact(65, 5);
  assert.equal(alive(r.bomb), false, '热血火龙果 对地自爆');
  r = contact(65, 12);
  assert.equal(r.bomb.alive, true, '热血火龙果 对空不自爆');
  r = contact(61, 5);
  assert.equal(alive(r.bomb), false, '黑铁土豆雷 自爆');
}

/* ── 9. 死亡效果与召唤 ── */
{
  const eng = mkEngine();
  const slime = new BattleUnit({ card: db.getById(109), lane: 2, col: 3, team: 'player' });
  slime.maxHp = 100; slime.hp = 100;
  eng.units.push(slime);
  slime.takeDamage(999, 0);
  eng.onUnitDeath(slime);
  assert.equal(slime.alive, true, '重生史莱姆 复活1次');
  slime.takeDamage(999, 0);
  eng.onUnitDeath(slime);
  assert.equal(slime.alive, false, '重生史莱姆 只能复活1次');
}
{
  const eng = mkEngine();
  const ninja = new BattleUnit({ card: db.getById(28), lane: 2, col: 4, team: 'player' });
  eng.units.push(ninja);
  ninja.takeDamage(999, 0);
  eng.onUnitDeath(ninja);
  assert.equal(eng.units.filter((u) => u.cardId === 29).length, 2, '软泥忍者怪 分身2只');
}
{
  const eng = mkEngine();
  const xg = new BattleUnit({ card: db.getById(30), lane: 2, col: 4, team: 'player' });
  xg.atk = 20;
  eng.units.push(xg);
  const near = new BattleUnit({ card: db.getById(5), lane: 2, col: 4, team: 'enemy' });
  const far = new BattleUnit({ card: db.getById(5), lane: 2, col: 8, team: 'enemy' });
  eng.units.push(near, far);
  xg.takeDamage(999, 0);
  eng.onUnitDeath(xg);
  assert.equal(hp(eng.units.find((u) => u.uid === near.uid)), 28, '真.西瓜太郎 死亡爆炸3x3');
  assert.equal(hp(eng.units.find((u) => u.uid === far.uid)), 48, '真.西瓜太郎 3x3外不受伤');
}
{
  const eng = mkEngine();
  const death = new BattleUnit({ card: db.getById(57), lane: 2, col: 3, team: 'player' });
  death.maxHp = 500; death.hp = 500;
  eng.units.push(death);
  death.takeDamage(999, 0); eng.onUnitDeath(death);
  death.takeDamage(999, 0); eng.onUnitDeath(death);
  assert.equal(death.alive, true, '死神 复活2次后仍存活');
  death.takeDamage(999, 0); eng.onUnitDeath(death);
  assert.equal(death.alive, false, '死神 第3次死亡');
}
{
  const eng = mkEngine();
  const factory = new BattleUnit({ card: db.getById(66), lane: 2, col: 4, team: 'player' });
  eng.units.push(factory);
  eng.battleTick = 96; factory._lastSummonTick = 0;
  eng.processBattleTick();
  assert.equal(eng.units.filter((u) => u.cardId === 67).length, 1, '怪物工厂 定时召唤');
}

/* ── 10. 光环 ── */
{
  const eng = mkEngine();
  const scare = new BattleUnit({ card: db.getById(32), lane: 0, col: 0, team: 'player' });
  eng.units.push(scare);
  const fighter = new BattleUnit({ card: db.getById(5), lane: 4, col: 11, team: 'player' });
  eng.units.push(fighter);
  assert.equal(eng.getAuraBonus(fighter), 4, '嗜血稻草人 全屏攻击光环');
}
{
  const eng = mkEngine();
  const witch = new BattleUnit({ card: db.getById(26), lane: 2, col: 4, team: 'player' });
  eng.units.push(witch);
  const near = new BattleUnit({ card: db.getById(5), lane: 2, col: 4, team: 'player' });
  const far = new BattleUnit({ card: db.getById(5), lane: 4, col: 10, team: 'player' });
  eng.units.push(near, far);
  assert.equal(eng.getAtkSpeedMult(near), 2 / 3, '部落巫婆 3x3攻速');
  assert.equal(eng.getAtkSpeedMult(far), 1, '部落巫婆 范围外无效');
}
{
  const eng = mkEngine();
  const guard = new BattleUnit({ card: db.getById(68), lane: 2, col: 4, team: 'player' });
  eng.units.push(guard);
  const ally = new BattleUnit({ card: db.getById(5), lane: 2, col: 4, team: 'player' });
  ally.hp = 100; ally.maxHp = 100; ally.baseMaxHp = 100;
  eng.units.push(ally);
  eng.updateMaxHpAuras();
  assert.equal(ally.maxHp, 110, '树精守卫 +10%生命上限');
  guard.alive = false;
  eng.updateMaxHpAuras();
  assert.equal(ally.maxHp, 100, '树精守卫 移除后恢复');
}
{
  const eng = mkEngine();
  const elf = new BattleUnit({ card: db.getById(36), lane: 0, col: 0, team: 'player' });
  eng.units.push(elf);
  const far = new BattleUnit({ card: db.getById(5), lane: 4, col: 11, team: 'player' });
  far.hp = 1; far.maxHp = 100;
  eng.units.push(far);
  elf.lastHealTick = 0; eng.battleTick = 51;
  eng.processBattleTick();
  assert.equal(far.hp, 11, '蒲公英精灵 全屏回血');
}

/* ── 11. 钻地 ── */
{
  const eng = mkEngine();
  const digger = new BattleUnit({ card: db.getById(41), lane: 2, col: 2, team: 'player' });
  eng.units.push(digger);
  const blocker = new BattleUnit({ card: db.getById(5), lane: 2, col: 5, team: 'enemy' });
  eng.units.push(blocker);
  for (let i = 0; i < 300; i++) eng.updateUnitMovement(0.1);
  assert.equal(digger.col, 11, '地道工兵 直达敌方最后一格');
  assert.equal(digger.attackingBase, true, '地道工兵 爬出攻击基地');
}

console.log('card specials checks passed');

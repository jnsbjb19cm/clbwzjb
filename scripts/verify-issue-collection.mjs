import fs from 'node:fs';
import assert from 'node:assert/strict';
import { BattleEngine } from '../src/battle/BattleEngine.js';
import { Projectile } from '../src/battle/Projectile.js';
import { resolveBattleBackground } from '../src/battle/BattleBackground.js';
import { getAttackCooldown } from '../src/battle/BattleConfig.js';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const engineSource = read('src/battle/BattleEngine.js');
const rendererSource = read('src/battle/BattleRenderer.js');
const handSource = read('src/ui/BattleHandExact.js');
const handCss = read('src/ui/BattleHandTransparentFinal.css');
const battleViewSource = read('src/ui/BattleView.js');
const layoutCss = read('src/ui/BattleLayoutPass.css');

assert.match(rendererSource, /preload_effect\.json|ball-flicker/, '命中特效必须使用 effect 图集');
assert.match(rendererSource, /skillAnimPlayer\.drawCover/, '全屏技能必须通过技能骨骼覆盖战场');
assert.match(engineSource, /spawnImpactFx/, '子弹命中必须进入特效队列');

const fakeDb = {
  stages: [{ stage_id: 1, hp: 20, stage_name: '专项测试', waves: [] }],
  cards: [],
  getById() { return null; },
};
const engine = new BattleEngine(fakeDb, 1, [], null, { trainingMode: true });
const unit = {
  uid: 101,
  alive: true,
  team: 'enemy',
  lane: 2,
  col: 3,
  isLowTarget: () => false,
  isFlying: () => false,
  takeDamage(amount) { this.hp -= amount; return amount; },
  hp: 20,
};
engine.units = [unit];
engine.projectiles = [new Projectile({
  owner: 'player', lane: 2, startCol: 0, hitLane: 2, hitCol: 3,
  damage: 4, trajectory: 'straight', targetUid: 999, sourceUid: 1,
})];
engine.updateProjectiles(1);
assert.equal(engine.projectiles.length, 0, '大步长直线子弹必须扫掠结算');
assert.ok(engine.impactFx.length > 0, '扫掠命中必须产生真实命中特效');

assert.match(battleViewSource, /syncCooldownOverlay/, '冷却必须逐帧刷新');
assert.match(battleViewSource, /toFixed\(2\).*%/s, '冷却液面必须保留小数连续变化');
assert.match(battleViewSource, /Math\.ceil\(cd\)/, '冷却必须显示数字');
assert.match(handCss, /\.slot-cd-mask[\s\S]*bottom:\s*0/i, '冷却液面必须从底部连续下降');

assert.match(handSource, /card-grade-\$\{/, '卡槽必须标记1~6级背景');
assert.match(handCss, /\.slot-bg[\s\S]*opacity:\s*1/i, '品质背景必须清晰显示');
assert.match(handCss, /\.slot-stars[\s\S]*width:\s*auto/i, '星条必须保持原始比例');
assert.match(handCss, /\.slot-stars[\s\S]*left:\s*[0-6]px[\s\S]*top:\s*[0-6]px/i, '星条必须从左上角开始');

assert.ok(getAttackCooldown(4) >= 1, '攻击必须有可感知间隔');
const ice = resolveBattleBackground({ mapBg_res: 4, stage_type: 1 }, {});
const rock = resolveBattleBackground({ mapBg_res: 7, stage_type: 1 }, {});
assert.match(ice.baseUrl, /backice\.png$/);
assert.match(ice.leftColumnUrl, /leftice\.png$/);
assert.match(ice.rightColumnUrl, /rightice\.png$/);
assert.match(rock.baseUrl, /backrock\.png$/);
assert.match(rock.leftColumnUrl, /leftrock\.png$/);
assert.match(rock.rightColumnUrl, /rightrock\.png$/);

assert.match(layoutCss, /battle-immersive-dock[\s\S]*position:\s*fixed/i, '底栏不得挤压全屏战场');
assert.match(layoutCss, /battle-immersive-dock[\s\S]*bottom:\s*0/i, '底栏必须贴合屏幕底部');

const melon = JSON.parse(read('assets/sprites/unit_anim/7.json'));
assert.ok(melon.animations?.attacking?.frames?.length > 1, '西瓜太郎攻击动画必须存在');
assert.ok(Number.isInteger(melon.animations.attacking.releaseFrame), '西瓜太郎攻击动画必须有出手帧');

console.log('问题集合专项检查通过');

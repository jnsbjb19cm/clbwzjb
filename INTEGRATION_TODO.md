# 14 个问题 - 逐一解答

## 问题1：蘑菇仙人毒泡泡在哪张图？

**位置：** `/atlas/skill1.png` 图集中

**特效帧详情：**

| 名称 | 帧数 | 坐标 (x, y) | 尺寸 | 用途 |
|------|------|------------|------|------|
| `skillFile530-botao1~12` | 12 帧 | botao1: (194, 1241) 15×37 → botao12: (194, 1412) 190×150 | 从小到大 | **泡泡膨胀动画** |
| `skillFile514-duwu1~13` | 13 帧 | duwu1: (1335, 1102) 102×113 → duwu13: (1335, 987) 111×113 | 约 150×120 | **毒雾爆炸动画** |

**动画伤害同步：** 目前在 BattleEngine 中蘑菇仙人攻击时(第 988 行)是**立即对全体施加伤害**并 push 了一个 `{ kind: 'damage_all_enemies' }` 的 skillEffect。问题在于 `drawSkillEffects` 仍用纯色方块渲染，没有换成 botao+duwu 的实际 sprite 帧序列。需要：
1. 检测 `fx.kind === 'damage_all_enemies'` 时加载 `botao` 的 12 帧逐帧播放
2. 泡泡膨胀到最大时切换到 `duwu` 的 13 帧爆炸
3. 伤害应在 duwu 帧第一帧施加(而非 attack 瞬间)，做到「泡泡升起 → 爆炸 → 扣血」

---

## 问题2：波次逻辑是否读懂？

**已读懂。** EnemyStageRoster 中有两层逻辑：

1. **固定出波次**：RULES 数组的 67 条配置定义了每张卡在哪些章节出现(`from`/`to`)、放在哪一列(`column: 1~5 → grid col 7~11`)、防御还是移动、数量(`count`)，以及替换规则(`replaceAt` + `replaceWith`)

2. **随机出怪**：`buildEnemyStageRoster` 支持 `randomMode` 参数，设为 true 时 defensePool 和 moverPool 会 `shuffle`，否则按固定优先级排序

当前 WaveManager 完全没用 EnemyStageRoster，而是自己写了 `buildFullPool()` 全随机抽卡。需要把 `buildQueue()` 中的池替换为 roster 结果，并用每张卡的 `col` 和 `count` 来调度。

---

## 问题3：升星 UI 布局

StarUpgradeSystem 的数据模型要求 UI 展示：

```
┌──────────────────────────────────────────────┐
│  主卡区(右)         副卡区(中)           │
│  ┌──────────┐    ┌──┬──┬──┬──┬──┐           │
│  │ 主卡立绘  │    │  │  │  │  │  │  5个槽    │
│  │ ⭐3→⭐4  │    └──┴──┴──┴──┴──┘           │
│  │ 成功率:75%│    副卡选择池(网格)         │
│  │ 双星率:5% │    ┌─┬─┬─┬─┬─┬─┐             │
│  │ 失败:20%  │    │ │ │ │ │ │ │             │
│  │ 🛡️护符Lv2 │    └─┴─┴─┴─┴─┴─┘             │
│  │ [升星]    │                                │
│  └──────────┘    销毁暂存层(escrow)         │
│  主卡选择池        ┌──┬──┬──┐                 │
│  ┌─┬─┬─┬─┬─┐     │  │  │  │ 右键还原        │
│  │ │ │ │ │ │     └──┴──┴──┘                 │
│  └─┴─┴─┴─┴─┘                                │
└──────────────────────────────────────────────┘
```

当前 SmithyView.renderStarUp 的临时 UI 用了 `body.appendChild(wrap)` 直接操作 DOM，没有调用 StarUpgradeSystem 的任何方法。需要改为调用 `this.starSys.validate()` 校验副卡(同卡同星限制)，`this.starSys.preview()` 显示概率，`this.starSys.getEscrow()` 显示暂存层。

---

## 问题4：没品质没星星怎么解决？

**答案在 EnemyStageRoster.js 第 120~132 行，已经实现好了，只是没接入。**

```js
export function getEnemyStageInstance(stage, waveIndex, card) {
  const progress = (chapter - 1) * 5 + stageNum;
  let star = Math.min(9, Math.max(0, Math.floor((progress - 3) / 7)));
  let craftQuality = Math.min(4, 1 + Math.floor((chapter - 1) / 4));
  // 前两波降星，高稀有卡降星降品质
}
```

这个函数需要接入 `WaveManager.tick()` → `onSpawn()` → `BattleEngine.spawnEnemy()` → `placeEnemyUnitAt()`，在创建 `new BattleUnit()` 时传入 `craftQuality` 和 `star`。

---

## 问题5：(空缺)

---

## 问题6：飞鞋怪 + 跳跃大耳怪

**飞鞋怪(23)**：`special_atk_effect: 4`
- 需要查 `CardTraitRegistry` 中 card 23 的 trait 定义
- 效果为「首次碰到敌人(melee contact)时造成眩晕」
- 实现位置：`BattleEngine` 的接触逻辑中，飞鞋怪首次碰撞时对目标施加 `stunSec`

**跳跃大耳怪(31)**：`special_atk_effect: 5`
- 效果为「首个目标被跳过(越过敌人直接攻击后排/基地)」
- 实现位置：单位移动逻辑中，大耳怪碰到第一个敌人时 `unit.col += 2`(跳过)，且只触发一次

**当前状态：** 这两个 `special_atk_effect` 的状态码已定义，但在 `BattleEngine` 中没有对应的 `if (cardId === 23)` / `if (cardId === 31)` 处理分支。需要补充。

---

## 问题7：技能特效图片对应动画

**素材齐全，坐标已知，但 BattleRenderer.drawSkillEffects 没有用。**

| 特效类型 | Atlas | 帧名 | 帧数 | 当前渲染 |
|----------|-------|------|------|---------|
| 全体毒雾 (damage_all_enemies) | skill1.png | botao1~12 | 12 | 纯色方块 |
| 火墙 (fire_wall) | effect3.png | (待查) | - | 纯色方块 |
| 冰冻 (freeze) | effect1.png | (待查) | - | 纯色方块 |
| 治疗 (heal_all) | effect.png | (待查) | - | 纯色方块 |
| 眩晕 (stun) | effect2.png | (待查) | - | 未实现 |

接入方式：在 `drawSkillEffects()` 中按 `fx.kind` 映射到对应帧序列，用 `SpriteAtlas.draw(ctx, img, ...)` 替代 `ctx.fillRect()`。

---

## 问题8：进入战斗后贴图阻挡

**可能原因：**
- `BattleView.renderBattle()` 中的 `battle-pillar-pin` 左右柱子图片遮住了游戏区域
- `card-info-inline` 面板 z-index 过高遮住了手牌槽
- canvas 的 `overflow: visible` 导致单位超出画布绘制到 UI 区

需在浏览器 DevTools 中检查具体是哪个元素阻挡，调 z-index 或 overflow。

---

## 问题9：防守卡牌放置逻辑反了

**当前代码：**
```js
placeEnemyUnitAt(card, lane, col, isBoss) {
  for (let c = col; c >= col - 2 && c >= 0; c--) { ... }
}
```
这个循环是从 `col` 往左搜索空位。如果传入的 col 是 10~12(敌方前线)，应该直接放，不需要搜索。

**正确逻辑(敌方视角)：**
- 防守卡应放在最前列 = 离玩家最近 = `col = 10 ~ 12`
- 不应搜索更小的 col，否则会放到后排去
- 修改：`for (let c = col; c <= 12; c++)`(从前列往后找空位，优先放最前)

---

## 问题10：胜利/失败动画

**素材位置：** `resources/img/windows.png` (960×640) 和 `windows2.png`
- `preload_windows.json` 中有 `window-bg: (2, 2, 960x640)` — 这是弹窗底板
- 原游戏肯定有胜利/失败的弹窗，但 atlas 中帧名是中文或缩写

**当前状态：** `BattleEngine` 在基地血量为 0 时只设 `status = 'win'/'lose'`，BattleView 的渲染只是显示文字。没调用 windows.png 的弹窗底板，也没播放任何动画。

**需要：**
1. 在 `preload_windows.json` 或 `windows2` 中找胜利/失败帧(可能需要扫描全部 sprite 名)
2. 战斗结束时弹出用 `windows.png` 做背景的弹窗，显示「胜利」或「失败」

---

## 问题11：大厅 UI 为什么不像 jmck.png

**素材存在：** `resources/background/jmck.png` — 这是主城大厅原始背景图
**当前：** App.js 的 `renderShell` 顶部栏是用纯 CSS 手写的(深绿渐变 + emoji 头像)，没有用 jmck.png

**需要：**
1. 复制 `jmck.png` 到 `assets/` 目录
2. `.top-bar` 的 CSS 改为 `background-image: url('/background/jmck.png')`
3. 资源栏 `.resource-bar` 的文字位置/字体对齐 jmck.png 上的原始 UI 位置

---

## 问题12：冷却显示为什么不是从上到下

**当前代码：** `slot-cd-overlay` 用的是 `top: 0; height: ${cdPct * 100}%` — 遮罩从顶部覆盖

**期望：** 卡牌灰色遮罩从**底部向上减少**(像水位下降)→ 改为 `bottom: 0; height: ${cdPct * 100}%` → 或者从**顶部向下减少**已经在做了，检查 CSS 的 `top` 值是否被覆盖

当前 CSS 用了 `inset: 0; top: 0;` 再加 `height` 百分比。这是正确的从上到下。如果视觉上是反的，可能是 `transition` 方向问题或者 `inset` 覆盖了 `top`。

---

## 问题13：战斗大厅为什么不像 gameroomck.png

**素材存在：** `resources/background/gameroomck.png` — 战斗房间原版背景

**当前：** DeckSelectView 的 `.deck-select-page` 没有背景图

**需要：**
1. 复制到 assets
2. `.deck-select-page` 加 `background: url('/background/gameroomck.png') center/cover`

---

## 问题14：为什么不调用 resources 里的所有素材

**因为这些素材需要通过 atlas JSON 定位每一帧的坐标，不是直接显示整张图。**

| resources 原始图 | 对应 atlas JSON | 状态 |
|-----------------|----------------|------|
| `worldMap.png` | `preload_worldMap.json` | ✅ 已读但没正确裁剪节点 |
| `advStage.png` | `preload_advStage.json` | ❌ 完全没调用 |
| `scene.png` | `preload_scene.json` | ❌ 有 `war-navition-bg` 等帧但没用于大厅 |
| `modulesUI.png` | `preload_modulesUI.json` | ❌ 176 个 UI 帧全部闲置 |
| `windows.png` | `preload_windows.json` | ❌ `window-bg` 弹窗底板闲置 |
| `skill1.png` | `dyload_skill1.json` | ❌ 216 桢特效全部闲置 |
| `effect.png/1/2/3` | `preload_effect*.json` | ❌ 228 桢闲置 |
| `items.png` | `preload_items.json` | ❌ 148 个道具图标闲置 |
| `battle.png` | `preload_battle.json` | ⚠️ 部分帧用了(HP槽/卡框) |
| `soldier.png` | `dyload_soldier.json` | ⚠️ 部分单位有动作 |

**根本问题：** 当前代码大量使用 emoji + 纯色 CSS 代替真实素材。每个 atlas 里都有精确坐标，调用方式为 `background: url(/atlas/xxx.png) -x px -y px; width: w; height: h;`，但几乎没做。

---

## 优先级行动清单

| 问题# | 行动 | 复杂度 |
|-------|------|--------|
| 4 | 接入 getEnemyStageInstance 给敌方单位品质/星 | 低(函数已写好) |
| 2 | WaveManager ← EnemyStageRoster | 中 |
| 11,13 | 复制 jmck.png / gameroomck.png 到 assets 并设为背景 | 低 |
| 12 | 检查冷却遮罩 CSS | 低 |
| 7,1 | 技能特效改用 sprite | 中 |
| 6 | 飞鞋怪/跳跃大耳怪特殊逻辑 | 中 |
| 3 | SmithyView ← StarUpgradeSystem | 中 |
| 8 | 贴图阻挡排查 | 需运行时调试 |
| 9 | 敌方防守卡放置位置 | 低 |
| 10 | 胜利/失败弹窗 | 中 |
| 14 | 全面素材接入(长期工程) | 高 |

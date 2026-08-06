# Bug 修改记录

> 每次修复 bug 在此记录：修改时间、问题、修改位置。

## 2026-08-02（本轮 8 项 + 补充）

### 1. 可移动单位索敌：攻击范围内贴脸攻击，有目标后禁止移动
- **修改**：`src/battle/BattleEngine.js` `updateUnitMovement`（攻击范围内有敌方目标 → 停）、`BattleUnit.js` `get range`（近战 0.5→1 格）
- **现象**：可移动卡差一格/同速追逐永远打不到敌方单位

### 2. 跳跃大耳怪：越过首个单位后正常攻击
- **修改**：`src/battle/BattleEngine.js` `updateUnitMovement`（special 5 前方有阻挡 → 跳跃插值越过，`_jumpedOnce` 仅首次生效）；`UnitAnimPlayer.js` `pickAnimState`（attacking 不再无条件走 jump，正常用 attacking 动画）

### 3. 远程卡攻击底座 y 向位移弹回（花生/小麦/冰霜/椰子/极寒等）
- **修改**：`src/battle/UnitAnimPlayer.js` draw（攻击状态 dy 中心锚定）；随后统一改为 uniformBounds 固定绘制窗口（攻击时完全不动，猫妖祭祀/近战突进弹回一并修复）

### 4. 卡牌品质光束缺失
- **修改**：`scripts/bake-soldier-animations.mjs`（烘焙 qualityLightCircle）；`src/battle/BattleRenderer.js` `drawUnitHalo`（叠加原版品质光环动画）

### 5. 第一行卡牌特效/子弹被拦断（未修复反复反馈）
- **修改**：`src/battle/BattleRenderer.js` `resize()`（canvas 978×702 → GAME_W×GAME_H 1248×832，col 12 敌方基地 x≈1017 之前超界被裁）；`drawSkillFx` 全屏技能覆盖 GAME 画布；`src/ui/BattleView.js` `fitBattleScale`（contain，窄屏宽度不再溢出裁切）

### 6. PVE 战斗结束房间未销毁（音效残留、还能听到子弹声）
- **修改**：`src/ui/BattleView.js` `startLoop`（win/lose 后 stopLoop + stopBgm + 不再续帧）；`src/core/AudioManager.js`（新增 `playing` 集合跟踪 + `stopAll()` 停止全部播放中音效，BattleView 调用）

### 7. 攻击优先级：最前方目标优先（特殊规则卡除外）
- **修改**：`src/battle/BattleEngine.js` `pickPriorityTarget`（排序改为 dist 最小优先）

### 8. 重置技能不返还已点亮技能点
- **修改**：`src/core/HeroSkillStore.js`（`consumedExtra` 记录解锁时消耗的额外技能点并持久化，`resetTalents` 返还）；`src/ui/TalentView.js`（重置时加回 `player.extraTalentPoints`）

### 9. 冰冻/减速状态
- **修改**：`src/battle/BattleEngine.js` `updateUnitMovement`（冰冻不可移动）、`tryAttack`（减速攻速减半）；`src/battle/BattleRenderer.js` `drawStatusEffects`（冻结/减速深蓝蒙版 + freeze 冰晶）

### 10. 攻击间隔按 card.json 攻速（至少 2s 基准）
- **修改**：`src/battle/BattleConfig.js` `getAttackCooldown`（1~6 → 3.6/3.0/2.5/2.1/2.0/2.0s，特殊攻速 18/20/50 按 2.0s）；`src/battle/BattleEngine.js` `tryAttack`（移除动画硬间隔）

### 11. 近战命中特效误用（带刀中尉 res=76 撞上 Bullet76 弹道爆炸）
- **修改**：`src/battle/BattleEngine.js` `tryAttack` melee 分支（移除所有命中特效 spawn，近战 = 攻击动画 + 伤害数字）

### 12. 击中特效位置 + dao 资源重构
- **修改**：`src/battle/Projectile.js` `resolveProjectileHit`（命中特效改到目标卡中间 primary.lane/primary.col）；`src/battle/BattleRenderer.js` `drawImpactFx`（ball-flicker 原版回退 + per-res 调参：54 透明 0.5、4 缩小加快、1 降糊、9 加快）

### 13. 子弹爆炸被裁/时长不匹配（不流畅、图片没完全显示）
- **修改**：`scripts/bake-soldier-animations.mjs`（烘焙画布 72→160）；`src/battle/BattleRenderer.js` `drawImpactFx`/`drawBulletAnimFrame`（按动画实际时长推进、播完淡出、不循环；`slowFactor`/`alpha` 参数）

## 2026-08-02（第二轮补充，提交 cb9b2d4）

### 14. 跳跃大耳怪跳跃消失
- **修改**：`src/battle/BattleEngine.js` `tryAttack`（`_jumpUntil` 期间不攻击，跳跃动画完整播放不被 attacking 打断）；`updateUnitMovement`（`_jumpedOnce` 仅跳过首个敌人）

### 15. 卡牌整体向上位移、与格子不一致
- **修改**：`src/battle/BattleRenderer.js` `resize()`（canvas 从 GAME 832 恢复 FIELD_W×FIELD_H 978×702，恢复与 place-grid-overlay 网格坐标一致）；基地命中特效/子弹绘制 x clamp 到画布内（`Math.min(cellCenterX(...), FIELD_W-24)`）防基地特效被裁

### 16. 冰冻/减速蒙版改为贴合卡牌轮廓
- **修改**：`src/battle/BattleRenderer.js` `drawStatusEffects`（蒙版改用 portrait 显示盒的圆角矩形 `ctx.roundRect`，贴合卡牌轮廓，不再整格方框）

## 2026-08-02（第三轮补充，提交中）

### 17. 冰冻/减速蒙版跟随角色 alpha 轮廓
- **修改**：`src/battle/BattleRenderer.js` `drawStatusEffects`（离屏渲染单位当前帧 + `source-in` 深蓝填充，蒙版完全贴合角色形状）

### 18. 跳跃大耳怪：落点超出战场（后面是基地）跳到最后一格
- **修改**：`src/battle/BattleEngine.js` `updateUnitMovement`（`_jumpToCol = clamp(aheadCol + dir, 0, COLS-1)`，后面是基地时跳到最后一格打基地）

### 19. 伤害/回复数字缩小 + 攻击基地与卡牌同字体
- **修改**：`src/battle/BattleRenderer.js` `drawFloats`（数字精灵 1.15× → 0.85×；不再跳过基地 float，基地伤害也用同一套 canvas 数字精灵，位置 clamp 画布内）；`src/ui/BattleView.js` `syncBaseFloats`（停用 DOM 版本，避免双画）

## 2026-08-02（第四轮补充）

### 20. 战场拉伸非等比变形（动画压缩/坐标错位/图像重影）
- **修改**：`src/ui/BattleView.js` `fitBattleScale`（canvas 与 place-grid-overlay 统一按 FIELD 尺寸 `transform: scale()` 等比 contain 居中；`--battle-scale` 置 1 避免双重缩放）。根因：canvas 固定 978×702 被 CSS 100% 拉伸到 battlefield-wrap（宽高比不同）→ 非等比变形

## 2026-08-02（第五轮补充）

### 21. 拖拽卡牌显示浏览器默认虚线框 + 卡牌幽灵错位
- **修改**：`src/ui/BattleView.js` `dragstart`（`setDragImage` 改用同步可用的 1×1 透明 canvas——之前 `new Image()` 异步加载 data URI 未就绪，浏览器 fallback 默认虚线框）；`dragover`（#drag-ghost 按 canvas 实际显示矩形映射战场坐标，不再用 game-container rect/GAME_W 导致与战场缩放不一致）

### 22. 战场格子错位 + 图像过小（等比缩放重构）
- **修改**：`src/ui/BattleView.js` `fitBattleScale`（canvas 属性 = battlefield-wrap 显示尺寸 1:1 无拉伸；网格 place-grid-overlay 同尺寸 + `transform: scale(s)`；渲染器 `fieldScale`）；`src/battle/BattleRenderer.js` `draw()`（2D `setTransform(fieldScale)` 等比放大战场）；`pointerToCell`（按 fieldScale 反推格子，点击/悬停与实际战场一致）

## 2026-08-02（第六轮：实测定位并修复布局系统竞争）

### 23. 战场格子错位 + 图像过小/动画压缩（真根因：布局系统竞争）
- **根因**：`BattleLayoutPass.js` monkey-patch 覆盖 `BattleView.prototype.fitBattleScale`（我的修改无效）；`BattlefieldGridRebuild.js`（grid-v2）用 CSS grid 12×5 填满 battlefield-wrap（格子非正方形）+ canvas 978×702 被 CSS 100% 拉伸到 wrap（非等比）→ 压缩、错位
- **修改**（实测验证 canvas=wrap 尺寸、overlay=977×405 scale 1.047 生效）：
  - `src/ui/BattleLayoutPass.js` `fitBattleScale`：canvas 属性 = battlefield-wrap 显示尺寸（1:1 无拉伸）；`renderer.fieldScale/fieldOffsetX/Y` 等比 contain（按 GRID_BODY 977×405）；place-grid-overlay 同 scale 同偏移（左=ox，顶=oy+81*fs，977×405，transform scale）
  - `src/battle/BattleRenderer.js` `draw()`：`setTransform(fs,0,0,fs,ox,oy)` 等比放大战场
  - `src/ui/BattleView.js` `dragover`：#drag-ghost 按 place-grid-overlay 网格矩形映射格位（与 grid-v2 pointerToCell 一致）

## 2026-08-02（第七轮：全屏场地 + 全局拖拽兜底）

### 24. 战斗场地不是全屏（用户很早提出）
- **根因**：`BattlefieldGridRebuild.css` 把 battlefield-wrap 设为 81.94%×60.11% 百分比（参考原版 1672×940 比例）→ 战场只占 game-container 中央
- **修改**：`src/ui/BattlefieldGridRebuild.css`（battlefield-wrap 铺满 game-container：left/top/right/bottom 0）；`src/ui/BattleLayoutPass.js` `fitBattleScale`（fs 宽度优先铺满：fs=stageW/GRID_BODY_W，高度不足退回 contain）；`src/ui/BattleLayoutPass.css`（battlefield-wrap 也铺满）
- **实测**：bf=game-container 全尺寸（1332×888），canvas 属性=1248×832（wrap 布局 1:1），overlay 977×405 scale(1.277) 与 canvas 2D 战场对齐，战场宽度铺满、垂直居中（血池/手牌在战场上方可见）

### 25. 拖拽虚线框全局兜底
- **修改**：`src/ui/BattlefieldGridRebuild.js`（document capture 阶段 dragstart 强制 `setDragImage(TRANSPARENT_DRAG_IMAGE 1×1)`，无论哪个元素拖拽都隐藏浏览器默认虚线框/加号）

## 2026-08-03（选卡等级、战斗路线与冰柱复测）

### 26. 重置战团按钮未按预期清空
- **根因**：V3 的“重置”仍解释为恢复最近一次确认状态，用户要求的是重置当前战团所选卡牌。
- **修改**：新增 `src/ui/BattleRoomDeckResetV4.js`，在 document capture 阶段优先处理重置，清空当前战团草稿、待替换槽位和分页；“取消”仍可恢复打开抽屉前快照，“确定”后才持久化空战团。
- **检测**：`tests/deck-room.spec.mjs` 增加“重置为空 → 取消恢复 → 再次打开”回归测试。

### 27. 选卡抽屉和卡槽缺少1~5级原版颜色底板
- **修改**：`src/ui/BattleRoomDeckAtlasV3.js` 读取卡牌自身 `card.quality`，并从 `cardParts.png` 的 `card_bg_1~card_bg_5` 原图集提取背景；新增 `src/ui/BattleRoomCardGradeFinal.css` 保证卡图、资源类型、消耗数和功能图标叠在原底板上。
- **规则**：1级灰白、2级绿、3级蓝、4级紫、5级金；旧数据6级在 `src/core/Card.js` 载入时统一降为5级。
- **制作限制**：现有 `CRAFTABLE_MAX_QUALITY = 4` 保持生效，因此5级（金卡）不可制作。

### 28. 子弹位于路线顶部而非路线中心
- **根因**：旧弹道纵坐标在整数路线时使用格子顶部；视觉上比单位发射点高半格。
- **修改**：新增 `src/ui/BattlefieldLaneFxFinal.js`，子弹整数路线使用 `cellCenterY`，跨路线仅在前段插值，抛物线只叠加垂直弧高；三头仙人掌每发子弹继续保持独立 `hitLane`。
- **检测**：新增 `window.__verifyBattlefieldLaneFxFinal`，输出5条路线中心、当前子弹和命中特效路线。

### 29. 命中特效路线漂移
- **修改**：`BattlefieldLaneFxFinal.js` 包装 `spawnImpactFx`，命中特效路线固定为实际命中路线的整数行，列保留真实碰撞位置；新增 Playwright 测试验证0、2、4路线特效不会串行。

### 30. 左右冰柱缩放裁切与单位被柱子遮挡
- **根因**：旧样式使用 `background-size: auto 100vh`，素材缩放后宽度超过承载层，背景会在元素盒内被截断；柱层 z-index 高于战斗 Canvas。
- **修改**：新增 `src/ui/BattlefieldFrameAlignmentFinal.css`，左右柱使用完整素材 `100% 100%` 映射、贴齐视口0边缘；柱层置于战斗 Canvas 后方，HUD仍保持最高层。
- **检测**：`tests/battle-layout.spec.mjs` 检查左右柱顶/底/边缘覆盖、柱宽和 Canvas 层级。

## 2026-08-03（单位体积、弹道起点与番茄炸弹）

### 31. 单位体积仍被1.78/2.22额外放大，且同卡跨行尺寸不同
- **根因**：`BattlefieldSceneV3Final.js` 在原 `BattleRenderer` 已包含行倍率和素材倍率之后再次整体乘以1.78/1.46/2.22，并对第一行补偿，导致实际尺寸远离用户指定基准。
- **修改**：新增 `src/ui/BattlefieldUnitSizeFinal.js`，取消额外整体放大；正常卡统一采用原第一行0.82基准，过小卡采用原第二行1.0基准，过大卡采用第一行基准再缩小18%；未列出的卡全部归为正常。
- **名单**：黑铁土豆系列和飞行忍者归为过大；用户给出的寒冰椰子、仙人掌、三头仙人掌、火龙、战争古树等归为过小；其余统一正常。
- **检测**：`tests/battle-calibration.spec.mjs` 验证三组分类及5行最终有效倍率完全一致。

### 32. 三头仙人掌等跨路子弹出生时跳到目标行
- **根因**：运行时已经由 `Projectile.y` 从射手本行插值到目标行，但旧绘制优先使用创建后写入的 `visualLane=目标行`，导致子弹一出生便跳行。
- **修改**：`src/ui/BattlefieldLaneFxFinal.js` 改为优先使用 `Projectile.y`，并记录真实 `sourceLane/sourceCol`；子弹从射手本行格心发射，飞行后才进入各自目标行；旋转角度也改为使用横纵像素距离。
- **检测**：回归测试构造 `y=第3行、visualLane=第1行` 的冲突子弹，要求最终仍绘制在第3行起点。

### 33. 番茄炸弹目标格和视觉爆点错位
- **根因**：500号技能帧为366×230，爆点位于帧下部；把整帧几何中心直接放在格心会让实际爆点偏到目标格下方。
- **修改**：新增 `src/ui/BattlefieldSkillTargetFinal.js`，目标型技能先吸附到实际整数格；番茄炸弹按目标格中心定位并使用地面锚点上移，伤害结算目标与动画目标保持同一行同一列。
- **检测**：回归测试将番茄炸弹输入3.2行、7.4列，要求规范到第4行第8列，并验证绘制锚点相对目标格只做固定向上校正。

## 2026-08-03（截图实测坐标链最终修复）

### 34. 番茄炸弹、召唤特效、子弹与鼠标分别使用不同坐标链
- **根因**：战场同时存在 Canvas 内部像素、`fieldScale/fieldOffset`、CSS 显示矩形和12×5视觉网格四套坐标；旧补丁分别取格心、Canvas rect 或逻辑行列，导致同一个目标在屏幕上出现不同位置。
- **修改**：新增 `src/ui/BattlefieldCoordinateAuthorityFinal.js`，统一提供 `client↔field↔cell` 可逆转换；番茄炸弹以选中格屏幕中心为唯一锚点；召唤特效跟随实际单位 `footY`；超级小麦等弹道从当前单位立绘的可见发射锚点起飞，并按真实目标格插值。
- **检测**：`tests/battle-calibration.spec.mjs` 与 `tests/battle-visual-coordinate.spec.mjs` 直接验证屏幕像素，而不是只检查内部行列数值。

### 35. 单位整体错误缩小与跨行体积变化
- **根因**：上一轮把旧渲染器的第一行裁切补偿 `0.82` 错当成用户批准的绝对视觉倍率，导致整批单位变小。
- **修改**：`src/ui/BattlefieldUnitSizeFinal.js` 恢复已批准的可见体积基准：普通卡 `1.78`、过大卡 `1.46`、过小卡 `2.22`，同时抵消旧行倍率，保证同一单位在5条路线中尺寸一致。
- **检测**：浏览器回归测试验证三组倍率及每张样本卡5行有效倍率完全相同。

### 36. 拖拽幽灵与左右冰柱在 transform 父级下错位或折叠为0高
- **根因**：`position: fixed` 位于带 transform 的战斗父级时会退化为相对父级定位；此外，多轮场景补丁会在视口柱创建后重新插入旧 `.bg-layer-*` 节点，公共选择器优先命中0高旧节点。
- **修改**：`src/ui/BattlefieldTransformCompensationFinal.js` 对拖拽幽灵测量实际局部坐标系并做屏幕空间闭环校正；左右冰柱改为独立的 `body` 级视口 portal，使用 `all: initial` 隔离遗留样式、明确写入视口宽高，放到 `#app` 前，并用 `MutationObserver` 清除稍后重新生成的旧柱节点。
- **检测**：在普通页面和人为缩放 `.battle-page` 的两种场景下，验证拖拽幽灵中心与鼠标误差小于2px，左右柱四边与浏览器视口误差小于1px。
- **通过记录**：功能提交 `97b35150d3b98eb0810e011fb70552096d1467ac`；GitHub Actions `CI` #73 与 `Browser Smoke` #72 均成功。

## 2026-08-06（战斗坐标与表现层重构第一批）

### 37. 默认战斗画面始终显示全部格子
- **根因**：`PvpRound3ReferenceFinal.css` 对 `.place-grid-overlay.hidden` 仍强制 `display:grid; opacity:1; visibility:visible`，覆盖了 `BattleView.syncPlaceGridOverlay()` 的正确状态判断。
- **修改**：隐藏状态保留 DOM 网格几何用于精确坐标测量，但视觉上设为 `opacity:0; visibility:hidden`；只有选中卡牌或技能确实需要目标格时显示。
- **检测**：`tests/battle-world-grid-visibility.spec.mjs` 验证默认隐藏、选卡显示、Esc取消隐藏、即时技能不显示、目标技能显示。

### 38. 鼠标、卡牌拖拽幽灵和格子分别使用不同换算
- **根因**：鼠标使用 Canvas/fieldScale 反算，PVP 又使用百分比矩形，拖拽幽灵则用 overlay 的平均列宽；格子间隙和旧 transform 会让三者偏移。
- **修改**：新增 `src/battle/BattleWorldCoordinates.js`，以实际 `.place-grid-cell` DOM 边界作为唯一 client→cell 命中来源，并提供 cell→client中心、client↔world转换；`BattlePointerRound3Compat.js` 统一接入并在拖拽事件末尾校正幽灵到真实格心。
- **检测**：浏览器直接在第3行第3列真实中心触发，要求鼠标映射、hover格和拖拽幽灵中心误差小于2px。

### 39. 攻击、伤害、治疗和召唤缺少稳定反馈特效
- **根因**：服务器权威快照会清空旧 `impactFx/deployEffects`，且权威客户端不依赖本地战斗 tick；旧反馈特效可能停在第一帧或立即消失。
- **修改**：新增 `src/ui/BattleCardFeedbackFinal.js`，建立独立表现队列，支持 attack/damage/heal/summon/death；PVE从本地攻击与跳字事件生成，PVP从权威快照的攻击令牌、HP差值、单位新增/删除生成；使用 `performance.now()` 独立推进，不受服务器时间校正影响。
- **检测**：Playwright 验证伤害与治疗反馈同时生成并在各自时长结束后自动清理。

- **本批通过记录**：提交 `c14b6ee0409d2749931773b80a7efcb01f83cb25`；GitHub Actions `CI #342` 与 `Browser Smoke #340` 均成功。

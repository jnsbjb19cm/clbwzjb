# 丛林大战（clbwzzz）项目模块分析

> 生成日期：2026-08-23 | 分支：fix/pvp-wilderness-room-20260805
> 技术栈：Vite + 原生 JS 前端 / Node.js + Socket.IO 服务端（端口 3001）

---

## 一、项目总览

植物大战僵尸风格的**即时塔防卡牌对战**游戏，支持：
- 单机 PVE（野外冒险/关卡推进）
- 联机 PVP（房间对战，服务端权威快照）
- BOSS 挑战（单人 1VE / 组队 2VE、3VE）
- 卡牌养成（品质/星级/强化/进化/觉醒/命名）
- 大厅房间系统（创建/加入/观战/聊天/规则）

---

## 二、前端模块（src/）

### 1. `src/battle/` — 战斗核心（引擎+渲染+动画）
| 文件 | 功能 |
|---|---|
| `BattleEngine.js` | **战斗引擎**：5×12 战场、单位 tick、攻击/移动/射程、技能、特性（卡牌特殊功能）、波次、胜负判定。运行时被 `BattleAttackTimingFix` 等补丁覆盖 |
| `BattleRenderer.js` | **渲染**：canvas 绘制单位/子弹/特效/状态/品质光环/基地血条、弹道动画包（yidong/baoza）、命中特效 |
| `BattleUnit.js` | 单位数据/属性计算（射程/远程/近战/飞行/地刺/品质） |
| `Projectile.js` | 子弹：直线/抛物线轨迹、扫掠碰撞、命中结算（含溅射） |
| `UnitAnimPlayer.js` | 单位序列帧动画播放（状态机：待机/移动/攻击/死亡/特殊，时钟推进/时长计算） |
| `SkillAnimPlayer.js` | 技能特效动画（skill_anim 图集，全屏/定位绘制） |
| `WaveManager.js` | PVE 波次生成（敌方出怪） |
| `BattleConfig.js` / `BattleLayout.js` / `BattleGridMetrics.js` / `BattleWorldCoordinates.js` | 战场布局/网格/坐标/尺寸配置 |
| `CardStatFormula.js` | 卡牌属性公式（品质倍率/星级） |
| `EnemyStageRoster.js` | 关卡敌方阵容 |
| `BattleMushroomFxCleanupFinal.js` / `BattleMushroomProjectileFinal.js` | 蘑菇仙人（58）特攻修复补丁 |
| `BattleMeleeContactFinal.js` | 近战接触判定补丁 |
| `ParabolaReleaseCalibrationFinal.js` / `ProjectileImpactAlignmentFinal.js` | 抛物线出手帧/命中对齐补丁 |
| `AnimationViewportPolicy.js` / `unitDisplayTuning.js` | 动画视口策略/单位显示缩放 |

### 2. `src/ui/` — 界面（143 文件）
**核心视图**：
| 文件 | 功能 |
|---|---|
| `App.js` | 路由/登录门/BGM/资源条 |
| `MainCityView.js` | 主城（建筑入口：战斗大厅/野外冒险/背包/商店/锻造/天赋/任务/图鉴） |
| `RoomView.js` | 战斗大厅（全屏房间列表/创建/加入/观战/聊天）+ PVP 房间流程 |
| `DeckSelectView.js` | 原始房间界面（选卡组/成员槽/准备/开始/规则/踢人） |
| `WorldMapView.js` | 世界地图（关卡选关/悲伤密林 BOSS 试炼） |
| `BattleView.js` | 野外战斗（选卡→战斗全流程） |
| `BagView.js` | 背包（卡牌管理/使用功能道具：洗练/升阶/命名笔/重置等） |
| `ShopView.js` | 商店（金币/钻石/材料/功能道具购买） |
| `SmithyView.js` | 铁匠铺（制作/强化/进化/合成） |
| `TalentView.js` | 天赋系统 |
| `QuestView.js` | 任务/成就 |
| `LoginView.js` | 登录/注册 |

**大量 `Battle*Final` / `Pvp*Final` 补丁**（~80 个）：运行时 monkey-patch 修复战斗/房间/PVP 表现问题，通过 `src/main.js` 顺序安装。**技术债重灾区**（见"待优化"）。

### 3. `src/core/` — 数据与状态
`AuthStore`（登录态）、`CardDatabase`/`Card`（卡牌数据）、`ItemDatabase`/`Item`（道具）、`CardInventoryStore`（卡牌仓库/实例）、`CraftStateStore`、`HeroSkillStore`、`PlayerProgression`（玩家进度）、`CardTraitRegistry`（卡牌特性注册表）、`SkillRegistry`、`TalentRegistry`、`BossProgress`、`AudioManager`/`SoundRegistry`（音频）、`SpriteAtlas`、`constants`（品质/常量）

### 4. `src/systems/` — 养成系统
`CardCraftSystem`（制作）、`CardStrengthenSystem`（强化）、`StarUpgradeSystem`（升星）、`CardEvoSystem`（进化）、`CardDecomposeSystem`（分解）、`CombineSystem`/`MaterialCombineSystem`（合成）、`ShopPurchaseSystem`（购买）、`ItemUseSystem`/`FunctionalItemSystem`（功能道具使用）、`BattleSkillSystem`（战斗技能）

### 5. `src/network/` — 网络
`ApiClient`（REST：认证/购买/进度）、`SocketClient`（Socket.IO：房间/PVP/聊天/部署）

### 6. `src/data/` — 数据
`card.json`（卡牌）、`advStage.json`（冒险关卡）、`bossList.js`（BOSS）、`cardEvo.json`、`combine_card.json`、`craftMaterials.json` 等

---

## 三、服务端（server/）

| 模块 | 功能 |
|---|---|
| `server/index.js` / `config.js` / `database.js` | 入口/配置/数据库（JSON 持久化） |
| `server/routes/` | REST API（认证/卡牌/购买/进度） |
| `server/socket/registerSocketHandlers.js` | 房间 socket：创建/加入/准备/开始/踢人/规则/聊天/部署 |
| `server/socket/registerPvpAuthorityHandlers.js` | PVP 权威快照（20Hz）/部署/结束 |
| `server/rooms/RoomManager.js` | 房间管理：队伍平衡/房主转移/断线 30s 宽限/允许不对等 |
| `server/battle/PvpBattle.js` | PVP 服务端权威战斗（快照驱动） |
| `server/battle/CoopBossBattle.js` | BOSS 组队战斗（1VE/2VE/3VE） |
| `server/battle/BattlePlacementRound3.js` | 放置规则（可移动占位/不可重叠） |
| `server/battle/PvpGameplayInstall.js` 等 | PVP 玩法补丁（对称性/资源/特攻） |

---

## 四、关键流程

1. **登录**：LoginView → AuthStore（token/snapshot）→ 主城
2. **野外 PVE**：主城→野外冒险→选关→BattleView（本地引擎+波次）
3. **PVP**：主城→游戏大厅→创建/加入房间（DeckSelectView 选卡）→ 双方准备→房主开始→服务端权威快照→客户端渲染
4. **BOSS**：世界地图悲伤密林→选 BOSS+难度→创建 BOSS 房间→组队/观战→服务端 CoopBossBattle

---

## 五、未实现功能

| 功能 | 状态 |
|---|---|
| **观战（spectator）** | 大厅有观战按钮/入口，但**观战快照订阅未真正接入**（观战者看不到实时战斗） |
| **战斗记录/录像** | 界面有"记录"入口，**录像保存/回放未实现** |
| **BOSS 战服务端完整化** | CoopBossBattle 存在，但 BOSS 技能/多队平衡/掉落**待完善** |
| **PVP 子弹命中特效** | 服务端权威快照下，客户端无独立 impact 事件 → **命中特效常缺失**（需服务器下发 impact 或客户端推断） |
| **动画/特效完整显示** | 蘑菇仙人等大范围动画（法杖/法阵）**绘制区域不足被裁剪**——需 union-bounds 绘制区域方案 |
| **商店/背包部分道具** | 部分功能道具（如某些 buff 类）仅定义未实装 |
| **天赋系统** | TalentView 界面存在，**天赋实际加成接入战斗待确认** |

---

## 六、待优化项

### 🔴 高优先级
1. **补丁堆积（技术债）**：`src/ui/` 下 ~80 个 `*Final` 补丁（Battle*/Pvp*），全是运行时 monkey-patch 主类——**定位困难、互相覆盖、性能损耗**。建议：整合进对应主类（BattleView/BattleEngine/BattleRenderer/RoomView），删除补丁层。
2. **子弹命中特效（PVP）**：接入权威 impact 事件或客户端命中推断。
3. **动画绘制区域**：攻击动画用动画级 union-bounds 计算绘制区域，解决法杖/法阵被裁剪。
4. **观战/记录**：补全快照订阅 + 录像回放。

### 🟡 中优先级
5. **资源路径混乱**：`assets/sprites/`（历史路径，git 里有删除/恢复记录）与根 `sprites/` 并存——应统一到一处，清理废弃路径。
6. **CRLF 警告**：大量文件 LF/CRLF 混用（git 每次提交警告）——统一换行符。
7. **性能**：BattleRenderer 每帧全量绘制（单位/子弹/特效），战斗单位多时可能卡顿——可做脏矩形/离屏缓存。
8. **测试覆盖**：`scripts/verify-*` 有大量验证脚本（回归/战斗/房间），但**Browser Smoke 对动画/特效视觉覆盖弱**——补关键帧截图断言。

### 🟢 低优先级
9. **文件命名**：`*Final`、`*V3`、`*Compat`、`*20260811` 等命名混乱——统一版本化/归档。
10. **README/CONTEXT**：`CONTEXT.md`、`UI逻辑.txt`、根目录杂项 txt——整理为正式文档结构。
11. **服务器配置**：端口/数据库路径硬编码——支持环境变量配置。
12. **代码重复**：多个补丁重复实现同一逻辑（如攻击释放延迟、命中对齐）——去重。

---

## 七、结语

项目功能覆盖面广（PVE/PVP/BOSS/养成/大厅），核心玩法完整可玩。主要问题集中在：
- **补丁式架构**导致代码难以维护（最大的长期风险）
- **PVP 权威模式下客户端表现层**（特效/动画）与服务器快照不同步
- **大范围动画绘制区域**未适配

建议优先做"补丁整合 + PVP 命中特效 + 动画区域"三项，再补观战/记录。

/**
 * 服务端权威 PVP 对战（3v3 / 2v2 / 1v1 可配）。
 *
 * - 无头运行客户端 BattleEngine（stub 浏览器依赖），由服务端作为唯一权威推进战斗。
 * - 蓝队（blue）在左半场（col 0-4），红队（red）在右半场（col 7-11）。
 * - 双方独立能量池，随时间增长，部署消耗能量。
 * - 胜负：一方基地（heroHp / enemyHeroHp）被攻破即失败。
 */
import { createRequire } from 'node:module';

// ---------- 无头环境（stub 浏览器 API，仅跑逻辑不渲染不播音） ----------
globalThis.Audio = class {
  play() { return Promise.resolve(); }
  pause() {}
  addEventListener() {}
  cloneNode() { return this; }
  load() {}
};
globalThis.window = globalThis;
globalThis.Image = class {
  addEventListener() {}
  set src(v) {}
};
globalThis.fetch = async () => ({ ok: false });
globalThis.document = { createElement: () => ({ getContext: () => ({}), addEventListener() {} }) };
globalThis.performance = globalThis.performance ?? { now: () => 0 };

const require = createRequire(import.meta.url);

const { BattleEngine } = await import('../../src/battle/BattleEngine.js');
const { BattleUnit } = await import('../../src/battle/BattleUnit.js');

/** 蓝队：player 侧（基地在左）；红队：enemy 侧（基地在右） */
const TEAM_TO_SIDE = { blue: 'player', red: 'enemy' };
const BLUE_COLS = [0, 1, 2, 3, 4];
const RED_COLS = [7, 8, 9, 10, 11];
const ENERGY_START = 10;
const ENERGY_MAX = 15;
const ENERGY_REGEN = 0.5; // 每秒
const ENERGY_REGEN_DELAY = 2; // 开局 2 秒后开始回复
const BASE_HP = 3000; // PVP 双方基地血量（trainingMode 为 9999999，PVP 用真实值）

export class PvpBattle {
  /**
   * @param {object} opts
   * @param {number} opts.roomId
   * @param {Array<{userId:number,nickname:string}>} opts.teamBlue
   * @param {Array<{userId:number,nickname:string}>} opts.teamRed
   * @param {object} opts.db CardDatabase（getById）
   */
  constructor({ roomId, teamBlue, teamRed, db }) {
    this.roomId = roomId;
    this.db = db;
    this.teamBlue = teamBlue;
    this.teamRed = teamRed;
    this.engine = new BattleEngine(db, 1, [], null, { trainingMode: true, pvpMode: true });
    // PVP 双方真实基地血量（trainingMode 默认 9999999）
    this.engine.heroMaxHp = BASE_HP;
    this.engine.heroHp = BASE_HP;
    this.engine.enemyHeroMaxHp = BASE_HP;
    this.engine.enemyHeroHp = BASE_HP;
    this.energy = { blue: ENERGY_START, red: ENERGY_START };
    this.status = 'playing';
    this.winner = null;
    this.lastSnapshot = null;
    this.uidSeq = 100000;
  }

  teamOf(userId) {
    if (this.teamBlue.some((m) => Number(m.userId) === Number(userId))) return 'blue';
    if (this.teamRed.some((m) => Number(m.userId) === Number(userId))) return 'red';
    return null;
  }

  energyCost(card) {
    // PVP 统一能量：cost_a（阳光）为主，无则 1
    return Math.max(1, Math.round(Number(card.costA ?? card.cost_a ?? 1)));
  }

  validCol(team, col) {
    const cols = team === 'blue' ? BLUE_COLS : RED_COLS;
    return cols.includes(Number(col));
  }

  /**
   * 玩家部署卡牌。
   * @returns {{unit:object}|Error} 成功返回单位信息
   */
  deploy(userId, { cardId, lane, col }) {
    if (this.status !== 'playing') throw new Error('战斗已结束');
    const team = this.teamOf(userId);
    if (!team) throw new Error('你不是本房间玩家');
    const laneNum = Math.floor(Number(lane));
    const colNum = Math.floor(Number(col));
    if (laneNum < 0 || laneNum > 4) throw new Error('行数无效');
    if (!this.validCol(team, colNum)) throw new Error('只能在己方半场放置');

    const card = this.db.getById(Number(cardId));
    if (!card) throw new Error('卡牌不存在');
    const cost = this.energyCost(card);
    if (this.energy[team] < cost) throw new Error(`能量不足（需要 ${cost}）`);

    // 该格已被占用则不允许叠加
    if (this.engine.getUnitsAt(laneNum, colNum).some((u) => u.alive)) {
      throw new Error('该位置已有单位');
    }

    this.energy[team] -= cost;
    const side = TEAM_TO_SIDE[team];
    const unit = new BattleUnit({ card, lane: laneNum, col: colNum, team: side });
    unit.uid = ++this.uidSeq;
    this.engine.initUnitSpawnFade(unit);
    this.engine.units.push(unit);
    this.engine.pushLog(`【${card.name}】部署 → 第${laneNum + 1}路 ${colNum}列（${team}）`);
    return { unit: this.publicUnit(unit), energy: this.energy[team] };
  }

  publicUnit(u) {
    return {
      uid: u.uid,
      cardId: u.cardId,
      res: u.res,
      team: u.team,
      lane: u.lane,
      col: u.col,
      hp: Math.round(u.hp),
      maxHp: Math.round(u.maxHp),
      atk: Math.round(u.atk),
      state: u.stunnedUntil && this.engine.time < u.stunnedUntil ? 'stun'
        : u.frozenUntil && this.engine.time < u.frozenUntil ? 'frozen'
        : 'idle',
    };
  }

  /** 推进战斗（服务端固定步长） */
  tick(dt) {
    if (this.status !== 'playing') return;
    this.engine.tick(dt);
    // 能量回复（开局延时后）
    if (this.engine.time > ENERGY_REGEN_DELAY) {
      for (const team of ['blue', 'red']) {
        this.energy[team] = Math.min(ENERGY_MAX, this.energy[team] + ENERGY_REGEN * dt);
      }
    }
    // 胜负判定：基地血量
    if (this.engine.enemyHeroHp <= 0 || this.engine.heroHp <= 0) {
      this.status = 'finished';
      this.winner = this.engine.enemyHeroHp <= 0 ? 'blue' : 'red';
    }
  }

  /** 战场快照（广播给客户端渲染） */
  snapshot() {
    const eng = this.engine;
    this.lastSnapshot = {
      t: Math.round(eng.time * 100) / 100,
      status: this.status,
      winner: this.winner,
      heroHp: { blue: Math.round(eng.heroHp), red: Math.round(eng.enemyHeroHp) },
      energy: {
        blue: Math.round(this.energy.blue * 10) / 10,
        red: Math.round(this.energy.red * 10) / 10,
      },
      units: eng.units.filter((u) => u.alive).map((u) => this.publicUnit(u)),
      logs: eng.logs?.slice(-5) ?? [],
    };
    return this.lastSnapshot;
  }
}

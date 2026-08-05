/**
 * 服务端权威 PVP 对战（3v3 / 2v2 / 1v1 可配）。
 *
 * - 无头运行客户端 BattleEngine，由服务端作为唯一权威推进战斗。
 * - 蓝队在左半场（col 0-4），红队在右半场（col 7-11）。
 * - 每名玩家独立拥有阳光、食物和卡牌部署资源，不与队友共用。
 * - 胜负：一方基地（heroHp / enemyHeroHp）被攻破即失败。
 */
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
  set src(_value) {}
};
globalThis.fetch = async () => ({ ok: false });
globalThis.document = {
  createElement: () => ({
    getContext: () => ({}),
    addEventListener() {},
  }),
};
globalThis.performance = globalThis.performance ?? { now: () => 0 };

const { BattleEngine } = await import('../../src/battle/BattleEngine.js');
const { BattleUnit } = await import('../../src/battle/BattleUnit.js');
const {
  MAX_RESOURCE,
  RESOURCE_REGEN,
  RESOURCE_REGEN_INTERVAL,
  RESOURCE_START,
  usesFoodCost,
} = await import('../../src/battle/BattleConfig.js');

const TEAM_TO_SIDE = { blue: 'player', red: 'enemy' };
const BLUE_COLS = [0, 1, 2, 3, 4];
const RED_COLS = [7, 8, 9, 10, 11];
const BASE_HP = 3000;

function normalizeInstance(payload = {}) {
  const craftQuality = Math.max(1, Math.min(5, Math.round(Number(payload.craftQuality) || 1)));
  const strengthLv = Math.max(0, Math.min(6, Math.round(Number(payload.strengthLv ?? payload.star) || 0)));
  return {
    craftQuality,
    strengthLv,
    star: strengthLv,
  };
}

export class PvpBattle {
  constructor({ roomId, teamBlue, teamRed, db }) {
    this.roomId = roomId;
    this.db = db;
    this.teamBlue = teamBlue;
    this.teamRed = teamRed;
    this.engine = new BattleEngine(db, 1, [], null, {
      trainingMode: true,
      pvp: true,
    });
    this.engine.pvp = true;
    this.engine.heroMaxHp = BASE_HP;
    this.engine.heroHp = BASE_HP;
    this.engine.enemyHeroMaxHp = BASE_HP;
    this.engine.enemyHeroHp = BASE_HP;
    this.resources = new Map();
    for (const member of [...teamBlue, ...teamRed]) {
      this.resources.set(Number(member.userId), {
        sun: RESOURCE_START,
        food: RESOURCE_START,
      });
    }
    this.resourceTimer = 0;
    this.status = 'playing';
    this.winner = null;
    this.lastSnapshot = null;
    this.uidSeq = 100000;
  }

  teamOf(userId) {
    if (this.teamBlue.some((member) => Number(member.userId) === Number(userId))) return 'blue';
    if (this.teamRed.some((member) => Number(member.userId) === Number(userId))) return 'red';
    return null;
  }

  resourcesOf(userId) {
    const id = Number(userId);
    if (!this.resources.has(id)) {
      this.resources.set(id, { sun: RESOURCE_START, food: RESOURCE_START });
    }
    return this.resources.get(id);
  }

  publicResources(userId) {
    const resource = this.resourcesOf(userId);
    return {
      sun: Math.round(resource.sun * 100) / 100,
      food: Math.round(resource.food * 100) / 100,
    };
  }

  deployCost(card) {
    const amount = Math.max(0, Number(card.cost) || 0);
    return usesFoodCost(card)
      ? { sun: 0, food: amount }
      : { sun: amount, food: 0 };
  }

  validCol(team, col) {
    const columns = team === 'blue' ? BLUE_COLS : RED_COLS;
    return columns.includes(Number(col));
  }

  deploy(userId, payload = {}) {
    if (this.status !== 'playing') throw new Error('战斗已结束');
    const team = this.teamOf(userId);
    if (!team) throw new Error('你不是本房间玩家');

    const lane = Math.floor(Number(payload.lane));
    const col = Math.floor(Number(payload.col));
    if (lane < 0 || lane > 4) throw new Error('行数无效');
    if (!this.validCol(team, col)) throw new Error('只能在己方半场放置');

    const card = this.db.getById(Number(payload.cardId));
    if (!card || card.isActiveSkill?.() || Number(card.type) === 4) {
      throw new Error('卡牌不存在或不能直接部署');
    }

    const resource = this.resourcesOf(userId);
    const cost = this.deployCost(card);
    if (resource.sun < cost.sun || resource.food < cost.food) {
      const name = cost.food > 0 ? '食物' : '阳光';
      const amount = cost.food > 0 ? cost.food : cost.sun;
      throw new Error(`${name}不足（需要 ${amount}）`);
    }

    if (this.engine.getUnitsAt(lane, col).some((unit) => unit.alive)) {
      throw new Error('该位置已有单位');
    }

    resource.sun -= cost.sun;
    resource.food -= cost.food;

    const side = TEAM_TO_SIDE[team];
    const instance = normalizeInstance(payload);
    const unit = new BattleUnit({ card, lane, col, team: side, instance });
    unit.uid = ++this.uidSeq;
    unit.pvpOwnerUserId = Number(userId);
    this.engine.initUnitSpawnFade(unit);
    this.engine.units.push(unit);
    this.engine.pushDeployEffect?.(lane, col, unit.craftQuality);
    this.engine.pushLog(`【${card.name}】部署 → 第${lane + 1}路 ${col}列（${team}）`);

    return {
      unit: this.publicUnit(unit),
      resources: this.publicResources(userId),
    };
  }

  publicUnit(unit) {
    return {
      uid: unit.uid,
      cardId: unit.cardId,
      res: unit.res,
      team: unit.team,
      lane: unit.lane,
      col: unit.col,
      hp: Math.round(unit.hp * 100) / 100,
      maxHp: Math.round(unit.maxHp * 100) / 100,
      atk: Math.round(unit.atk * 100) / 100,
      craftQuality: unit.craftQuality,
      strengthLv: unit.strengthLv,
      ownerUserId: unit.pvpOwnerUserId ?? null,
      state: unit.stunnedUntil && this.engine.time < unit.stunnedUntil
        ? 'stun'
        : unit.frozenUntil && this.engine.time < unit.frozenUntil
          ? 'frozen'
          : 'idle',
    };
  }

  tick(dt) {
    if (this.status !== 'playing') return;
    this.engine.tick(dt);

    this.resourceTimer += dt;
    while (this.resourceTimer >= RESOURCE_REGEN_INTERVAL) {
      this.resourceTimer -= RESOURCE_REGEN_INTERVAL;
      for (const resource of this.resources.values()) {
        resource.sun = Math.min(MAX_RESOURCE, resource.sun + RESOURCE_REGEN);
        resource.food = Math.min(MAX_RESOURCE, resource.food + RESOURCE_REGEN);
      }
    }

    if (this.engine.enemyHeroHp <= 0 || this.engine.heroHp <= 0) {
      this.status = 'finished';
      this.winner = this.engine.enemyHeroHp <= 0 ? 'blue' : 'red';
    }
  }

  snapshot() {
    const engine = this.engine;
    const resourcesByUser = Object.fromEntries(
      [...this.resources.entries()].map(([userId, resource]) => [
        String(userId),
        {
          sun: Math.round(resource.sun * 100) / 100,
          food: Math.round(resource.food * 100) / 100,
        },
      ]),
    );

    this.lastSnapshot = {
      t: Math.round(engine.time * 100) / 100,
      status: this.status,
      winner: this.winner,
      heroHp: {
        blue: Math.round(engine.heroHp * 100) / 100,
        red: Math.round(engine.enemyHeroHp * 100) / 100,
      },
      resourcesByUser,
      units: engine.units.filter((unit) => unit.alive).map((unit) => this.publicUnit(unit)),
      logs: engine.logs?.slice(-5) ?? engine.log?.slice(-5) ?? [],
    };
    return this.lastSnapshot;
  }
}

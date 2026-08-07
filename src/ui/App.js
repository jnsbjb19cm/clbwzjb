import { CardDatabase } from '../core/CardDatabase.js';
import { ItemDatabase, InventoryStore } from '../core/ItemDatabase.js';
import { CardInventoryStore } from '../core/CardInventoryStore.js';
import { HeroSkillStore } from '../core/HeroSkillStore.js';
import { audio } from '../core/AudioManager.js';
import { authStore } from '../core/AuthStore.js';
import { CardGallery } from './CardGallery.js';
import { BattleView } from './BattleView.js';
import { MainCityView } from './MainCityView.js';
import { BagView } from './BagView.js';
import { SmithyView } from './SmithyView.js';
import { TalentView } from './TalentView.js';
import { PlaceholderView } from './PlaceholderView.js';
import { QuestView } from './QuestView.js';
import { ShopView } from './ShopView.js';
import { WorldMapView, markWorldStageCleared } from './WorldMapView.js';
import { RoomView } from './RoomView.js';
import { LoginView } from './LoginView.js';
import { getBattleRewards, grantPlayerExp } from '../core/PlayerProgression.js';

const BOTTOM_NAV = [
  { id: 'worldmap', label: '\u5730\u56FE' },
  { id: 'quest', label: '\u4EFB\u52A1' },
  { id: 'battle', label: '\u6218\u6597' },
  { id: 'smithy', label: '\u94C1\u5320\u94FA' },
  { id: 'shop', label: '\u5546\u57CE' },
  { id: 'guild', label: '\u516C\u4F1A' },
  { id: 'gallery', label: '\u56FE\u9274' },
  { id: 'bag', label: '\u80CC\u5305' },
  { id: 'social', label: '\u793E\u4EA4' },
  { id: 'main', label: '\u5927\u5385' },
];

const PLACEHOLDER_MODULES = new Set(['guild', 'social']);
const CITY_OVERLAY_ROUTES = new Set(['gallery', 'bag', 'smithy', 'talent', 'shop', 'guild', 'quest', 'worldmap', 'social']);

const CITY_BGM_ROUTES = new Set([
  'main',
  'gallery',
  'bag',
  'smithy',
  'talent',
  'shop',
  'guild',
  'quest',
  'worldmap',
  'social',
]);

export class App {
  constructor(root) {
    this.root = root;
    this.db = new CardDatabase();
    this.itemDb = new ItemDatabase();
    this.inventory = new InventoryStore(this.itemDb);
    this.cardInventory = new CardInventoryStore(this.db);
    if (this.cardInventory.getUsedCount() === 0) this.cardInventory.grantAllCollectibleCards();
    this.heroSkills = new HeroSkillStore(this.db);
    this.route = 'main';
    this.views = {};
    this.stats = this.db.getStats();
    this.player = this.loadPlayer();
  }

  mount() {
    if (!authStore.isLoggedIn()) {
      this.root.innerHTML = '';
      const login = new LoginView({
        onSuccess: () => {
          this.root.innerHTML = '';
          this.bootstrap();
        },
      });
      login.render(this.root);
      return;
    }
    if (!authStore.user) {
      authStore.restore().catch(() => {}).then(() => this.bootstrap());
      return;
    }
    this.bootstrap();
  }

  bootstrap() {
    this.root.innerHTML = '';
    this.root.append(this.renderShell());
    this.bindInteractionGuards();
    this.bindGlobalNotices();
    this.navigate('main');
    this.bindNav();
  }

  bindInteractionGuards() {
    if (this._guardsBound) return;
    this._guardsBound = true;

    document.addEventListener('dragstart', (e) => {
      const t = e.target;
      if (t instanceof HTMLImageElement) {
        e.preventDefault();
        return;
      }
      if (t instanceof HTMLCanvasElement && !t.closest('#drag-ghost')) e.preventDefault();
    }, true);

    document.addEventListener('contextmenu', (e) => {
      const t = e.target;
      if (t instanceof HTMLImageElement || t instanceof HTMLCanvasElement || t?.closest?.('.game-container')) {
        e.preventDefault();
      }
    });

    document.addEventListener('selectstart', (e) => {
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) return;
      if (t?.closest?.('.game-container, .battle-page, .deck-slot, .drag-ghost')) e.preventDefault();
    });
  }

  renderShell() {
    const el = document.createElement('div');
    el.className = 'app-shell';
    el.innerHTML = `
      <div id="view-root" class="view-root"></div>
      <div id="global-notice" class="global-notice hidden"><div><h2 id="global-notice-title"></h2><p id="global-notice-desc"></p><button type="button" id="global-notice-close">\u786E\u5B9A</button></div></div>
      <nav class="bottom-nav">${BOTTOM_NAV.map((n) => `<button type="button" class="bottom-nav-btn" data-route="${n.id}">${n.label}</button>`).join('')}
        <button type="button" class="bottom-nav-btn bottom-nav-logout" data-route="__logout" title="切换账号">登出</button>
      </nav>
    `;
    return el;
  }

  bindNav() {
    this.root.querySelectorAll('.bottom-nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.playSfx('click');
        if (btn.dataset.route === '__logout') {
          authStore.logout();
          this.views = {};
          this.mount();
          return;
        }
        this.navigate(btn.dataset.route);
      });
    });
  }

  static PLAYER_STORAGE_KEY = 'clbwz_player_v1';
  static DEFAULT_PLAYER = { level: 1, exp: 0, hp: 1000, gold: 12800, gem: 50, honor: 120, arena: 80 };

  loadPlayer() {
    try {
      const raw = localStorage.getItem(App.PLAYER_STORAGE_KEY);
      if (raw) return { ...App.DEFAULT_PLAYER, ...JSON.parse(raw) };
    } catch {}
    return { ...App.DEFAULT_PLAYER };
  }

  savePlayer() {
    try { localStorage.setItem(App.PLAYER_STORAGE_KEY, JSON.stringify(this.player)); } catch {}
  }

  syncMuteDisplay() {}

  updateResourceDisplay(sun, food) {
    const sunEl = this.root.querySelector('#ui-sun');
    const foodEl = this.root.querySelector('#ui-food');
    if (sunEl) sunEl.textContent = sun ?? '--';
    if (foodEl) foodEl.textContent = food ?? '--';
  }

  updateHeroHpBar(hp, maxHp) {
    const bar = this.root.querySelector('.hero-hp-bar div');
    if (!bar || hp == null || !maxHp) return;
    bar.style.width = `${Math.max(0, Math.min(100, (hp / maxHp) * 100))}%`;
  }

  updatePlayerDisplay() {
    this.savePlayer();
  }

  bindGlobalNotices() {
    if (this._noticesBound) return;
    this._noticesBound = true;
    this.root.addEventListener('click', (event) => {
      if (event.target.closest('#global-notice-close')) this.dismissGlobalNotice();
    });
    window.addEventListener('clbwz:quest-complete', (event) => {
      const quest = event.detail?.quest;
      this.showGlobalNotice('Quest complete', quest?.name ?? 'Quest complete');
    });
  }

  showGlobalNotice(title, desc) {
    const notice = this.root.querySelector('#global-notice');
    if (!notice) return;
    this._noticeQueue = this._noticeQueue ?? [];
    if (!notice.classList.contains('hidden')) {
      this._noticeQueue.push({ title, desc });
      return;
    }
    notice.querySelector('#global-notice-title').textContent = title;
    notice.querySelector('#global-notice-desc').textContent = desc;
    notice.classList.remove('hidden');
  }

  dismissGlobalNotice() {
    const notice = this.root.querySelector('#global-notice');
    if (!notice) return;
    notice.classList.add('hidden');
    const next = this._noticeQueue?.shift();
    if (next) this.showGlobalNotice(next.title, next.desc);
  }

  handleBattleResult({ won, stage }) {
    const reward = getBattleRewards(stage, won);
    let totalGold = reward.gold;
    let totalExp = reward.exp;
    const special = won ? markWorldStageCleared(stage.stage_id ?? stage.id) : { firstClear: false, rewards: [] };
    const specialText = [];
    if (special.firstClear) {
      for (const entry of special.rewards) {
        if (entry.type === 3) {
          totalGold += entry.amount;
          specialText.push(`首通金币 +${entry.amount}`);
        } else if (entry.type === 27) {
          totalExp += entry.amount;
          specialText.push(`首通经验 +${entry.amount}`);
        } else if (entry.type === 2) {
          const result = this.cardInventory.addCard(entry.amount, 0, { craftQuality: 1 });
          if (result.ok) {
            specialText.push(`首通卡牌： ${this.db.getById(entry.amount)?.name ?? entry.amount}`);
            QuestView.dispatch('card_collect', { count: 1 });
          }
        } else if (entry.type === 1) {
          if (this.inventory.addItem(entry.amount, 1)) {
            specialText.push(`首通道具： ${entry.amount}`);
          }
        }
      }
    }
    if (won && this._pendingBoss) this._pendingBoss = null;
    this.player.gold = (Number(this.player.gold) || 0) + totalGold;
    const progress = grantPlayerExp(this.player, totalExp);
    QuestView.dispatch('gold_gain', { amount: totalGold });
    this.updatePlayerDisplay();
    const levelText = progress.levelsGained > 0 ? `，等级 ${progress.level}` : '';
    const firstClearText = specialText.length ? `; ${specialText.join('; ')}` : '';
    this.showGlobalNotice(
      won ? '冒险胜利' : '战斗结束',
      `金币 +${totalGold}; 经验 +${totalExp}${levelText}${firstClearText}`,
    );
  }

  syncRouteBgm(route, prevRoute) {
    if (route === 'battle') return;
    if (route === 'room') {
      audio.playBgm('room', { fade: prevRoute === 'battle' });
      return;
    }
    if (!CITY_BGM_ROUTES.has(route)) return;
    const fromBattle = prevRoute === 'battle';
    const firstBoot = audio.getBgmKey() == null;
    audio.playBgm('city', { fade: fromBattle || firstBoot });
  }

  navigate(route, opts = {}) {
    const prevRoute = this.route;

    if (this.views.battle) {
      this.views.battle.destroy();
      this.views.battle = null;
    }
    if (this.views.room) {
      this.views.room.destroy();
      this.views.room = null;
    }
    document.body.classList.toggle('battle-immersive', route === 'battle');

    this.route = route;
    this.root.querySelectorAll('.bottom-nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.route === route);
    });

    const viewRoot = this.root.querySelector('#view-root');
    viewRoot.innerHTML = '';
    let renderRoot = viewRoot;
    if (CITY_OVERLAY_ROUTES.has(route)) {
      const city = new MainCityView((nextRoute) => this.navigate(nextRoute));
      city.render(viewRoot);
      const overlay = document.createElement('section');
      overlay.className = 'city-modal-overlay';
      overlay.innerHTML = `<div class="city-modal-window"><button type="button" class="city-modal-close" aria-label="关闭">X</button><div class="city-modal-content"></div></div>`;
      overlay.querySelector('.city-modal-close').addEventListener('click', () => this.navigate('main'));
      viewRoot.append(overlay);
      renderRoot = overlay.querySelector('.city-modal-content');
    }

    if (route === 'main') {
      const city = new MainCityView((r) => this.navigate(r));
      city.render(renderRoot);
      this.updateResourceDisplay('--', '--');
    } else if (route === 'gallery') {
      new CardGallery(this.db).render(renderRoot);
      this.updateResourceDisplay('--', '--');
    } else if (route === 'bag') {
      new BagView(
        this.itemDb,
        this.inventory,
        this.db,
        this.cardInventory,
        this.player,
        {
          onPlayerUpdate: () => this.updatePlayerDisplay(),
          onNavigate: (r, o) => this.navigate(r, o),
        },
      ).render(renderRoot);
      this.updateResourceDisplay('--', '--');
    } else if (route === 'smithy') {
      new SmithyView(
        this.db,
        this.itemDb,
        this.inventory,
        this.cardInventory,
        this.player,
        {
          onPlayerUpdate: () => this.updatePlayerDisplay(),
          onQuestEvent: (event, data) => QuestView.dispatch(event, data),
          initialTab: opts.tab,
          initialCardIndex: opts.cardIndex,
        },
      ).render(renderRoot);
      this.updateResourceDisplay('--', '--');
    } else if (route === 'worldmap') {
      new WorldMapView(
        this.player,
        this.db,
        this.cardInventory,
        this.inventory,
        { onPlayerUpdate: () => this.updatePlayerDisplay(), onNavigate: (r, o) => this.navigate(r, o) },
      ).render(renderRoot);
      this.updateResourceDisplay('--', '--');
    } else if (route === 'quest') {
      new QuestView(this.db, this.cardInventory, this.player, {
        onPlayerUpdate: () => this.updatePlayerDisplay(),
        itemDb: this.itemDb,
        inventory: this.inventory,
      }).render(renderRoot);
      this.updateResourceDisplay('--', '--');
    } else if (route === 'shop') {
      new ShopView(
        this.itemDb,
        this.inventory,
        this.db,
        this.cardInventory,
        this.player,
        { onPlayerUpdate: () => this.updatePlayerDisplay() },
      ).render(renderRoot);
      this.updateResourceDisplay('--', '--');
    } else if (route === 'talent') {
      new TalentView(this.db, this.heroSkills, this.player, { onPlayerUpdate: () => this.updatePlayerDisplay() }).render(renderRoot);
      this.updateResourceDisplay('--', '--');
    } else if (route === 'battle') {
      const battle = new BattleView(this.db, {
        cardInventory: this.cardInventory,
        heroSkills: this.heroSkills,
        player: this.player,
        onResourceChange: (sun, food) => this.updateResourceDisplay(sun, food),
        onHeroHpChange: (hp, maxHp) => this.updateHeroHpBar(hp, maxHp),
        onQuestEvent: (event, data) => QuestView.dispatch(event, data),
        onBattleResult: (result) => this.handleBattleResult(result),
        onNavigate: (nextRoute, nextOpts) => this.navigate(nextRoute, nextOpts),
        pvp: opts?.pvp,
        stageId: opts?.stageId,
        enemyRandomMode: opts?.enemyRandomMode ?? false,
        boss: opts?.boss || null,
      });
      battle.render(renderRoot);
      this.views.battle = battle;
    } else if (route === 'room') {
      const createAdventure = opts?.autoCreate && opts?.stageId
        ? {
            stageId: Number(opts.stageId),
            mapId: String(opts.mapId || '1'),
            stageName: opts.stageName || `野外关卡${Number(opts.stageId)}`,
          }
        : null;
      const room = new RoomView(this.db, {
        cardInventory: this.cardInventory,
        createBoss: opts?.createBoss,
        createAdventure,
        onNavigate: (r, o) => this.navigate(r, o),
      });
      room.render(renderRoot);
      this.views.room = room;
    } else if (PLACEHOLDER_MODULES.has(route)) {
      new PlaceholderView(route).render(renderRoot);
      this.updateResourceDisplay('--', '--');
    }

    this.syncRouteBgm(route, prevRoute);
    this.syncMuteDisplay();
  }
}

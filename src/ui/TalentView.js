import { audio } from '../core/AudioManager.js';
import { TALENT_NODE_MAP, TALENT_NODES } from '../core/TalentRegistry.js';
import {
  getSkillCooldownSec,
  getSkillEffect,
  getSkillIcon,
  getSkillMpCost,
  SKILL_HOTKEYS,
} from '../core/SkillRegistry.js';

export class TalentView {
  constructor(cardDb, heroSkills, player = null, { onPlayerUpdate, onNavigate } = {}) {
    this.cardDb = cardDb;
    this.heroSkills = heroSkills;
    this.player = player ?? { level: 1 };
    this.onPlayerUpdate = onPlayerUpdate;
    this.onNavigate = onNavigate;
    this.pickSlot = 0;
  }

  render(root) {
    this.root = root;
    const loadout = this.heroSkills.getLoadout();
    const pool = this.heroSkills.getSkillCards().filter(
      (card) => getSkillEffect(card.id) && this.heroSkills.isSkillUnlocked(card.id),
    );
    const extra = this.player.extraTalentPoints || 0;
    const available = this.heroSkills.getAvailableTalentPoints(this.player.level, extra);
    root.innerHTML = `
      <div class="page talent-page">
        <header class="talent-header">
          <div><h1>天赋树</h1><p>沿路线逐步解锁技能与属性，被动成长位于下方。</p></div>
          <div class="talent-header-actions">
            <div class="talent-points"><b>${available}</b><span>可用天赋点</span></div>
            <button type="button" id="talent-back-bag" class="btn-sm talent-back-bag">返回背包</button>
          </div>
        </header>
        <section class="talent-tree-panel">
          <div class="talent-branch-legend" aria-label="天赋分支">
            <span class="talent-legend-item north"><i></i>生命与治疗</span>
            <span class="talent-legend-item east"><i></i>火力与范围</span>
            <span class="talent-legend-item south"><i></i>魔力与雷电</span>
            <span class="talent-legend-item west"><i></i>控制与防御</span>
            <span class="talent-legend-item passive"><i></i>永久被动</span>
          </div>
          <div class="talent-tree-viewport" id="talent-tree-viewport">
            <div class="talent-camera" id="talent-camera">
            <div class="talent-tree-board talent-tree-canvas" id="talent-tree-board">
            <span class="talent-zone-label talent-zone-north">生命与治疗</span>
            <span class="talent-zone-label talent-zone-east">火力与范围</span>
            <span class="talent-zone-label talent-zone-south">魔力与雷电</span>
            <span class="talent-zone-label talent-zone-west">控制与防御</span>
            <span class="talent-zone-label talent-zone-passive">永久被动</span>
            ${this.renderConnections()}
            ${TALENT_NODES.map((node) => this.renderTalentNode(node)).join('')}
            </div>
            </div>
          </div>
          <p id="talent-tip" class="talent-tip">每提升1级获得1点天赋，当前最高50级。</p>
        </section>
        <section class="talent-equipped"><h2>战斗技能栏</h2><div class="talent-slots" id="talent-slots"></div></section>
        <section class="talent-pool"><h2>已解锁主动技能</h2><div class="talent-pool-grid" id="talent-pool"></div></section>
        <div class="talent-actions"><button type="button" id="talent-reset" class="btn-sm btn-ghost">重置天赋与技能栏</button></div>
      </div>`;
    this.renderSlots(root, loadout);
    this.renderPool(root, pool, loadout);
    this.bindEvents(root);
  }

  renderConnections() {
    return TALENT_NODES.flatMap((node) => node.prerequisites.map((parentId) => {
      const parent = TALENT_NODE_MAP.get(parentId);
      if (!parent) return '';
      const unlocked = this.heroSkills.isTalentUnlocked(node.id)
        && this.heroSkills.isTalentUnlocked(parent.id);
      const x1 = parent.x;
      const y1 = parent.y;
      const x2 = node.x;
      const y2 = node.y;
      const length = Math.hypot(x2 - x1, y2 - y1);
      const angle = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
      // L 形折线：先水平到子节点 x，再垂直（第五人格天赋横平竖直的树状连接）
      const cls = `talent-link${unlocked ? ' unlocked' : ''}`;
      const parts = [];
      if (x1 !== x2) {
        parts.push(`<i class="${cls} talent-link-h" style="--x:${Math.min(x1, x2)}%;--y:${y1}%;--w:${Math.abs(x2 - x1)}%"></i>`);
      }
      if (y1 !== y2) {
        parts.push(`<i class="${cls} talent-link-v" style="--x:${x2}%;--y:${Math.min(y1, y2)}%;--h:${Math.abs(y2 - y1)}%"></i>`);
      }
      return parts.join('');
    })).join('');
  }

  renderTalentNode(node) {
    const unlocked = this.heroSkills.isTalentUnlocked(node.id);
    const available = this.heroSkills.canUnlockTalent(node.id, this.player.level, this.player.extraTalentPoints || 0);
    const classes = (unlocked ? 'unlocked' : available ? 'available' : 'locked')
      + (node.kind === 'minor' ? ' minor' : '')
      + ` branch-${node.branch}`;
    const skill = node.skillId ? this.cardDb.getById(node.skillId) : null;
    const icon = skill ? getSkillIcon(skill) : node.id === 'core' ? '✦' : '◆';
    const prereqNames = node.prerequisites
      .filter((id) => !this.heroSkills.isTalentUnlocked(id))
      .map((id) => TALENT_NODE_MAP.get(id)?.name)
      .filter(Boolean);
    const title = prereqNames.length ? `需要先解锁：${prereqNames.join('、')}` : node.desc;
    return `<button type="button" class="talent-node ${classes}" data-node="${node.id}" style="--x:${node.x}%;--y:${node.y}%" title="${title}">
      <span>${icon}</span><strong>${node.name}</strong><small>${unlocked ? '已解锁' : node.cost ? `${node.cost}点` : '核心'}</small>
    </button>`;
  }

  renderSlots(root, loadout) {
    const el = root.querySelector('#talent-slots');
    el.innerHTML = loadout.map((skillId, index) => {
      const card = skillId ? this.cardDb.getById(skillId) : null;
      const hotkey = SKILL_HOTKEYS[index] ?? '';
      if (!card) return `<button type="button" class="talent-slot empty${index === this.pickSlot ? ' picking' : ''}" data-slot="${index}"><em>${hotkey}</em><span>空</span></button>`;
      const effect = getSkillEffect(card.id);
      return `<button type="button" class="talent-slot filled${index === this.pickSlot ? ' picking' : ''}" data-slot="${index}" title="${card.desc ?? ''}"><em>${hotkey}</em><span class="talent-skill-icon">${getSkillIcon(card)}</span><strong>${card.name}</strong><small>MP ${getSkillMpCost(card)} · CD ${getSkillCooldownSec(card)}s</small><small class="talent-fx">${effect?.label ?? ''}</small></button>`;
    }).join('');
  }

  renderPool(root, pool, loadout) {
    const el = root.querySelector('#talent-pool');
    el.innerHTML = pool.length ? pool.map((card) => {
      const equipped = loadout.includes(card.id);
      return `<button type="button" class="talent-pool-card${equipped ? ' equipped' : ''}" data-id="${card.id}" title="${card.desc ?? ''}"><span class="talent-skill-icon">${getSkillIcon(card)}</span><strong>${card.name}</strong><small>MP ${getSkillMpCost(card)}</small>${equipped ? '<em>已装备</em>' : ''}</button>`;
    }).join('') : '<p class="talent-empty">先在上方天赋树解锁主动技能。</p>';
  }

  bindEvents(root) {
    const tip = root.querySelector('#talent-tip');
    // 镜头系统：viewport 固定窗口 + camera 变换层（第五人格人格网标准做法）
    const viewport = root.querySelector('#talent-tree-viewport');
    const camera = root.querySelector('#talent-camera');
    const BOARD = 1200;
    let zoom = 0.5, panX = 0, panY = 0, dragging = false, sx = 0, sy = 0, startX = 0, startY = 0;
    // 限制拖动范围：内容不跑出视口（树小于视口时允许居中）
    const clampCamera = () => {
      const vw = viewport.clientWidth || 600;
      const vh = viewport.clientHeight || 600;
      const size = BOARD * zoom;
      const minX = Math.min(0, vw - size);
      const maxX = Math.max(0, vw - size);
      const minY = Math.min(0, vh - size);
      const maxY = Math.max(0, vh - size);
      panX = Math.max(minX, Math.min(maxX, panX));
      panY = Math.max(minY, Math.min(maxY, panY));
    };
    const updateCamera = () => {
      clampCamera();
      camera.style.transformOrigin = 'center center';
      camera.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
    };
    // 初始自适应：整棵树按视口尺寸缩放并居中，四边完整可见
    const fitView = () => {
      const vw = viewport.clientWidth || 600;
      const vh = viewport.clientHeight || 600;
      zoom = Math.max(0.2, Math.min(1.5, Math.min(vw / BOARD, vh / BOARD) * 0.85));
      panX = (vw - BOARD * zoom) / 2;
      panY = (vh - BOARD * zoom) / 2;
      updateCamera();
    };
    fitView();
    // 保险：布局完成后重算 + 窗口尺寸变化重算
    requestAnimationFrame(() => fitView());
    window.addEventListener('resize', fitView);
    // 滚轮缩放：围绕鼠标位置缩放
    viewport.addEventListener('wheel', (e) => {
      e.preventDefault();
      const oldZoom = zoom;
      zoom = Math.max(0.3, Math.min(1.8, zoom * (e.deltaY < 0 ? 1.1 : 0.9)));
      const rect = viewport.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      panX = mx - (mx - panX) * (zoom / oldZoom);
      panY = my - (my - panY) * (zoom / oldZoom);
      updateCamera();
    }, { passive: false });
    // 拖动：内容跟手（拖右树右移，符合直觉）
    viewport.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.target.closest('[data-node]')) return;
      dragging = true;
      sx = e.clientX; sy = e.clientY; startX = panX; startY = panY;
    });
    const onMove = (e) => {
      if (!dragging) return;
      panX = startX + (e.clientX - sx);
      panY = startY + (e.clientY - sy);
      updateCamera();
    };
    const onUp = () => { dragging = false; };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    root.querySelector('#talent-back-bag')?.addEventListener('click', () => {
      audio.playSfx('click');
      this.onNavigate?.('bag');
    });
    root.querySelector('#talent-tree-board')?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-node]');
      if (!button) return;
      const nodeId = button.dataset.node;
      const node = TALENT_NODE_MAP.get(nodeId);
      if (this.heroSkills.isTalentUnlocked(nodeId)) {
        tip.textContent = `${node.name}：${node.desc}`;
        return;
      }
      // Create ref object so HeroSkillStore can mutate extraTalentPoints
      const ref = { value: this.player.extraTalentPoints || 0 };
      if (!this.heroSkills.unlockTalent(nodeId, this.player.level, ref)) {
        const missing = node.prerequisites
          .filter((id) => !this.heroSkills.isTalentUnlocked(id))
          .map((id) => TALENT_NODE_MAP.get(id)?.name)
          .filter(Boolean);
        tip.textContent = missing.length
          ? `需要先解锁：${missing.join('、')}`
          : '可用天赋点不足，请先提升玩家等级。';
        return;
      }
      this.player.extraTalentPoints = ref.value;
      audio.playSfx('click');
      this.onPlayerUpdate?.();
      const rect = button.getBoundingClientRect();
      this.render(root);
      this.spawnTalentBurst(root, rect, nodeId);
    });

    root.querySelector('#talent-slots')?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-slot]');
      if (!button) return;
      audio.playClickCard();
      this.pickSlot = Number(button.dataset.slot);
      this.refreshSkills(root);
    });

    root.querySelector('#talent-pool')?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-id]');
      if (!button) return;
      const id = Number(button.dataset.id);
      const loadout = this.heroSkills.getLoadout();
      const existing = loadout.indexOf(id);
      if (existing >= 0 && existing !== this.pickSlot) {
        tip.textContent = '该技能已装备在其他槽位。';
        return;
      }
      if (!this.heroSkills.setSlot(this.pickSlot, id)) {
        tip.textContent = '该技能尚未解锁。';
        return;
      }
      audio.playClickCard();
      this.refreshSkills(root);
    });

    root.querySelector('#talent-reset')?.addEventListener('click', () => {
      // 返还解锁时消耗的额外技能点
      const refund = this.heroSkills.resetTalents();
      if (refund > 0) {
        this.player.extraTalentPoints = (this.player.extraTalentPoints || 0) + refund;
        this.onPlayerUpdate?.();
      }
      this.pickSlot = 0;
      audio.playSfx('click');
      this.render(root);
    });
  }


  /** 天赋激活动画：金色粒子爆发 + 节点光环（第五人格人格脉络风格） */
  spawnTalentBurst(root, rect, nodeId) {
    const board = root.querySelector('#talent-tree-board');
    if (rect && rect.width > 0) {
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const count = 26;
      for (let i = 0; i < count; i++) {
        const spark = document.createElement('span');
        spark.className = 'talent-spark';
        const ang = Math.random() * Math.PI * 2;
        const dist = 40 + Math.random() * 110;
        spark.style.left = `${cx}px`;
        spark.style.top = `${cy}px`;
        spark.style.setProperty('--bx', `${Math.cos(ang) * dist}px`);
        spark.style.setProperty('--by', `${Math.sin(ang) * dist}px`);
        document.body.appendChild(spark);
        setTimeout(() => spark.remove(), 900);
      }
    }
    const nodeEl = board?.querySelector(`[data-node="${nodeId}"]`);
    nodeEl?.classList.add('just-unlocked');
    setTimeout(() => nodeEl?.classList.remove('just-unlocked'), 800);
  }

  refreshSkills(root) {
    const loadout = this.heroSkills.getLoadout();
    const pool = this.heroSkills.getSkillCards().filter(
      (card) => getSkillEffect(card.id) && this.heroSkills.isSkillUnlocked(card.id),
    );
    this.renderSlots(root, loadout);
    this.renderPool(root, pool, loadout);
  }
}

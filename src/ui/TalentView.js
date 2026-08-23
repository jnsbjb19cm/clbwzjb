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
          <div><h1>天赋树</h1><p>从中央向四个方向解锁；大技能必须先点亮对应小技能。</p></div>
          <div class="talent-header-actions">
            <div class="talent-points"><b>${available}</b><span>可用天赋点</span></div>
            <button type="button" id="talent-back-bag" class="btn-sm talent-back-bag">返回背包</button>
          </div>
        </header>
        <section class="talent-tree-panel">
          <div class="talent-tree-board talent-tree-canvas" id="talent-tree-board">
            ${this.renderConnections()}
            ${TALENT_NODES.map((node) => this.renderTalentNode(node)).join('')}
          </div>
          <p id="talent-tip" class="talent-tip">每提升1级获得1点天赋，当前最高25级。</p>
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
      return `<i class="talent-link${unlocked ? ' unlocked' : ''}" style="--x:${x1}%;--y:${y1}%;--len:${length}%;--angle:${angle}deg"></i>`;
    })).join('');
  }

  renderTalentNode(node) {
    const unlocked = this.heroSkills.isTalentUnlocked(node.id);
    const available = this.heroSkills.canUnlockTalent(node.id, this.player.level, this.player.extraTalentPoints || 0);
    const classes = (unlocked ? 'unlocked' : available ? 'available' : 'locked')
      + (node.kind === 'minor' ? ' minor' : '');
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
      this.render(root);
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

  refreshSkills(root) {
    const loadout = this.heroSkills.getLoadout();
    const pool = this.heroSkills.getSkillCards().filter(
      (card) => getSkillEffect(card.id) && this.heroSkills.isSkillUnlocked(card.id),
    );
    this.renderSlots(root, loadout);
    this.renderPool(root, pool, loadout);
  }
}

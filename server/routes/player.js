import { Router } from 'express';
import { db, getPlayerSnapshot } from '../database.js';
import { requireAuth } from '../middleware/auth.js';

export const playerRouter = Router();
playerRouter.use(requireAuth);

function clampInt(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

playerRouter.get('/snapshot', (req, res) => {
  const snapshot = getPlayerSnapshot(req.user.id);
  if (!snapshot) return res.status(404).json({ message: '玩家数据不存在' });
  return res.json(snapshot);
});

playerRouter.put('/settings', (req, res) => {
  const musicVolume = clampInt(req.body.musicVolume, 0, 100);
  const effectVolume = clampInt(req.body.effectVolume, 0, 100);
  const showCardName = req.body.showCardName ? 1 : 0;
  db.prepare(`
    UPDATE player_settings
    SET music_volume=?, effect_volume=?, show_card_name=?
    WHERE user_id=?
  `).run(musicVolume, effectVolume, showCardName, req.user.id);
  return res.json({ ok: true, settings: { musicVolume, effectVolume, showCardName: Boolean(showCardName) } });
});

playerRouter.put('/profile', (req, res) => {
  const nickname = String(req.body.nickname || '').trim();
  if (nickname.length < 1 || nickname.length > 20) {
    return res.status(400).json({ message: '昵称长度必须为1到20个字符' });
  }
  db.prepare(`
    UPDATE player_profiles SET nickname=?, updated_at=CURRENT_TIMESTAMP WHERE user_id=?
  `).run(nickname, req.user.id);
  return res.json({ ok: true, nickname });
});

playerRouter.put('/selected-deck', (req, res) => {
  const deckNo = clampInt(req.body.deckNo, 1, 3);
  db.prepare(`
    UPDATE player_profiles SET selected_deck_no=?, updated_at=CURRENT_TIMESTAMP WHERE user_id=?
  `).run(deckNo, req.user.id);
  return res.json({ ok: true, deckNo });
});

playerRouter.put('/decks/:deckNo', (req, res) => {
  const deckNo = clampInt(req.params.deckNo, 1, 3);
  const rawCards = Array.isArray(req.body.cards) ? req.body.cards : [];
  const cards = rawCards.map(Number).filter((id) => Number.isInteger(id) && id > 0);
  if (cards.length < 1 || cards.length > 10) {
    return res.status(400).json({ message: '战团必须包含1到10张卡牌' });
  }
  if (new Set(cards).size !== cards.length) {
    return res.status(400).json({ message: '同一战团中不能重复卡牌' });
  }

  const owned = new Set(db.prepare('SELECT card_id FROM player_cards WHERE user_id=?').all(req.user.id).map((r) => r.card_id));
  if (cards.some((cardId) => !owned.has(cardId))) {
    return res.status(403).json({ message: '战团中包含未拥有的卡牌' });
  }

  const deck = db.prepare('SELECT id FROM player_decks WHERE user_id=? AND deck_no=?').get(req.user.id, deckNo);
  if (!deck) return res.status(404).json({ message: '战团不存在' });

  const save = db.transaction(() => {
    db.prepare('DELETE FROM deck_cards WHERE deck_id=?').run(deck.id);
    const insert = db.prepare('INSERT INTO deck_cards(deck_id,slot_index,card_id) VALUES(?,?,?)');
    cards.forEach((cardId, index) => insert.run(deck.id, index, cardId));
  });
  save();
  return res.json({ ok: true, deckNo, cards });
});

playerRouter.post('/migration/local-snapshot', (req, res) => {
  const alreadyHasProgress = db.prepare(`
    SELECT level, exp, gold, diamond FROM player_profiles WHERE user_id=?
  `).get(req.user.id);
  const isFresh = alreadyHasProgress && alreadyHasProgress.level === 1 && alreadyHasProgress.exp === 0 && alreadyHasProgress.gold === 12800 && alreadyHasProgress.diamond === 50;
  if (!isFresh) {
    return res.status(409).json({ message: '服务器已有正式数据，不能再次导入本地存档' });
  }

  const profile = req.body?.profile ?? {};
  const cards = Array.isArray(req.body?.cardInventory?.cards) ? req.body.cardInventory.cards : [];
  const decks = Array.isArray(req.body?.decks) ? req.body.decks : [];
  const settings = req.body?.settings ?? {};

  const migrate = db.transaction(() => {
    db.prepare(`
      UPDATE player_profiles
      SET level=?, exp=?, hp=?, gold=?, diamond=?, honor=?, arena=?, updated_at=CURRENT_TIMESTAMP
      WHERE user_id=?
    `).run(
      clampInt(profile.level, 1, 999),
      clampInt(profile.exp, 0, 2_000_000_000),
      clampInt(profile.hp, 0, 2_000_000_000),
      clampInt(profile.gold, 0, 2_000_000_000),
      clampInt(profile.gem ?? profile.diamond, 0, 2_000_000_000),
      clampInt(profile.honor, 0, 2_000_000_000),
      clampInt(profile.arena, 0, 2_000_000_000),
      req.user.id,
    );

    db.prepare(`
      UPDATE player_settings SET music_volume=?, effect_volume=?, show_card_name=? WHERE user_id=?
    `).run(
      clampInt(settings.musicVolume, 0, 100),
      clampInt(settings.effectVolume, 0, 100),
      settings.showCardName === false ? 0 : 1,
      req.user.id,
    );

    if (cards.length) {
      db.prepare('DELETE FROM player_cards WHERE user_id=?').run(req.user.id);
      const insertCard = db.prepare(`
        INSERT INTO player_cards(user_id,slot_index,card_id,star,craft_quality) VALUES(?,?,?,?,?)
      `);
      cards.slice(0, 500).forEach((card, index) => {
        const cardId = Number(card?.cardId);
        if (!Number.isInteger(cardId) || cardId <= 0) return;
        insertCard.run(
          req.user.id,
          Number.isInteger(card.slotIndex) ? card.slotIndex : index,
          cardId,
          clampInt(card.star ?? card.strengthLv, 0, 99),
          clampInt(card.craftQuality, 0, 99),
        );
      });
      db.prepare('UPDATE player_card_bags SET slot_count=? WHERE user_id=?').run(
        clampInt(req.body?.cardInventory?.slotCount, 1, 500), req.user.id,
      );
    }

    for (const entry of decks.slice(0, 3)) {
      const deckNo = clampInt(entry.deckNo, 1, 3);
      const deck = db.prepare('SELECT id FROM player_decks WHERE user_id=? AND deck_no=?').get(req.user.id, deckNo);
      if (!deck) continue;
      const deckCards = Array.isArray(entry.cards) ? entry.cards.map((c) => Number(c.cardId ?? c)).filter(Number.isInteger) : [];
      if (!deckCards.length || deckCards.length > 10 || new Set(deckCards).size !== deckCards.length) continue;
      db.prepare('DELETE FROM deck_cards WHERE deck_id=?').run(deck.id);
      const insert = db.prepare('INSERT INTO deck_cards(deck_id,slot_index,card_id) VALUES(?,?,?)');
      deckCards.forEach((cardId, index) => insert.run(deck.id, index, cardId));
    }
  });

  migrate();
  return res.json({ ok: true, snapshot: getPlayerSnapshot(req.user.id) });
});

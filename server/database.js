import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from './config.js';

fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });

export const db = new Database(config.databasePath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_login TEXT
);

CREATE TABLE IF NOT EXISTS player_profiles (
  user_id INTEGER PRIMARY KEY,
  nickname TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1 CHECK(level >= 1),
  exp INTEGER NOT NULL DEFAULT 0 CHECK(exp >= 0),
  hp INTEGER NOT NULL DEFAULT 1000 CHECK(hp >= 0),
  gold INTEGER NOT NULL DEFAULT 12800 CHECK(gold >= 0),
  diamond INTEGER NOT NULL DEFAULT 50 CHECK(diamond >= 0),
  honor INTEGER NOT NULL DEFAULT 120 CHECK(honor >= 0),
  arena INTEGER NOT NULL DEFAULT 80 CHECK(arena >= 0),
  selected_deck_no INTEGER NOT NULL DEFAULT 1 CHECK(selected_deck_no BETWEEN 1 AND 3),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS player_settings (
  user_id INTEGER PRIMARY KEY,
  music_volume INTEGER NOT NULL DEFAULT 80 CHECK(music_volume BETWEEN 0 AND 100),
  effect_volume INTEGER NOT NULL DEFAULT 80 CHECK(effect_volume BETWEEN 0 AND 100),
  show_card_name INTEGER NOT NULL DEFAULT 1 CHECK(show_card_name IN (0,1)),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS player_cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  slot_index INTEGER NOT NULL,
  card_id INTEGER NOT NULL,
  star INTEGER NOT NULL DEFAULT 0 CHECK(star >= 0),
  craft_quality INTEGER NOT NULL DEFAULT 1 CHECK(craft_quality >= 0),
  UNIQUE(user_id, slot_index),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_player_cards_user_card ON player_cards(user_id, card_id);

CREATE TABLE IF NOT EXISTS player_card_bags (
  user_id INTEGER PRIMARY KEY,
  slot_count INTEGER NOT NULL DEFAULT 200 CHECK(slot_count >= 1),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS player_decks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  deck_no INTEGER NOT NULL CHECK(deck_no BETWEEN 1 AND 3),
  name TEXT NOT NULL,
  UNIQUE(user_id, deck_no),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS deck_cards (
  deck_id INTEGER NOT NULL,
  slot_index INTEGER NOT NULL CHECK(slot_index BETWEEN 0 AND 9),
  card_id INTEGER NOT NULL,
  PRIMARY KEY(deck_id, slot_index),
  FOREIGN KEY(deck_id) REFERENCES player_decks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS player_items (
  user_id INTEGER NOT NULL,
  item_id INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0 CHECK(count >= 0),
  PRIMARY KEY(user_id, item_id),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS player_stage_progress (
  user_id INTEGER NOT NULL,
  stage_id TEXT NOT NULL,
  cleared INTEGER NOT NULL DEFAULT 0 CHECK(cleared IN (0,1)),
  best_stars INTEGER NOT NULL DEFAULT 0 CHECK(best_stars >= 0),
  clear_count INTEGER NOT NULL DEFAULT 0 CHECK(clear_count >= 0),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id, stage_id),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS player_quests (
  user_id INTEGER NOT NULL,
  quest_id TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0 CHECK(progress >= 0),
  claimed INTEGER NOT NULL DEFAULT 0 CHECK(claimed IN (0,1)),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id, quest_id),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS player_hero_skills (
  user_id INTEGER NOT NULL,
  skill_id TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1 CHECK(level >= 1),
  unlocked INTEGER NOT NULL DEFAULT 0 CHECK(unlocked IN (0,1)),
  PRIMARY KEY(user_id, skill_id),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS battle_results (
  id TEXT PRIMARY KEY,
  room_id INTEGER,
  mode TEXT NOT NULL,
  stage_id TEXT,
  winner_team TEXT,
  started_at TEXT,
  ended_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS player_battle_results (
  battle_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  team TEXT NOT NULL,
  won INTEGER NOT NULL CHECK(won IN (0,1)),
  settled INTEGER NOT NULL DEFAULT 0 CHECK(settled IN (0,1)),
  PRIMARY KEY(battle_id, user_id),
  FOREIGN KEY(battle_id) REFERENCES battle_results(id) ON DELETE CASCADE,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS player_rewards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  battle_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  reward_type TEXT NOT NULL,
  reward_id TEXT,
  amount INTEGER NOT NULL DEFAULT 1,
  UNIQUE(battle_id, user_id, reward_type, reward_id),
  FOREIGN KEY(battle_id) REFERENCES battle_results(id) ON DELETE CASCADE,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
`);

const STARTER_DECK = [1, 2, 4, 15, 19, 25, 22, 17, 11, 3];
const STARTER_EXTRA = [5, 6, 8, 12, 13, 20, 21, 23, 24, 26, 27, 28, 30, 31, 32, 33, 35, 36, 37, 38];

export function createPlayerData(userId, nickname) {
  const create = db.transaction(() => {
    db.prepare('INSERT INTO player_profiles(user_id,nickname) VALUES(?,?)').run(userId, nickname);
    db.prepare('INSERT INTO player_settings(user_id) VALUES(?)').run(userId);
    db.prepare('INSERT INTO player_card_bags(user_id) VALUES(?)').run(userId);

    const insertDeck = db.prepare('INSERT INTO player_decks(user_id,deck_no,name) VALUES(?,?,?)');
    const insertDeckCard = db.prepare('INSERT INTO deck_cards(deck_id,slot_index,card_id) VALUES(?,?,?)');
    for (let deckNo = 1; deckNo <= 3; deckNo += 1) {
      const result = insertDeck.run(userId, deckNo, `战团${deckNo}`);
      if (deckNo === 1) {
        STARTER_DECK.forEach((cardId, index) => insertDeckCard.run(result.lastInsertRowid, index, cardId));
      }
    }

    const allCards = [...new Set([...STARTER_DECK, ...STARTER_EXTRA])];
    const insertCard = db.prepare(`
      INSERT INTO player_cards(user_id,slot_index,card_id,star,craft_quality)
      VALUES(?,?,?,?,?)
    `);
    allCards.forEach((cardId, index) => insertCard.run(userId, index, cardId, 0, 1));
  });
  create();
}

export function getPlayerSnapshot(userId) {
  const profile = db.prepare(`
    SELECT user_id AS userId, nickname, level, exp, hp, gold,
           diamond, honor, arena, selected_deck_no AS selectedDeckNo
    FROM player_profiles WHERE user_id=?
  `).get(userId);
  if (!profile) return null;

  const settingsRow = db.prepare(`
    SELECT music_volume AS musicVolume, effect_volume AS effectVolume,
           show_card_name AS showCardName
    FROM player_settings WHERE user_id=?
  `).get(userId);
  const settings = {
    ...settingsRow,
    showCardName: Boolean(settingsRow?.showCardName),
  };

  const bag = db.prepare('SELECT slot_count AS slotCount FROM player_card_bags WHERE user_id=?').get(userId);
  const cards = db.prepare(`
    SELECT slot_index AS slotIndex, card_id AS cardId, star,
           craft_quality AS craftQuality
    FROM player_cards WHERE user_id=? ORDER BY slot_index
  `).all(userId);
  const items = db.prepare(`
    SELECT item_id AS itemId, count FROM player_items
    WHERE user_id=? AND count>0 ORDER BY item_id
  `).all(userId);
  const stages = db.prepare(`
    SELECT stage_id AS stageId, cleared, best_stars AS bestStars,
           clear_count AS clearCount
    FROM player_stage_progress WHERE user_id=? ORDER BY stage_id
  `).all(userId).map((row) => ({ ...row, cleared: Boolean(row.cleared) }));
  const quests = db.prepare(`
    SELECT quest_id AS questId, progress, claimed
    FROM player_quests WHERE user_id=? ORDER BY quest_id
  `).all(userId).map((row) => ({ ...row, claimed: Boolean(row.claimed) }));
  const heroSkills = db.prepare(`
    SELECT skill_id AS skillId, level, unlocked
    FROM player_hero_skills WHERE user_id=? ORDER BY skill_id
  `).all(userId).map((row) => ({ ...row, unlocked: Boolean(row.unlocked) }));

  const decks = db.prepare(`
    SELECT id, deck_no AS deckNo, name FROM player_decks
    WHERE user_id=? ORDER BY deck_no
  `).all(userId).map((deck) => ({
    ...deck,
    cards: db.prepare(`
      SELECT slot_index AS slotIndex, card_id AS cardId
      FROM deck_cards WHERE deck_id=? ORDER BY slot_index
    `).all(deck.id),
  }));

  return {
    profile,
    settings,
    cardInventory: { slotCount: bag?.slotCount ?? 200, cards },
    decks,
    items,
    stages,
    quests,
    heroSkills,
  };
}

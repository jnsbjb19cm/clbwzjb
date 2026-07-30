import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from './config.js';

fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });

export const db = new Database(config.databasePath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 username TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL,
 created_at TEXT DEFAULT CURRENT_TIMESTAMP,
 last_login TEXT
);

CREATE TABLE IF NOT EXISTS player_profiles (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_id INTEGER NOT NULL UNIQUE,
 nickname TEXT NOT NULL,
 level INTEGER DEFAULT 1,
 exp INTEGER DEFAULT 0,
 gold INTEGER DEFAULT 0,
 diamond INTEGER DEFAULT 0,
 honor INTEGER DEFAULT 0,
 arena INTEGER DEFAULT 0,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS player_settings (
 user_id INTEGER PRIMARY KEY,
 music_volume INTEGER DEFAULT 80,
 effect_volume INTEGER DEFAULT 80,
 show_card_name INTEGER DEFAULT 1,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS player_cards (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_id INTEGER NOT NULL,
 card_id INTEGER NOT NULL,
 count INTEGER DEFAULT 1,
 level INTEGER DEFAULT 1,
 quality INTEGER DEFAULT 0,
 UNIQUE(user_id, card_id),
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS player_decks (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_id INTEGER NOT NULL,
 deck_no INTEGER NOT NULL,
 name TEXT NOT NULL,
 UNIQUE(user_id, deck_no),
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS deck_cards (
 deck_id INTEGER NOT NULL,
 slot_index INTEGER NOT NULL,
 card_id INTEGER NOT NULL,
 PRIMARY KEY(deck_id, slot_index),
 FOREIGN KEY(deck_id) REFERENCES player_decks(id) ON DELETE CASCADE
);
`);

export function createPlayerData(userId, nickname) {
 const create = db.transaction(() => {
  db.prepare(`INSERT INTO player_profiles(user_id,nickname) VALUES(?,?)`).run(userId, nickname);
  db.prepare(`INSERT INTO player_settings(user_id) VALUES(?)`).run(userId);
  const deck = db.prepare(`INSERT INTO player_decks(user_id,deck_no,name) VALUES(?,?,?)`).run(userId, 1, '战团1');
  db.prepare(`INSERT INTO player_decks(user_id,deck_no,name) VALUES(?,?,?)`).run(userId, 2, '战团2');
  db.prepare(`INSERT INTO player_decks(user_id,deck_no,name) VALUES(?,?,?)`).run(userId, 3, '战团3');
 });
 create();
}

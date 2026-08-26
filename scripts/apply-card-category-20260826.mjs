import fs from 'node:fs';
import { withCardCategory } from '../src/core/CardCategory.js';

const path = 'src/data/card.json';
const cards = JSON.parse(fs.readFileSync(path, 'utf8'));
const migrated = cards.map(withCardCategory);
const changed = migrated.some((card, index) => card.card_category !== cards[index]?.card_category);

if (changed) {
  fs.writeFileSync(path, `${JSON.stringify(migrated, null, 2)}\n`, 'utf8');
  console.log(`card_category migrated for ${migrated.length} cards`);
} else {
  console.log(`card_category already present for ${migrated.length} cards`);
}

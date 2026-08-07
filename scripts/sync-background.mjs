/** 同步战斗背景资源到 Vite publicDir。 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ASSET_ROOT = path.join(ROOT, 'assets/battle');

const SOURCES = [
  {
    src: path.join(ROOT, 'resources/background'),
    out: path.join(ASSET_ROOT, 'background'),
    label: 'background',
  },
  {
    src: path.join(ROOT, 'resources/xinsucai'),
    out: path.join(ASSET_ROOT, 'xinsucai'),
    label: 'xinsucai',
  },
];

for (const source of SOURCES) {
  if (!fs.existsSync(source.src)) {
    console.warn(`skip missing battle asset directory: ${source.src}`);
    continue;
  }
  fs.mkdirSync(source.out, { recursive: true });
  const files = fs.readdirSync(source.src).filter((name) => /\.(png|jpg|jpeg|webp)$/i.test(name));
  for (const name of files) {
    fs.copyFileSync(path.join(source.src, name), path.join(source.out, name));
    console.log('sync', `${source.label}/${name}`);
  }
  console.log(`${source.label} sync complete: ${files.length} files`);
}

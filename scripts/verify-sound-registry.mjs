import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ATTACK_START_SOUNDS,
  BULLET_ATTACK_SOUNDS,
  CURSE_ATTACK_SOUNDS,
  DEATH_SOUNDS,
  DIGEST_ATTACK_SOUNDS,
  MOVE_SOUNDS,
  NEAR_ATTACK_SOUNDS,
  OTHER_SOUNDS,
  SKILL_SOUNDS,
} from '../src/core/SoundRegistry.js';

const xml = readFileSync(new URL('../assets/sound/effect/sound.xml', import.meta.url), 'utf8');

function section(name) {
  const match = xml.match(new RegExp(`<${name}>([\\s\\S]*?)<\\/${name}>`));
  assert.ok(match, `sound.xml缺少${name}节点`);
  return match[1];
}

function parse(name) {
  const result = {};
  for (const match of section(name).matchAll(/<fighter\s+id="(\d+)"\s+url="([^"]+)"\s*\/>/g)) {
    result[Number(match[1])] = `/${match[2]}`;
  }
  return result;
}

assert.deepEqual(ATTACK_START_SOUNDS, parse('send'), '攻击出手音映射必须与sound.xml一致');
assert.deepEqual(BULLET_ATTACK_SOUNDS, parse('bulletAttack'), '弹道命中音映射必须与sound.xml一致');
assert.deepEqual(NEAR_ATTACK_SOUNDS, parse('nearAttack'), '近战攻击音映射必须与sound.xml一致');
assert.deepEqual(DEATH_SOUNDS, parse('death'), '死亡音映射必须与sound.xml一致');
assert.deepEqual(DIGEST_ATTACK_SOUNDS, parse('digestAttack'), '吞噬音映射必须与sound.xml一致');
assert.deepEqual(CURSE_ATTACK_SOUNDS, parse('curseAttack'), '魅惑/诅咒音映射必须与sound.xml一致');
assert.deepEqual(OTHER_SOUNDS, parse('other'), '附加攻击音映射必须与sound.xml一致');
assert.deepEqual(MOVE_SOUNDS, parse('underMove'), '特殊移动音映射必须与sound.xml一致');

const originalSkills = parse('skill');
for (const [id, src] of Object.entries(originalSkills)) {
  assert.equal(SKILL_SOUNDS[id], src, `技能${id}音效必须与sound.xml一致`);
}

console.log('Sound registry matches the original sound.xml mappings.');

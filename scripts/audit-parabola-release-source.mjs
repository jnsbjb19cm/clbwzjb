import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { XMLParser } from 'fast-xml-parser';
import { buildPose, parseArmature, toArray } from './lib/dragonbones-bake.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const xmlPath = path.join(ROOT, 'assets/assets/dySkeletonXML/soldier_skeleton.xml');
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  parseAttributeValue: false,
  trimValues: true,
});
const doc = parser.parse(fs.readFileSync(xmlPath, 'utf8'));
const dragon = doc.dragonBones ?? doc;
const armatures = toArray(dragon.armature);
const byName = new Map(armatures.map((arm) => [String(arm.name), arm]));

function attackNames(arm) {
  return Object.keys(arm.animations ?? {}).filter((key) => key === 'attacking' || /^attacking_/.test(key));
}

function slotLabels(arm, boneName) {
  const slots = (arm.slots ?? []).filter((slot) => slot.parent === boneName || slot.name === boneName);
  return slots.map((slot) => {
    const displays = (slot.displays ?? []).map((display) => String(display.name ?? '')).filter(Boolean);
    return `${slot.name}:${displays.join('|')}`;
  });
}

function suspicious(label) {
  return /bullet|blt|子弹|投|手|臂|腕|武器|椰|南瓜|球|弹|炮|石/i.test(label);
}

for (const res of [9, 17, 54, 72]) {
  const raw = byName.get(`MC${res}`);
  if (!raw) {
    console.log(`[release-audit] MC${res}: missing`);
    continue;
  }
  const arm = parseArmature(raw, `MC${res}`);
  const names = attackNames(arm);
  for (const animName of names) {
    const anim = arm.animations[animName];
    const duration = Math.max(1, Number(anim?.duration) || 1);
    const rows = [];
    for (const boneName of Object.keys(anim?.timelines ?? {})) {
      const samples = [];
      for (let frame = 0; frame < duration; frame += 1) {
        const pose = buildPose(arm, animName, frame);
        const bone = pose?.bonePose?.[boneName];
        if (!bone?.matrix) continue;
        samples.push({
          frame,
          x: Number(bone.matrix.tx) || 0,
          y: Number(bone.matrix.ty) || 0,
          visible: bone.visible !== false && bone.displayIndex !== -1,
          displayIndex: bone.displayIndex,
        });
      }
      if (!samples.length) continue;
      const visible = samples.filter((sample) => sample.visible);
      const source = visible.length ? visible : samples;
      const minY = source.reduce((best, sample) => sample.y < best.y ? sample : best, source[0]);
      const maxY = source.reduce((best, sample) => sample.y > best.y ? sample : best, source[0]);
      const minX = Math.min(...source.map((sample) => sample.x));
      const maxX = Math.max(...source.map((sample) => sample.x));
      const labels = slotLabels(arm, boneName);
      rows.push({
        boneName,
        labels,
        minYFrame: minY.frame,
        minY: minY.y,
        maxY: maxY.y,
        yRange: maxY.y - minY.y,
        xRange: maxX - minX,
        firstVisible: visible[0]?.frame ?? null,
        lastVisible: visible.at(-1)?.frame ?? null,
        suspicious: suspicious(`${boneName} ${labels.join(' ')}`),
      });
    }
    rows.sort((a, b) => Number(b.suspicious) - Number(a.suspicious) || b.yRange - a.yRange || b.xRange - a.xRange);
    console.log(`[release-audit] MC${res} ${animName} duration=${duration} generic42=${Math.max(1, Math.round(duration * 0.42))}`);
    for (const row of rows.slice(0, 12)) {
      console.log(JSON.stringify(row));
    }
  }
}

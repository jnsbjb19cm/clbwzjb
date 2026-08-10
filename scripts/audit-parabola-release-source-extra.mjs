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
const rawArmatures = toArray(dragon.armature);
const rawByName = new Map(rawArmatures.map((arm) => [String(arm.name), arm]));

function attackNames(arm) {
  return Object.keys(arm.animations ?? {}).filter((key) => key === 'attacking' || /^attacking_/.test(key));
}

function slotLabels(arm, boneName) {
  return (arm.slots ?? [])
    .filter((slot) => slot.parent === boneName || slot.name === boneName)
    .map((slot) => `${slot.name}:${(slot.displays ?? []).map((display) => String(display.name ?? '')).filter(Boolean).join('|')}`);
}

function suspicious(label) {
  return /bullet|blt|子弹|投|手|臂|腕|武器|椰|南瓜|球|弹|炮|石|豆|果|面包|玉米/i.test(label);
}

function rawAttack(raw, name) {
  return toArray(raw?.animation).find((anim) => String(anim?.name) === name) ?? null;
}

function compactFrame(frame, index) {
  return {
    index,
    duration: Number(frame?.duration ?? 1),
    displayIndex: frame?.displayIndex == null ? null : Number(frame.displayIndex),
    event: frame?.event ?? null,
    sound: frame?.sound ?? null,
    action: frame?.action ?? null,
    x: frame?.transform?.x == null ? null : Number(frame.transform.x),
    y: frame?.transform?.y == null ? null : Number(frame.transform.y),
    skX: frame?.transform?.skX == null ? null : Number(frame.transform.skX),
    skY: frame?.transform?.skY == null ? null : Number(frame.transform.skY),
  };
}

for (const res of [20, 70, 82]) {
  const raw = rawByName.get(`MC${res}`);
  if (!raw) {
    console.log(`[release-audit] MC${res}: missing`);
    continue;
  }
  const arm = parseArmature(raw, `MC${res}`);
  for (const animName of attackNames(arm)) {
    const anim = arm.animations[animName];
    const duration = Math.max(1, Number(anim?.duration) || 1);
    const rawAnim = rawAttack(raw, animName);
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
          displayIndex: bone.displayIndex ?? null,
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
        samples,
      });
    }

    rows.sort((a, b) => Number(b.suspicious) - Number(a.suspicious) || b.yRange - a.yRange || b.xRange - a.xRange);
    console.log(`[release-audit] MC${res} ${animName} duration=${duration} generic42=${Math.max(1, Math.round(duration * 0.42))}`);

    const topFrames = toArray(rawAnim?.frame).map(compactFrame);
    if (topFrames.length) console.log(`[release-audit] MC${res} ${animName} topFrames=${JSON.stringify(topFrames)}`);

    const rawTimelines = toArray(rawAnim?.timeline);
    for (const row of rows.slice(0, 16)) {
      const { samples, ...summary } = row;
      console.log(JSON.stringify(summary));
      if (!row.suspicious && row.yRange < 0.5 && row.xRange < 0.5) continue;
      const timeline = rawTimelines.find((item) => String(item?.name) === row.boneName);
      const frames = toArray(timeline?.frame).map(compactFrame);
      if (frames.length) {
        console.log(`[release-audit] MC${res} ${animName} timeline ${row.boneName} raw=${JSON.stringify(frames)}`);
      }
      if (row.suspicious || row.yRange >= 4 || row.xRange >= 4) {
        console.log(`[release-audit] MC${res} ${animName} timeline ${row.boneName} samples=${JSON.stringify(samples)}`);
      }
    }
  }
}

throw new Error('release audit complete — intentional diagnostic stop');

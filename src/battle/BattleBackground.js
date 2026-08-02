/**
 * 战斗场地分层：草地底图 + 地图层 + 左右柱；Boss 战隐藏右柱。
 */
export const COLUMN_RIGHT_W = 370;
export const MAP_COUNT = 9;

const PVE_SCENE_SETS = Object.freeze({
  4: { base: 'backice.png', left: 'leftice.png', right: 'rightice.png' },
  7: { base: 'backrock.png', left: 'leftrock.png', right: 'rightrock.png' },
});

/**
 * @param {object} stage
 * @param {{ trainingMode?: boolean, pvpMode?: boolean, useMap?: boolean }} opts
 */
export function resolveBattleBackground(
  stage,
  { trainingMode = false, pvpMode = false, useMap = true } = {},
) {
  const isBoss = stage?.stage_type === 2;
  const columnSet = 1;

  let mapIndex = 1;
  if (pvpMode) {
    mapIndex = 1 + Math.floor(Math.random() * MAP_COUNT);
  } else if (!trainingMode && stage?.mapBg_res) {
    mapIndex = Math.min(MAP_COUNT, Math.max(1, Number(stage.mapBg_res) || 1));
  }

  const scene = !trainingMode && !pvpMode ? PVE_SCENE_SETS[mapIndex] : null;
  const baseUrl = scene ? `/battle/background/${scene.base}` : '/battle/background/grassbg.jpg';
  const mapUrl = scene
    ? baseUrl
    : (useMap ? `/battle/background/map-${mapIndex}.png` : baseUrl);
  const leftColumnUrl = scene
    ? `/battle/background/${scene.left}`
    : `/battle/background/leftcolumn${columnSet}.png`;
  const rightColumnUrl = scene
    ? `/battle/background/${scene.right}`
    : `/battle/background/rightcolumn${columnSet}.png`;

  return {
    baseUrl,
    grassUrl: baseUrl,
    grassCorridorUrl: '/battle/background/grass-corridor.jpg',
    useMap: Boolean(useMap && !scene),
    mapUrl,
    sceneKey: scene ? (mapIndex === 4 ? 'ice' : 'rock') : 'default',
    leftColumnUrl,
    rightColumnUrl,
    showLeftColumn: true,
    showRightColumn: !isBoss,
    columnRightW: COLUMN_RIGHT_W,
    mapIndex,
    isBoss,
  };
}

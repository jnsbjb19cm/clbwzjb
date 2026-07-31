/**
 * 战斗场地分层：草地底图 + 地图层 + 左右柱；Boss 战隐藏右柱。
 */
export const COLUMN_RIGHT_W = 370;
export const MAP_COUNT = 9;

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

  const baseUrl = '/battle/background/grassbg.jpg';
  const mapUrl = useMap ? `/battle/background/map-${mapIndex}.png` : baseUrl;
  const leftColumnUrl = `/battle/background/leftcolumn${columnSet}.png`;
  const rightColumnUrl = `/battle/background/rightcolumn${columnSet}.png`;

  return {
    baseUrl,
    grassUrl: baseUrl,
    grassCorridorUrl: '/battle/background/grass-corridor.jpg',
    useMap,
    mapUrl,
    leftColumnUrl,
    rightColumnUrl,
    showLeftColumn: true,
    showRightColumn: !isBoss,
    columnRightW: COLUMN_RIGHT_W,
    mapIndex,
    isBoss,
  };
}

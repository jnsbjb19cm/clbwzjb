import './ui/BattleRoomExact.css';
import './ui/BattleRoomStability.css';
import './ui/BattleHandExact.css';
import { installExactBattleRoom } from './ui/BattleRoomExact.js';
import { installBattleRoomFlowPatch } from './ui/BattleRoomFlowPatch.js';
import { installBattleRoomStabilityPatch } from './ui/BattleRoomStabilityPatch.js';
import { installExactBattleHand } from './ui/BattleHandExact.js';
import { App } from './ui/App.js';

installBattleRoomFlowPatch();
installBattleRoomStabilityPatch();
installExactBattleRoom();
installExactBattleHand();

const app = new App(document.getElementById('app'));
app.mount();

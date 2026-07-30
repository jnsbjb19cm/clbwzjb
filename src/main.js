import './ui/BattleRoomExact.css';
import './ui/BattleHandExact.css';
import { installExactBattleRoom } from './ui/BattleRoomExact.js';
import { installBattleRoomFlowPatch } from './ui/BattleRoomFlowPatch.js';
import { installExactBattleHand } from './ui/BattleHandExact.js';
import { App } from './ui/App.js';

installBattleRoomFlowPatch();
installExactBattleRoom();
installExactBattleHand();

const app = new App(document.getElementById('app'));
app.mount();

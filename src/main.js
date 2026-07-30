import './ui/BattleRoomExact.css';
import { installExactBattleRoom } from './ui/BattleRoomExact.js';
import { installBattleRoomFlowPatch } from './ui/BattleRoomFlowPatch.js';
import { App } from './ui/App.js';

installBattleRoomFlowPatch();
installExactBattleRoom();

const app = new App(document.getElementById('app'));
app.mount();

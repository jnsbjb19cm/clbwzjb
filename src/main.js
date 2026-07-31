import './ui/BattleRoomExact.css';
import './ui/BattleRoomStability.css';
import './ui/BattleHandExact.css';
import './ui/BattleCriticalFixes.css';
import { installExactBattleRoom } from './ui/BattleRoomExact.js';
import { installBattleRoomFlowPatch } from './ui/BattleRoomFlowPatch.js';
import { installBattleRoomStabilityPatch } from './ui/BattleRoomStabilityPatch.js';
import { installExactBattleHand } from './ui/BattleHandExact.js';
import { installBattleCriticalFixes } from './ui/BattleCriticalFixes.js';
import { App } from './ui/App.js';

installBattleRoomFlowPatch();
installBattleRoomStabilityPatch();
installExactBattleRoom();
installExactBattleHand();
installBattleCriticalFixes();

const app = new App(document.getElementById('app'));
app.mount();

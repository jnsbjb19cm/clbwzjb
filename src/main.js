import './ui/BattleRoomExact.css';
import './ui/BattleRoomStability.css';
import './ui/BattleHandExact.css';
import './ui/BattleCriticalFixes.css';
import './ui/BattleLayoutPass.css';
import './ui/BattleLayoutFinalOverrides.css';
import './ui/BattleRoomRebuild.css';
import { installExactBattleRoom } from './ui/BattleRoomExact.js';
import { installBattleRoomFlowPatch } from './ui/BattleRoomFlowPatch.js';
import { installBattleRoomStabilityPatch } from './ui/BattleRoomStabilityPatch.js';
import { installExactBattleHand } from './ui/BattleHandExact.js';
import { installBattleCriticalFixes } from './ui/BattleCriticalFixes.js';
import { installBattleRuntimeFixes } from './ui/BattleRuntimeFixes.js';
import { installBattleLayoutPass } from './ui/BattleLayoutPass.js';
import { installBattleRoomRebuild } from './ui/BattleRoomRebuild.js';
import { App } from './ui/App.js';

installBattleRoomFlowPatch();
installBattleRoomStabilityPatch();
installExactBattleRoom();
installExactBattleHand();
installBattleCriticalFixes();
installBattleRuntimeFixes();
installBattleLayoutPass();
installBattleRoomRebuild();

const app = new App(document.getElementById('app'));
app.mount();

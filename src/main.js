import './ui/BattleRoomExact.css';
import { installExactBattleRoom } from './ui/BattleRoomExact.js';
import { App } from './ui/App.js';

installExactBattleRoom();

const app = new App(document.getElementById('app'));
app.mount();

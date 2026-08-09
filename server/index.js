import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import '../src/battle/BattleEngineBaseEdgeCompat.js';
import { installBattleMeleeContactFinal } from '../src/battle/BattleMeleeContactFinal.js';
import { installBattleMushroomProjectileFinal } from '../src/battle/BattleMushroomProjectileFinal.js';
import { config } from './config.js';
import './database.js';
import { authRouter } from './routes/auth.js';
import { playerRouter } from './routes/player.js';
import { getPvpCardDb } from './battle/PvpCardDb.js';
import { installPvpGameplayFinal } from './battle/PvpGameplayInstall.js';
import { installPvpCombatPolishFinal } from './battle/PvpCombatPolishFinal.js';
import { installPvpSpecialSymmetryFinal } from './battle/PvpSpecialSymmetryFinal.js';
import { installPvpBaseDamageSymmetryFinal } from './battle/PvpBaseDamageSymmetryFinal.js';
import { installPvpRound2Gameplay } from './battle/PvpRound2Gameplay.js';
import { installCoopBossOwnerResourceFinal } from './battle/CoopBossOwnerResourceFinal.js';
import { installRoomBossRound2Fix } from './rooms/RoomBossRound2Fix.js';
import { registerSocketHandlers } from './socket/registerSocketHandlers.js';
import { registerPvpAuthorityHandlers } from './socket/registerPvpAuthorityHandlers.js';

installPvpGameplayFinal();
installPvpCombatPolishFinal();
installPvpSpecialSymmetryFinal();
installPvpBaseDamageSymmetryFinal();
installPvpRound2Gameplay();
installBattleMeleeContactFinal();
installBattleMushroomProjectileFinal();
installCoopBossOwnerResourceFinal();
installRoomBossRound2Fix();

const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: config.clientOrigin, credentials: true }));
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'clbwzzz-server', time: new Date().toISOString() });
});
app.use('/api/auth', authRouter);
app.use('/api/player', playerRouter);
app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ message: '服务器内部错误' });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: config.clientOrigin, credentials: true },
  transports: ['websocket', 'polling'],
});
registerSocketHandlers(io);
registerPvpAuthorityHandlers(io, { cardDb: getPvpCardDb() });

server.listen(config.port, () => {
  console.log(`[clbwzzz] server listening on http://localhost:${config.port}`);
});

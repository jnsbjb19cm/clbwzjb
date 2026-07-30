import { db } from '../database.js';
import { verifyToken } from '../middleware/auth.js';
import { roomManager } from '../rooms/RoomManager.js';

function ackOk(ack, data = {}) {
  if (typeof ack === 'function') ack({ ok: true, ...data });
}

function ackError(ack, error) {
  if (typeof ack === 'function') ack({ ok: false, message: error instanceof Error ? error.message : String(error) });
}

function loadSocketUser(userId) {
  return db.prepare(`
    SELECT u.id, u.username, p.nickname, p.level,
           p.selected_deck_no AS selectedDeckNo
    FROM users u JOIN player_profiles p ON p.user_id=u.id
    WHERE u.id=?
  `).get(userId);
}

export function registerSocketHandlers(io) {
  io.use((socket, next) => {
    try {
      const raw = socket.handshake.auth?.token || socket.handshake.headers.authorization || '';
      const token = String(raw).replace(/^Bearer\s+/i, '').trim();
      const payload = verifyToken(token);
      const user = loadSocketUser(Number(payload.id));
      if (!user) return next(new Error('玩家不存在'));
      socket.user = user;
      return next();
    } catch {
      return next(new Error('未登录或登录状态失效'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.user.id;
    const restored = roomManager.reconnect(userId, socket.id);
    if (restored) {
      socket.join(`room:${restored.id}`);
      socket.emit('room:snapshot', restored);
      socket.to(`room:${restored.id}`).emit('room:snapshot', restored);
    }

    socket.emit('rooms:list', roomManager.listRooms());

    socket.on('rooms:list', (_payload, ack) => ackOk(ack, { rooms: roomManager.listRooms() }));

    socket.on('room:create', (payload = {}, ack) => {
      try {
        const room = roomManager.createRoom({
          user: { ...socket.user, socketId: socket.id },
          mode: payload.mode,
          stageId: payload.stageId,
          mapId: payload.mapId,
        });
        socket.join(`room:${room.id}`);
        io.emit('rooms:list', roomManager.listRooms());
        io.to(`room:${room.id}`).emit('room:snapshot', room);
        ackOk(ack, { room });
      } catch (error) { ackError(ack, error); }
    });

    socket.on('room:join', (payload = {}, ack) => {
      try {
        const room = roomManager.joinRoom({
          roomId: payload.roomId,
          preferredTeam: payload.team,
          user: { ...socket.user, socketId: socket.id },
        });
        socket.join(`room:${room.id}`);
        io.emit('rooms:list', roomManager.listRooms());
        io.to(`room:${room.id}`).emit('room:snapshot', room);
        ackOk(ack, { room });
      } catch (error) { ackError(ack, error); }
    });

    socket.on('room:leave', (_payload, ack) => {
      try {
        const oldRoom = roomManager.getRoomByUser(userId);
        const roomId = oldRoom?.id;
        const snapshot = roomManager.leave(userId);
        if (roomId) socket.leave(`room:${roomId}`);
        if (roomId && snapshot) io.to(`room:${roomId}`).emit('room:snapshot', snapshot);
        io.emit('rooms:list', roomManager.listRooms());
        ackOk(ack, { room: snapshot });
      } catch (error) { ackError(ack, error); }
    });

    socket.on('room:ready', (payload = {}, ack) => {
      try {
        const room = roomManager.setReady(userId, payload.ready);
        io.to(`room:${room.id}`).emit('room:snapshot', room);
        ackOk(ack, { room });
      } catch (error) { ackError(ack, error); }
    });

    socket.on('room:set-deck', (payload = {}, ack) => {
      try {
        const room = roomManager.setDeck(userId, payload.deckNo);
        io.to(`room:${room.id}`).emit('room:snapshot', room);
        ackOk(ack, { room });
      } catch (error) { ackError(ack, error); }
    });

    socket.on('room:switch-team', (_payload, ack) => {
      try {
        const room = roomManager.switchTeam(userId);
        io.to(`room:${room.id}`).emit('room:snapshot', room);
        ackOk(ack, { room });
      } catch (error) { ackError(ack, error); }
    });

    socket.on('room:change-map', (payload = {}, ack) => {
      try {
        const room = roomManager.changeMap(userId, payload.mapId);
        io.to(`room:${room.id}`).emit('room:snapshot', room);
        ackOk(ack, { room });
      } catch (error) { ackError(ack, error); }
    });

    socket.on('room:chat', (payload = {}, ack) => {
      try {
        const result = roomManager.addChat(userId, payload.text);
        io.to(`room:${result.room.id}`).emit('room:chat', result.message);
        ackOk(ack, { message: result.message });
      } catch (error) { ackError(ack, error); }
    });

    socket.on('room:kick', (payload = {}, ack) => {
      try {
        const targetId = Number(payload.userId);
        const targetMember = roomManager.getRoomByUser(targetId)?.members.get(targetId);
        const targetSocket = targetMember?.socketId ? io.sockets.sockets.get(targetMember.socketId) : null;
        const room = roomManager.kick(userId, targetId);
        targetSocket?.leave(`room:${room.id}`);
        targetSocket?.emit('room:kicked', { roomId: room.id });
        io.to(`room:${room.id}`).emit('room:snapshot', room);
        io.emit('rooms:list', roomManager.listRooms());
        ackOk(ack, { room });
      } catch (error) { ackError(ack, error); }
    });

    socket.on('room:start', (_payload, ack) => {
      try {
        const room = roomManager.markStarted(userId);
        io.to(`room:${room.id}`).emit('room:starting', {
          room,
          countdownMs: 3000,
          battleProtocol: 'server-authoritative-v1',
        });
        io.emit('rooms:list', roomManager.listRooms());
        ackOk(ack, { room });
      } catch (error) { ackError(ack, error); }
    });

    socket.on('disconnect', () => {
      const snapshot = roomManager.disconnect(userId, (roomId, roomAfterExpiry) => {
        if (roomAfterExpiry) io.to(`room:${roomId}`).emit('room:snapshot', roomAfterExpiry);
        io.emit('rooms:list', roomManager.listRooms());
      });
      if (snapshot) io.to(`room:${snapshot.id}`).emit('room:snapshot', snapshot);
    });
  });
}

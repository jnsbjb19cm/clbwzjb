import { io } from 'socket.io-client';

const DEFAULT_SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001';

export class SocketClient {
  constructor({ url = DEFAULT_SOCKET_URL, getToken = () => '' } = {}) {
    this.url = url;
    this.getToken = getToken;
    this.socket = null;
  }

  connect() {
    if (this.socket?.connected) return this.socket;
    if (!this.socket) {
      this.socket = io(this.url, {
        autoConnect: false,
        auth: { token: this.getToken() },
        transports: ['websocket', 'polling'],
      });
    }
    this.socket.auth = { token: this.getToken() };
    this.socket.connect();
    return this.socket;
  }

  disconnect() {
    this.socket?.disconnect();
  }

  emitAck(event, payload = {}) {
    const socket = this.connect();
    return new Promise((resolve, reject) => {
      socket.timeout(8000).emit(event, payload, (error, response) => {
        if (error) return reject(new Error('服务器响应超时'));
        if (!response?.ok) return reject(new Error(response?.message || '操作失败'));
        return resolve(response);
      });
    });
  }
}

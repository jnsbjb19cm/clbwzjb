import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const config = Object.freeze({
  port: Number(process.env.SERVER_PORT || 3001),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET || 'development-only-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  databasePath: process.env.DATABASE_PATH || path.join(__dirname, 'data', 'game.sqlite'),
  bcryptRounds: Math.max(10, Number(process.env.BCRYPT_ROUNDS || 12)),
});

if (process.env.NODE_ENV === 'production' && config.jwtSecret === 'development-only-change-me') {
  throw new Error('生产环境必须设置 JWT_SECRET');
}

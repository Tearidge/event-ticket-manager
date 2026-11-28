import MongoStore from 'connect-mongo';
import { createSystem } from './composition/create-system.js';
import { createApp } from './http/app.js';

const { MONGODB_URI, SESSION_SECRET, APP_ORIGIN = 'http://localhost:5173', PORT = '3001', NODE_ENV } = process.env;
if (!MONGODB_URI || !SESSION_SECRET || SESSION_SECRET.length < 32 || SESSION_SECRET.startsWith('replace-')) {
  console.error('MONGODB_URI ve rastgele, en az 32 karakter SESSION_SECRET içeren .env dosyası gerekiyor.');
  process.exit(1);
}
try {
  const system = await createSystem(MONGODB_URI);
  const sessionStore = MongoStore.create({ client: system.connection.getClient(), dbName: system.connection.name, collectionName: 'sessions' });
  sessionStore.on('error', () => console.error('Session storage unavailable'));
  const app = createApp({ system, sessionStore, secret: SESSION_SECRET, origin: APP_ORIGIN, production: NODE_ENV === 'production' });
  const server = app.listen(Number(PORT), '127.0.0.1', () => console.log(`API: http://localhost:${PORT}`));
  const close = () => server.close(async () => { await system.close(); process.exit(0); });
  process.on('SIGINT', close);
  process.on('SIGTERM', close);
} catch (error) {
  console.error('API başlatılamadı. MongoDB replica set ve .env ayarlarını kontrol edin.', { name: error.name, code: error.code });
  process.exitCode = 1;
}

import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import MongoStore from 'connect-mongo';
import { createSystem } from '../server/src/composition/create-system.js';
import { createApp } from '../server/src/http/app.js';
if (existsSync('.env')) process.loadEnvFile('.env');
if (!existsSync('client/dist/index.html')) throw new Error('Önce npm run build çalıştırın.');
if (!process.env.TEST_MONGODB_URI) throw new Error('TEST_MONGODB_URI gerekiyor.');
const url = new URL(process.env.TEST_MONGODB_URI);
if (!/^event_ticket_manager_test(?:_|$)/.test(url.pathname.slice(1))) throw new Error('Güvenli test DB adı gerekiyor.');
url.pathname = '/event_ticket_manager_test_e2e';
const system = await createSystem(url.toString());
const sessionStore = MongoStore.create({ client: system.connection.getClient(), dbName: system.connection.name, collectionName: 'sessions' });
// Browser fixtures sign in many times; the production limiter is verified separately in API tests.
const app = createApp({ system, sessionStore, secret: randomBytes(48).toString('hex'), origin: 'http://localhost:3002', loginLimit: { limit: 1000 } });
const server = app.listen(3002, '127.0.0.1');
const close = () => server.close(async () => { await system.close(); process.exit(0); });
process.on('SIGINT', close); process.on('SIGTERM', close);

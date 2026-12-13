import http from 'http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { getDbEngineName, initDatabase } from './db/index.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import { initSocketIO } from './services/socket.js';
import { autoStartPublicTunnelIfEnabled, stopPublicTunnel } from './services/tunnel.js';
import { getLanIpv4Addresses } from './utils/helpers.js';

async function bootstrap() {
  await initDatabase();
  await seedDatabaseIfEmpty();

  const app = createApp();
  const server = http.createServer(app);
  initSocketIO(server, env.NODE_ENV === 'production' ? env.FRONTEND_URL : '*');

  server.listen(env.PORT, '0.0.0.0', () => {
    const lanIps = getLanIpv4Addresses();
    console.log(`SmartServe AI API running on http://localhost:${env.PORT}`);
    if (lanIps.length > 0) {
      console.log(`LAN Network API: http://${lanIps[0]}:${env.PORT}`);
    }
    console.log(`Database Engine: ${getDbEngineName()}`);
    autoStartPublicTunnelIfEnabled();
  });

  const shutdown = async () => {
    await stopPublicTunnel().catch(() => undefined);
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('Failed to start SmartServe AI backend:', err);
  process.exit(1);
});

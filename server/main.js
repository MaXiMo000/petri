import { startServer } from './app.js';

const env = process.env;
const app = await startServer({
  port: Number(env.PORT) || 8080,
  host: env.HOST || '0.0.0.0',
  dataDir: env.DATA_DIR || 'data',
  trustProxy: env.TRUST_PROXY === '1',
  production: env.NODE_ENV === 'production',
});

// Save the pool before the process stops, so a deploy or restart loses nothing.
let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await app.close();
    process.exit(0);
  });
}

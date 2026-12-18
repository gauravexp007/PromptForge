import http from 'node:http';
import { createApp } from './app.ts';
import { loadEnv } from './config/env.ts';

const env = loadEnv();
const { app, logger, provider } = createApp({ env, standalone: true });

const server = http.createServer(app);
const DRAIN_TIMEOUT_MS = 10_000;
let shuttingDown = false;

server.listen(env.PORT, '0.0.0.0', () => {
  logger.info(
    {
      port: env.PORT,
      env: env.NODE_ENV,
      provider: provider.name,
      model: provider.model,
    },
    'PromptForge API server listening'
  );
});

function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info({ signal }, 'Shutdown signal received; draining connections');

  const forceTimer = setTimeout(() => {
    logger.error('Graceful drain timed out after 10s; forcing exit');
    process.exit(1);
  }, DRAIN_TIMEOUT_MS);
  forceTimer.unref();

  server.close((err) => {
    clearTimeout(forceTimer);
    if (err) {
      logger.error({ err }, 'Error while closing HTTP server');
      process.exit(1);
    }
    logger.info('HTTP server closed cleanly');
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApp } from './server/app.ts';
import { loadEnv } from './server/config/env.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer(): Promise<void> {
  const env = loadEnv();
  const port = Number(process.env.PORT) || 3000;

  const { app, logger, provider, attachErrorHandlers } = createApp({
    env,
    standalone: false,
  });

  if (env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  attachErrorHandlers();

  const server = http.createServer(app);
  const DRAIN_TIMEOUT_MS = 10_000;
  let shuttingDown = false;

  server.listen(port, '0.0.0.0', () => {
    logger.info(
      {
        port,
        env: env.NODE_ENV,
        provider: provider.name,
        model: provider.model,
      },
      'PromptForge full-stack server listening'
    );
  });

  const shutdown = (signal: string) => {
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
        logger.error({ err }, 'Error closing server');
        process.exit(1);
      }
      logger.info('Server closed cleanly');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start PromptForge server:', err);
  process.exit(1);
});

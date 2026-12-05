import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type Express } from 'express';
import { assertProductionConfig, env } from './server/config/env.ts';
import { initializeStoreForServer } from './server/db/index.ts';
import { errorHandler, notFoundHandler } from './server/middleware/errorHandler.ts';
import {
  enforceHttpsInProduction,
  securityHeadersMiddleware,
  verifyCookieOriginForMutation,
} from './server/middleware/security.ts';
import { createApiRouter } from './server/routes/apiRouter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApiApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  if (env.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.use(enforceHttpsInProduction);
  app.use(securityHeadersMiddleware);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.nodeEnv !== 'production' && env.frontendOrigin === '*') {
          callback(null, true);
          return;
        }
        if (env.allowedFrontendOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  app.use('/api', verifyCookieOriginForMutation);
  app.use('/api', createApiRouter());
  app.use('/api', notFoundHandler);
  app.use(errorHandler);

  return app;
}

async function startServer(): Promise<void> {
  assertProductionConfig();
  const activeStore = await initializeStoreForServer();
  const app = createApiApp();
  const httpServer = http.createServer(app);

  if (env.nodeEnv !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (req, res, next) => {
      if (path.extname(req.path)) {
        res.status(404).type('text/plain').send('Not Found');
        return;
      }
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(env.port, '0.0.0.0', () => {
    console.log(
      `[Lusso Pastry Server] Listening on http://0.0.0.0:${env.port} (${env.nodeEnv}, store=${activeStore.mode})`
    );
  });

  const shutdown = (signal: string) => {
    console.log(`[Lusso Pastry Server] Received ${signal}, shutting down gracefully...`);
    httpServer.close(() => {
      console.log('[Lusso Pastry Server] HTTP server closed.');
      process.exit(0);
    });
    setTimeout(() => {
      console.error('[Lusso Pastry Server] Forced shutdown after timeout.');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

// Start server only when executed directly (not when imported by test runner)
const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  startServer().catch((err) => {
    console.error('[Lusso Pastry Server] Startup failed:', err);
    process.exit(1);
  });
}

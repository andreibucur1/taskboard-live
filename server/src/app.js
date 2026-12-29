import { existsSync } from 'node:fs';
import path from 'node:path';
import express from 'express';

const CLIENT_DIST = path.join(import.meta.dirname, '../../client/dist');

export function createApp({ sequelize }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', async (req, res) => {
    try {
      await sequelize.query('SELECT 1 FROM users LIMIT 1');
      res.json({ status: 'ok', database: 'ok' });
    } catch {
      res.status(503).json({ status: 'error', database: 'unavailable' });
    }
  });

  app.use('/api', (req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Resursa nu există.', details: {} } });
  });

  // În producție, serverul livrează și interfața construită cu `npm run build`.
  if (existsSync(CLIENT_DIST)) {
    app.use(express.static(CLIENT_DIST));
    app.get('/{*path}', (req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
  }

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const badRequest = err.status >= 400 && err.status < 500;
    if (!badRequest) console.error(err);
    res.status(badRequest ? err.status : 500).json({
      error: badRequest
        ? { code: 'BAD_REQUEST', message: 'Cererea nu este validă.', details: {} }
        : { code: 'INTERNAL_ERROR', message: 'A apărut o eroare pe server.', details: {} },
    });
  });

  return app;
}

import { existsSync } from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { authRoutes } from './auth/routes.js';
import { requireAuth } from './auth/sessions.js';
import { boardRoutes, projectBoardRoutes } from './boards/routes.js';
import { createWriter } from './db.js';
import { ApiError, errorHandler } from './errors.js';
import { defineModels } from './models.js';
import { projectRoutes } from './projects/routes.js';
import { projectTaskRoutes, taskRoutes } from './tasks/routes.js';

const CLIENT_DIST = path.join(import.meta.dirname, '../../client/dist');

export function createApp({ sequelize, cookieSecure = false }) {
  const models = defineModels(sequelize);
  const write = createWriter(sequelize);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/health', async (req, res) => {
    try {
      await sequelize.query('SELECT 1 FROM users LIMIT 1');
      res.json({ status: 'ok', database: 'ok' });
    } catch {
      res.status(503).json({ status: 'error', database: 'unavailable' });
    }
  });

  app.use('/api/auth', authRoutes({ models, cookieSecure }));

  const context = { models, write };
  app.use(['/api/projects', '/api/boards', '/api/tasks'], requireAuth(models));
  app.use('/api/projects', projectRoutes(context), projectBoardRoutes(context), projectTaskRoutes(context));
  app.use('/api/boards', boardRoutes(context));
  app.use('/api/tasks', taskRoutes(context));

  app.use('/api', () => {
    throw new ApiError(404, 'NOT_FOUND', 'Resursa nu există.');
  });

  // În producție, serverul livrează și interfața construită cu `npm run build`.
  if (existsSync(CLIENT_DIST)) {
    app.use(express.static(CLIENT_DIST));
    app.get('/{*path}', (req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';

// Aplicația reală, cu o bază SQLite temporară.
export async function startTestApp(options = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'taskboard-'));
  const file = path.join(dir, 'test.sqlite');
  const sequelize = await openDatabase(file);
  return {
    file,
    sequelize,
    app: createApp({ sequelize, ...options }),
    async stop() {
      await sequelize.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

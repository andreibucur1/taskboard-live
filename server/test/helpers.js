import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { Agent } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import supertest from 'supertest';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';

// Aplicația reală, cu o bază SQLite temporară.
// `app` este un server deja pornit, folosit de toate testele din fișier.
export async function startTestApp(options = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'taskboard-'));
  const file = path.join(dir, 'test.sqlite');
  const sequelize = await openDatabase(file);
  const app = createApp({ sequelize, ...options }).listen(0);
  await once(app, 'listening');
  return {
    file,
    sequelize,
    app,
    async stop() {
      app.closeAllConnections();
      await new Promise((resolve) => { app.close(resolve); });
      await sequelize.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

// Un client nou, fără cookie-uri. Conexiunile rămân deschise între cereri: cu câte o conexiune nouă
// la fiecare cerere, Node 24.15 se prăbușea des pe Windows (cod 0xC0000409). Așa se întâmplă mult mai rar.
const keepAlive = new Agent({ keepAlive: true });
export const request = (app) => supertest.agent(app).use((req) => req.agent(keepAlive));

// Creează un cont și întoarce un client autentificat ca acel utilizator.
export async function createUser(app, name) {
  const api = request(app);
  const email = `${name.toLowerCase()}@example.test`;
  const res = await api.post('/api/auth/register').send({ email, name, password: 'parola-de-test' });
  return { id: res.body.user.id, email, api };
}

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';

let dir, file, sequelize, app;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'taskboard-'));
  file = path.join(dir, 'test.sqlite');
  sequelize = await openDatabase(file);
  app = createApp({ sequelize });
});

afterAll(async () => {
  await sequelize.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('scheletul serverului', () => {
  it('GET /api/health confirmă serverul și baza', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'ok' });
  });

  it('o adresă API inexistentă răspunde 404 în formatul comun', async () => {
    const res = await request(app).get('/api/nu-exista');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('JSON invalid răspunde 400', async () => {
    const res = await request(app).post('/api/health').set('Content-Type', 'application/json').send('{gresit');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });
});

describe('baza de date', () => {
  it('redeschiderea nu rulează din nou migrările', async () => {
    const again = await openDatabase(file);
    await again.close();
  });

  it('refuză o sarcină activă fără responsabil și un responsabil din afara proiectului', async () => {
    const run = (sql) => sequelize.query(sql);
    await run(`INSERT INTO users VALUES (1, 'a@test', 'A', 'h', 't'), (2, 'b@test', 'B', 'h', 't')`);
    await run(`INSERT INTO projects VALUES (1, 'P', 1, 't')`);
    await run(`INSERT INTO memberships VALUES (1, 1, 'manager')`);
    await run(`INSERT INTO boards VALUES (1, 1, 'Panou')`);
    await run(`INSERT INTO columns VALUES (1, 'todo', 'De făcut', 0), (1, 'in_progress', 'În lucru', 1)`);
    const task = (status, assignee) => run(
      `INSERT INTO tasks (project_id, board_id, title, status, assignee_id, created_by, created_at, updated_at)
       VALUES (1, 1, 'T', '${status}', ${assignee}, 1, 't', 't')`,
    );
    await task('in_progress', 1);
    await expect(task('in_progress', 'NULL')).rejects.toMatchObject({ parent: { message: expect.stringContaining('CHECK') } });
    await expect(task('todo', 2)).rejects.toMatchObject({ parent: { message: expect.stringContaining('FOREIGN KEY') } });
  });
});

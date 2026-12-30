import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createUser, request, startTestApp } from './helpers.js';

let app, sequelize, stop;
let ana, dan, mihai, strain; // fiecare: { id, email, api }
let projectId;

beforeAll(async () => {
  ({ app, sequelize, stop } = await startTestApp());
  [ana, dan, mihai, strain] = await Promise.all(['Ana', 'Dan', 'Mihai', 'Strain'].map((name) => createUser(app, name)));
});
afterAll(() => stop());

// La fiecare test: Ana este manager, Mihai este membru, iar Dan și Strain nu sunt în proiect.
beforeEach(async () => {
  await sequelize.query('DELETE FROM projects');
  projectId = (await ana.api.post('/api/projects').send({ name: 'Licență' })).body.project.id;
  await add(ana, mihai);
});

const url = (path = '') => `/api/projects/${projectId}${path}`;
const add = (actor, user, role) => actor.api.post(url('/members')).send({ email: user.email, role });
const setRole = (actor, user, role) => actor.api.patch(url(`/members/${user.id}`)).send({ role });
const remove = (actor, user) => actor.api.delete(url(`/members/${user.id}`));
const membersOf = async () => (await sequelize.models.Membership.findAll({ where: { projectId } }));
const managers = async () => (await membersOf()).filter((m) => m.role === 'manager');
const eventTypes = async () => (await sequelize.models.Event.findAll({ where: { projectId }, order: ['id'] })).map((e) => e.type);

async function createTask(status, assignee) {
  await sequelize.query(`INSERT OR IGNORE INTO boards VALUES (1, ${projectId}, 'Panou')`);
  await sequelize.query(`INSERT OR IGNORE INTO columns VALUES (1, '${status}', '${status}', 0)`);
  return sequelize.models.Task.create({
    projectId, boardId: 1, title: `Sarcină ${status}`, status, assigneeId: assignee.id, createdBy: ana.id,
  });
}

describe('proiecte', () => {
  it('autorul devine manager, iar fiecare vede doar proiectele lui', async () => {
    const mine = (await ana.api.get('/api/projects')).body.projects;
    expect(mine).toEqual([{ id: projectId, name: 'Licență', role: 'manager', createdAt: expect.any(String) }]);
    expect((await mihai.api.get('/api/projects')).body.projects[0].role).toBe('member');
    expect((await strain.api.get('/api/projects')).body.projects).toEqual([]);
  });

  it('data are același format la creare și la citire', async () => {
    const { project } = (await ana.api.post('/api/projects').send({ name: 'Nou' })).body;
    expect((await ana.api.get(`/api/projects/${project.id}`)).body.project).toEqual(project);
    expect(project.createdAt).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);
  });

  it('managerul redenumește, iar același nume nu produce încă un eveniment', async () => {
    for (let i = 0; i < 2; i += 1) {
      const res = await ana.api.patch(url()).send({ name: 'Disertație' });
      expect(res.body.project.name).toBe('Disertație');
    }
    expect((await eventTypes()).filter((t) => t === 'project.renamed')).toHaveLength(1);
  });

  it('ștergerea elimină tot ce ține de proiect', async () => {
    await createTask('in_progress', mihai);
    expect((await ana.api.delete(url())).status).toBe(204);
    for (const table of ['projects', 'memberships', 'boards', 'columns', 'tasks', 'events']) {
      const [[{ n }]] = await sequelize.query(`SELECT count(*) AS n FROM ${table}`);
      expect(n, table).toBe(0);
    }
  });

  it.each([[{}], [{ name: '  ' }], [{ name: 'x'.repeat(101) }], [{ name: 'P', ownerId: 1 }]])('refuză %j', async (body) => {
    expect((await ana.api.post('/api/projects').send(body)).status).toBe(400);
    expect((await ana.api.patch(url()).send(body)).status).toBe(400);
  });
});

describe('acces', () => {
  const operations = (user) => [
    ['GET proiect', () => user.api.get(url())],
    ['GET membri', () => user.api.get(url('/members'))],
    ['PATCH proiect', () => user.api.patch(url()).send({ name: 'X' })],
    ['DELETE proiect', () => user.api.delete(url())],
    ['POST membru', () => add(user, dan)],
    ['PATCH membru', () => setRole(user, mihai, 'manager')],
    ['DELETE membru', () => remove(user, ana)],
  ];

  it('INV-3: cine nu e în proiect primește 404 peste tot, ca la un proiect inexistent', async () => {
    const missing = await strain.api.get('/api/projects/999999');
    for (const [name, run] of operations(strain)) {
      const res = await run();
      expect(res.status, name).toBe(404);
      expect(res.body, name).toEqual(missing.body);
    }
    expect(await membersOf()).toHaveLength(2);
  });

  it('F2.2: un membru poate citi, dar nu poate administra', async () => {
    for (const [name, run] of operations(mihai)) {
      expect((await run()).status, name).toBe(name.startsWith('GET') ? 200 : 403);
    }
    expect(await membersOf()).toHaveLength(2);
  });

  it('fără autentificare răspunde 401', async () => {
    for (const [name, run] of operations({ api: request(app) })) {
      expect((await run()).status, name).toBe(401);
    }
  });

  it.each(['abc', '1.5', '-1', '1%20OR%201=1'])('id invalid: %s', async (id) => {
    expect((await ana.api.get(`/api/projects/${id}`)).status).toBe(404);
  });
});

describe('adăugarea membrilor', () => {
  it('F2.1: cel adăugat vede proiectul abia după adăugare', async () => {
    expect((await dan.api.get(url())).status).toBe(404);
    const res = await add(ana, dan);
    expect(res.status).toBe(201);
    expect(res.body.member).toEqual({ userId: dan.id, name: 'Dan', email: dan.email, role: 'member' });
    expect((await dan.api.get(url())).status).toBe(200);
  });

  it('F2.3: același utilizator nu intră de două ori, nici prin cereri simultane', async () => {
    const results = await Promise.all([add(ana, dan), add(ana, dan)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await add(ana, dan)).body.error.code).toBe('ALREADY_MEMBER');
  });

  it('refuză un email fără cont și date invalide', async () => {
    const unknown = await add(ana, { email: 'nimeni@example.test' });
    expect([unknown.status, unknown.body.error.code]).toEqual([404, 'USER_NOT_FOUND']);
    expect((await add(ana, dan, 'sef')).status).toBe(400);
    expect((await add(ana, { email: 'gresit' })).status).toBe(400);
  });

  it('lista nu conține hash-ul parolei', async () => {
    const res = await mihai.api.get(url('/members'));
    expect(res.body.members.map((m) => m.name)).toEqual(['Ana', 'Mihai']);
    expect(res.text).not.toMatch(/scrypt|password/i);
  });
});

describe('roluri și INV-6', () => {
  it('managerul promovează un membru, care poate administra imediat', async () => {
    expect((await setRole(ana, mihai, 'manager')).body.member.role).toBe('manager');
    expect((await add(mihai, dan)).status).toBe(201);
  });

  it('F2.5: ultimul manager nu poate fi retrogradat și nu poate ieși', async () => {
    for (const res of [await setRole(ana, ana, 'member'), await remove(ana, ana)]) {
      expect([res.status, res.body.error.code]).toEqual([409, 'LAST_MANAGER']);
    }
    expect(await managers()).toHaveLength(1);
  });

  it.each([
    ['se retrogradează reciproc', () => [setRole(ana, mihai, 'member'), setRole(mihai, ana, 'member')]],
    ['se retrogradează singuri', () => [setRole(ana, ana, 'member'), setRole(mihai, mihai, 'member')]],
    ['ies amândoi', () => [remove(ana, ana), remove(mihai, mihai)]],
  ])('doi manageri, cereri simultane: %s', async (_, run) => {
    await setRole(ana, mihai, 'manager');
    const statuses = (await Promise.all(run())).map((r) => r.status);
    expect(statuses.filter((s) => s < 300)).toHaveLength(1);
    expect(await managers()).toHaveLength(1);
  });

  it('refuză un rol inexistent și un utilizator din afara proiectului', async () => {
    expect((await setRole(ana, mihai, 'admin')).status).toBe(400);
    for (const id of [dan.id, 'abc']) {
      expect((await setRole(ana, { id }, 'manager')).body.error.code).toBe('MEMBER_NOT_FOUND');
    }
  });
});

describe('scoaterea și ieșirea', () => {
  it('F2.4: cel scos pierde accesul la cererea următoare', async () => {
    expect((await mihai.api.get(url())).status).toBe(200);
    expect((await remove(ana, mihai)).status).toBe(204);
    expect((await mihai.api.get(url())).status).toBe(404);
  });

  it('un membru poate ieși singur, dar nu poate scoate pe altcineva', async () => {
    await add(ana, dan);
    expect((await remove(mihai, dan)).status).toBe(403);
    expect((await remove(mihai, mihai)).status).toBe(204);
  });

  it.each(['in_progress', 'blocked', 'in_review'])('F2.6: refuză cu o sarcină %s', async (status) => {
    const task = await createTask(status, mihai);
    for (const res of [await remove(ana, mihai), await remove(mihai, mihai)]) {
      expect(res.status).toBe(409);
      expect(res.body.error).toMatchObject({
        code: 'MEMBER_HAS_ACTIVE_TASKS', details: { tasks: [{ id: task.id, title: task.title, status }] },
      });
    }
    expect((await task.reload()).assigneeId).toBe(mihai.id);
  });

  it('sarcinile inactive rămân fără responsabil, cu versiune nouă și eveniment', async () => {
    const tasks = [await createTask('todo', mihai), await createTask('done', mihai)];
    expect((await remove(ana, mihai)).status).toBe(204);
    for (const task of tasks) {
      await task.reload();
      expect([task.assigneeId, task.version]).toEqual([null, 2]);
    }
    expect(await eventTypes()).toEqual(['project.created', 'member.added', 'task.updated', 'task.updated', 'member.removed']);
  });

  it('o operație respinsă nu lasă urme: nici sarcini modificate, nici evenimente', async () => {
    const todo = await createTask('todo', mihai);
    await createTask('in_progress', mihai);
    const before = await eventTypes();
    expect((await remove(ana, mihai)).status).toBe(409);
    expect((await todo.reload()).assigneeId).toBe(mihai.id);
    expect(await eventTypes()).toEqual(before);
  });
});

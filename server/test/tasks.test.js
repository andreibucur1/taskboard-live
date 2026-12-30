import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { saveTask } from '../src/tasks/service.js';
import { createUser, request, startTestApp } from './helpers.js';

let app, sequelize, stop, models;
let ana, mihai, dan, strain; // Ana: manager; Mihai și Dan: membri; Strain: în afara proiectului
let projectId, boardId;

beforeAll(async () => {
  ({ app, sequelize, stop } = await startTestApp());
  models = sequelize.models;
  [ana, mihai, dan, strain] = await Promise.all(['Ana', 'Mihai', 'Dan', 'Strain'].map((name) => createUser(app, name)));
});
afterAll(() => stop());

beforeEach(async () => {
  await sequelize.query('DELETE FROM projects');
  projectId = (await ana.api.post('/api/projects').send({ name: 'Proiect' })).body.project.id;
  for (const user of [mihai, dan]) await ana.api.post(`/api/projects/${projectId}/members`).send({ email: user.email });
  boardId = (await ana.api.post(`/api/projects/${projectId}/boards`).send({ name: 'Panou' })).body.board.id;
});

const create = (user, body = {}) => user.api.post(`/api/boards/${boardId}/tasks`).send({ title: 'Sarcină', ...body });
const created = async (user, body) => (await create(user, body)).body.task;
const edit = (user, task, body) => user.api.patch(`/api/tasks/${task.id}`).send({ version: task.version, ...body });
const get = async (task) => (await ana.api.get(`/api/tasks/${task.id}`)).body.task;
const eventsOf = (task) => models.Event.findAll({ where: { taskId: task.id }, order: ['id'] });
const setStatus = async (task, status) => models.Task.update({ status }, { where: { id: task.id } });

describe('panouri', () => {
  it('un panou nou are cele cinci coloane, în ordine', async () => {
    const task = await created(mihai);
    const { body } = await mihai.api.get(`/api/boards/${boardId}`);
    expect(body.columns.map((c) => c.name)).toEqual(['De făcut', 'În lucru', 'Blocat', 'În revizuire', 'Finalizat']);
    expect(body.tasks).toEqual([task]);
    expect(body.lastEventId).toBe((await eventsOf(task))[0].id);
    expect((await mihai.api.get(`/api/projects/${projectId}/boards`)).body.boards).toEqual([body.board]);
  });

  it('managerul redenumește și mută coloane', async () => {
    const patch = (body, user = ana) => user.api.patch(`/api/boards/${boardId}/columns/blocked`).send(body);
    const res = await patch({ name: 'În așteptare', position: 0 });
    expect(res.body.columns.map((c) => [c.status, c.position])).toEqual(
      [['blocked', 0], ['todo', 1], ['in_progress', 2], ['in_review', 3], ['done', 4]],
    );
    expect(res.body.columns[0].name).toBe('În așteptare');
    expect((await ana.api.get(`/api/boards/${boardId}`)).body.columns).toEqual(res.body.columns);

    await patch({ position: 0 });
    expect(await models.Event.count({ where: { type: 'board.columns_changed' } })).toBe(1);
    for (const body of [{}, { position: 5 }, { position: -1 }, { name: '' }]) expect((await patch(body)).status).toBe(400);
    expect((await patch({ name: 'X' }, mihai)).status).toBe(403);
    expect((await ana.api.patch(`/api/boards/${boardId}/columns/altceva`).send({ name: 'X' })).status).toBe(404);
  });

  it('un membru nu poate crea panouri', async () => {
    expect((await mihai.api.post(`/api/projects/${projectId}/boards`).send({ name: 'X' })).status).toBe(403);
  });
});

describe('acces', () => {
  it('INV-3: cine nu e în proiect primește 404, ca la o resursă inexistentă', async () => {
    const task = await created(ana);
    const ops = (user, p, b, t) => [
      user.api.get(`/api/projects/${p}/boards`), user.api.post(`/api/projects/${p}/boards`).send({ name: 'X' }),
      user.api.get(`/api/projects/${p}/tasks`), user.api.get(`/api/boards/${b}`),
      user.api.patch(`/api/boards/${b}/columns/todo`).send({ name: 'X' }),
      user.api.post(`/api/boards/${b}/tasks`).send({ title: 'X' }), user.api.get(`/api/tasks/${t}`),
      user.api.patch(`/api/tasks/${t}`).send({ version: 1, title: 'X' }), user.api.delete(`/api/tasks/${t}?version=1`),
    ];
    const real = await Promise.all(ops(strain, projectId, boardId, task.id));
    const missing = await Promise.all(ops(strain, 99999, 99999, 99999));
    real.forEach((res, i) => {
      expect(res.status, res.request.url).toBe(404);
      expect(res.body).toEqual(missing[i].body);
    });
    const anonymous = await Promise.all(ops({ api: request(app) }, projectId, boardId, task.id));
    expect(anonymous.every((res) => res.status === 401)).toBe(true);
    expect(await get(task)).toEqual(task);
  });
});

describe('crearea sarcinilor', () => {
  it('F1.1: sarcina nouă apare în „De făcut”, cu versiunea 1 și un eveniment', async () => {
    const res = await create(mihai, { title: '  Capitolul 1 ', dueDate: '2027-01-15', assigneeId: mihai.id });
    expect(res.status).toBe(201);
    expect(res.body.task).toMatchObject({
      title: 'Capitolul 1', status: 'todo', version: 1, createdBy: mihai.id, assigneeId: mihai.id, dueDate: '2027-01-15',
    });
    expect((await eventsOf(res.body.task)).map((e) => [e.type, e.actorId])).toEqual([['task.created', mihai.id]]);
  });

  it('un membru nu poate da sarcina altcuiva, managerul da', async () => {
    const res = await create(mihai, { assigneeId: dan.id });
    expect([res.status, res.body.error.details.fields]).toEqual([403, ['assigneeId']]);
    expect((await create(ana, { assigneeId: dan.id })).status).toBe(201);
  });

  it('INV-5: responsabilul trebuie să fie în proiect', async () => {
    const task = await created(ana);
    for (const res of [await create(ana, { assigneeId: strain.id }), await edit(ana, task, { assigneeId: strain.id })]) {
      expect([res.status, res.body.error.code]).toEqual([409, 'ASSIGNEE_NOT_MEMBER']);
    }
  });

  it.each([
    [{ title: ' ' }], [{ title: 'x'.repeat(201) }], [{ description: 'x'.repeat(5001) }], [{ dueDate: '2027-02-30' }],
    [{ dueDate: 'mâine' }], [{ assigneeId: 'eu' }], [{ status: 'done' }], [{ version: 7 }],
  ])('refuză date invalide (%#)', async (body) => {
    expect((await create(ana, body)).status).toBe(400);
    expect(await models.Task.count()).toBe(0);
  });
});

describe('drepturi pe câmpuri', () => {
  // Sarcină creată de Mihai și asignată lui Dan.
  let task;
  beforeEach(async () => {
    task = await created(mihai);
    task = (await edit(ana, task, { assigneeId: dan.id })).body.task;
  });

  it('autorul și responsabilul editează conținutul, alt membru nu', async () => {
    for (const user of [mihai, dan, ana]) {
      const res = await edit(user, task, { title: `De la ${user.email}`, description: 'Detalii' });
      expect(res.status).toBe(200);
      task = res.body.task;
    }
    const other = await created(ana);
    expect((await edit(mihai, other, { title: 'X' })).status).toBe(403);
  });

  it('F1.6: data-limită o schimbă doar managerul, chiar și la sarcina proprie', async () => {
    for (const user of [mihai, dan]) {
      expect((await edit(user, task, { dueDate: '2027-03-01' })).body.error.details.fields).toEqual(['dueDate']);
    }
    expect((await edit(ana, task, { dueDate: '2027-03-01' })).body.task.dueDate).toBe('2027-03-01');
  });

  it('un câmp interzis respinge toată cererea', async () => {
    const res = await edit(mihai, task, { title: 'Nou', dueDate: '2027-03-01' });
    expect([res.status, res.body.error.details.fields]).toEqual([403, ['dueDate']]);
    expect(await get(task)).toEqual(task);
  });

  it('un câmp interzis trimis neschimbat nu blochează cererea', async () => {
    const res = await edit(mihai, task, { title: 'Nou', dueDate: null, assigneeId: dan.id });
    expect([res.status, res.body.task.title]).toEqual([200, 'Nou']);
  });
});

describe('responsabilul', () => {
  it('un membru ia o sarcină liberă, dar nu una ocupată și nu pentru altcineva', async () => {
    const task = await created(ana);
    expect((await edit(mihai, task, { assigneeId: dan.id })).status).toBe(403);
    const taken = (await edit(mihai, task, { assigneeId: mihai.id })).body.task;
    expect(taken.assigneeId).toBe(mihai.id);
    expect((await edit(dan, taken, { assigneeId: dan.id })).status).toBe(403);
    expect((await edit(dan, taken, { assigneeId: null })).status).toBe(403);
  });

  it('poate renunța doar cât timp sarcina e în „De făcut”', async () => {
    const task = await created(mihai, { assigneeId: mihai.id });
    await setStatus(task, 'in_progress');
    expect((await edit(mihai, task, { assigneeId: null })).status).toBe(403);
    await setStatus(task, 'todo');
    expect((await edit(mihai, task, { assigneeId: null })).body.task.assigneeId).toBeNull();
  });

  it.each(['in_progress', 'blocked', 'in_review'])('INV-4: %s nu poate rămâne fără responsabil', async (status) => {
    const task = await created(ana, { assigneeId: dan.id });
    await setStatus(task, status);
    expect((await edit(ana, task, { assigneeId: null })).body.error.code).toBe('ASSIGNEE_REQUIRED');
    expect((await edit(ana, task, { assigneeId: mihai.id })).status).toBe(200);
  });
});

describe('versiuni (INV-2, INV-7)', () => {
  it('F3: din două editări simultane reușește una; cealaltă primește varianta actuală', async () => {
    const task = await created(mihai);
    const results = await Promise.all([edit(ana, task, { title: 'Ana' }), edit(mihai, task, { title: 'Mihai' })]);
    const [ok, lost] = results.sort((a, b) => a.status - b.status);
    expect([ok.status, lost.status]).toEqual([200, 409]);
    expect(lost.body.error).toMatchObject({ code: 'VERSION_CONFLICT', details: { task: ok.body.task } });
    expect(await get(task)).toEqual(ok.body.task);
    expect((await eventsOf(task)).map((e) => e.type)).toEqual(['task.created', 'task.updated']);
  });

  it('20 de editări simultane pe aceeași versiune: exact una reușește', async () => {
    const task = await created(ana);
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => edit(ana, task, { title: `T${i}` })));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(19);
    expect((await get(task)).version).toBe(2);
  });

  it('și comanda de salvare refuză o versiune veche', async () => {
    const task = await created(ana);
    const stale = await models.Task.findByPk(task.id);
    await edit(ana, task, { title: 'Nou' });
    await expect(saveTask(models, stale, { title: 'Vechi' })).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    expect((await get(task)).title).toBe('Nou');
  });

  it('evenimentul reține ce s-a schimbat', async () => {
    const task = await created(ana, { title: 'Vechi' });
    await edit(ana, task, { title: 'Nou', description: '' });
    expect((await eventsOf(task))[1].payload).toEqual({
      title: 'Nou', version: 2, changes: { title: { from: 'Vechi', to: 'Nou' } },
    });
  });

  it('o cerere fără schimbări nu produce versiune și eveniment', async () => {
    const task = await created(ana);
    expect((await edit(ana, task, { title: task.title })).body.task).toEqual(task);
    expect(await eventsOf(task)).toHaveLength(1);
  });

  it('versiunea este obligatorie, iar starea nu se schimbă prin PATCH', async () => {
    const task = await created(ana);
    const patch = (body) => ana.api.patch(`/api/tasks/${task.id}`).send(body);
    for (const body of [{ title: 'X' }, { version: '1', title: 'X' }, { version: 1, status: 'done' }]) {
      expect((await patch(body)).status).toBe(400);
    }
    expect(await get(task)).toEqual(task);
  });
});

describe('ștergerea', () => {
  it('doar managerul, cu versiunea actuală; istoricul rămâne', async () => {
    const task = await created(mihai);
    const remove = (user, query) => user.api.delete(`/api/tasks/${task.id}${query}`);
    expect((await remove(mihai, '?version=1')).status).toBe(403);
    expect((await remove(ana, '')).status).toBe(400);
    expect((await remove(ana, '?version=9')).body.error.code).toBe('VERSION_CONFLICT');
    expect((await remove(ana, '?version=1')).status).toBe(204);
    expect((await ana.api.get(`/api/tasks/${task.id}`)).status).toBe(404);
    expect((await eventsOf(task)).map((e) => e.type)).toEqual(['task.created', 'task.deleted']);
  });
});

describe('lista', () => {
  const list = async (query = '') => (await mihai.api.get(`/api/projects/${projectId}/tasks${query}`));
  const titles = async (query) => (await list(query)).body.tasks.map((t) => t.title);

  beforeEach(async () => {
    await created(ana, { title: 'beta 100%', dueDate: '2027-02-01', assigneeId: mihai.id });
    await created(ana, { title: 'Alfa', dueDate: '2027-01-01' });
    await created(ana, { title: 'gama 100x' });
  });

  it.each([
    ['', ['beta 100%', 'Alfa', 'gama 100x']],
    ['?order=desc', ['gama 100x', 'Alfa', 'beta 100%']],
    ['?sort=title', ['Alfa', 'beta 100%', 'gama 100x']],
    ['?sort=dueDate', ['Alfa', 'beta 100%', 'gama 100x']],
    ['?sort=dueDate&order=desc', ['beta 100%', 'Alfa', 'gama 100x']],
    ['?q=ALFA', ['Alfa']],
    ['?q=100%25', ['beta 100%']],
    ["?q=' OR 1=1 --", []],
    ['?assigneeId=none', ['Alfa', 'gama 100x']],
    ['?dueFrom=2027-01-02&dueTo=2027-02-01', ['beta 100%']],
    ['?status=done', []],
    ['?boardId=99999', []],
  ])('%s', async (query, expected) => expect(await titles(query)).toEqual(expected));

  it('filtrează după responsabil', async () => {
    expect(await titles(`?assigneeId=${mihai.id}&status=todo&boardId=${boardId}`)).toEqual(['beta 100%']);
  });

  it('paginile nu se suprapun, nici la valori egale', async () => {
    const equal = [];
    for (let i = 0; i < 7; i += 1) equal.push((await created(ana, { title: 'egal', dueDate: '2027-05-05' })).id);
    const seen = [];
    for (const page of [1, 2, 3, 4, 5]) {
      const { body } = await list(`?sort=dueDate&order=desc&pageSize=3&page=${page}`);
      expect(body).toMatchObject({ page, pageSize: 3, total: 10 });
      seen.push(...body.tasks.map((t) => t.id));
    }
    expect(seen).toHaveLength(10);
    expect(new Set(seen).size).toBe(10);
    expect(seen.slice(0, 7)).toEqual(equal);
  });

  it('nu include sarcinile altui proiect', async () => {
    const other = (await strain.api.post('/api/projects').send({ name: 'Alt proiect' })).body.project.id;
    const board = (await strain.api.post(`/api/projects/${other}/boards`).send({ name: 'P' })).body.board.id;
    await strain.api.post(`/api/boards/${board}/tasks`).send({ title: 'Secret' });
    expect((await list()).body.total).toBe(3);
    expect(await titles(`?boardId=${board}`)).toEqual([]);
  });

  it.each(['?page=0', '?page=x', '?pageSize=101', '?sort=parola', '?status=zzz', '?status=todo&status=done', '?dueTo=ieri', '?altceva=1'])(
    'refuză %s', async (query) => expect((await list(query)).status).toBe(400),
  );
});

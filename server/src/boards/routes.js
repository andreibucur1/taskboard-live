import { Router } from 'express';
import { z } from 'zod';
import { STATUSES, STATUS_LABELS } from '../../../shared/workflow.js';
import { ApiError, parseBody } from '../errors.js';
import { assertManager, getMembership, getResource, requireManager } from '../projects/access.js';
import { createTaskSchema } from '../tasks/schemas.js';
import { createTask, publicTask } from '../tasks/service.js';

const name = z.string('Numele este obligatoriu.').trim()
  .min(1, 'Numele este obligatoriu.').max(100, 'Numele poate avea cel mult 100 de caractere.');
const boardSchema = z.strictObject({ name });
const columnSchema = z.strictObject({
  name: name.optional(),
  position: z.int('Poziția trebuie să fie un număr întreg.').min(0).max(STATUSES.length - 1).optional(),
}).refine((data) => Object.keys(data).length > 0, 'Trimite un nume sau o poziție.');

const publicBoard = ({ id, projectId, name }) => ({ id, projectId, name });
const publicColumn = ({ status, name, position }) => ({ status, name, position });

export function projectBoardRoutes({ models, write }) {
  const router = Router();

  router.get('/:id/boards', async (req, res) => {
    const { project } = await getMembership(models, req.params.id, req.user.id);
    const boards = await models.Board.findAll({ where: { projectId: project.id }, order: ['id'] });
    res.json({ boards: boards.map(publicBoard) });
  });

  router.post('/:id/boards', async (req, res) => {
    const data = parseBody(boardSchema, req.body);
    const board = await write(async (transaction) => {
      const { project } = await requireManager(models, req.params.id, req.user.id, transaction);
      const created = await models.Board.create({ ...data, projectId: project.id }, { transaction });
      await models.Column.bulkCreate(STATUSES.map((status, position) => ({
        boardId: created.id, status, name: STATUS_LABELS[status], position,
      })), { transaction });
      await models.Event.create({
        projectId: project.id, actorId: req.user.id, type: 'board.created', payload: { boardId: created.id, name: data.name },
      }, { transaction });
      return created;
    });
    res.status(201).json({ board: publicBoard(board) });
  });

  return router;
}

export function boardRoutes({ models, write }) {
  const router = Router();

  router.get('/:id', async (req, res) => {
    const { resource: board } = await getResource(models.Board, models, req.params.id, req.user.id);
    // Citit înaintea sarcinilor: o modificare apărută între timp va fi primită încă o dată
    // prin fluxul de evenimente, nu pierdută.
    const lastEventId = await models.Event.max('id', { where: { projectId: board.projectId } });
    const [columns, tasks] = await Promise.all([
      models.Column.findAll({ where: { boardId: board.id }, order: ['position'] }),
      models.Task.findAll({ where: { boardId: board.id }, order: ['id'] }),
    ]);
    res.json({
      board: publicBoard(board),
      columns: columns.map(publicColumn),
      tasks: tasks.map(publicTask),
      lastEventId: lastEventId ?? 0,
    });
  });

  router.patch('/:id/columns/:status', async (req, res) => {
    const { name: newName, position } = parseBody(columnSchema, req.body);
    const columns = await write(async (transaction) => {
      const { resource: board, membership } = await getResource(
        models.Board, models, req.params.id, req.user.id, transaction,
      );
      assertManager(membership);
      const all = await models.Column.findAll({ where: { boardId: board.id }, order: ['position'], transaction });
      const column = all.find((c) => c.status === req.params.status);
      if (!column) throw new ApiError(404, 'NOT_FOUND', 'Coloana nu există.');

      if (newName !== undefined) column.name = newName;
      if (position !== undefined) {
        all.splice(all.indexOf(column), 1);
        all.splice(position, 0, column);
      }
      all.forEach((c, index) => { c.position = index; });

      const changed = all.filter((c) => c.changed());
      for (const c of changed) await c.save({ transaction });
      if (changed.length) {
        await models.Event.create({
          projectId: board.projectId, actorId: req.user.id, type: 'board.columns_changed',
          payload: { boardId: board.id, columns: all.map(publicColumn) },
        }, { transaction });
      }
      return all.map(publicColumn);
    });
    res.json({ columns });
  });

  router.post('/:id/tasks', async (req, res) => {
    const data = parseBody(createTaskSchema, req.body);
    res.status(201).json({ task: await createTask({ models, write }, req.params.id, req.user.id, data) });
  });

  return router;
}

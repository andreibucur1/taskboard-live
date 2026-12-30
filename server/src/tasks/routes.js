import { Router } from 'express';
import { parseBody } from '../errors.js';
import { getResource } from '../projects/access.js';
import { listSchema, listTasks } from './list.js';
import { deleteTaskSchema, updateTaskSchema } from './schemas.js';
import { deleteTask, publicTask, updateTask } from './service.js';

export function projectTaskRoutes(context) {
  const router = Router();
  router.get('/:id/tasks', async (req, res) => {
    const query = parseBody(listSchema, req.query);
    res.json(await listTasks(context, req.params.id, req.user.id, query));
  });
  return router;
}

export function taskRoutes(context) {
  const router = Router();
  const { models } = context;

  router.get('/:id', async (req, res) => {
    const { resource } = await getResource(models.Task, models, req.params.id, req.user.id);
    res.json({ task: publicTask(resource) });
  });

  router.patch('/:id', async (req, res) => {
    const data = parseBody(updateTaskSchema, req.body);
    res.json({ task: await updateTask(context, req.params.id, req.user.id, data) });
  });

  // Versiunea vine în URL, pentru că o cerere DELETE nu are de obicei corp.
  router.delete('/:id', async (req, res) => {
    const { version } = parseBody(deleteTaskSchema, req.query);
    await deleteTask(context, req.params.id, req.user.id, version);
    res.status(204).end();
  });

  return router;
}

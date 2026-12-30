import { Router } from 'express';
import { z } from 'zod';
import { parseBody } from '../errors.js';
import { emailSchema } from '../validation.js';
import { getMembership, requireManager } from './access.js';
import { addMember, changeRole, listMembers, removeMember } from './members.js';

const projectSchema = z.strictObject({
  name: z.string('Numele este obligatoriu.').trim()
    .min(1, 'Numele este obligatoriu.').max(100, 'Numele poate avea cel mult 100 de caractere.'),
});
const role = z.enum(['manager', 'member'], 'Rolul trebuie să fie manager sau member.');
const addMemberSchema = z.strictObject({ email: emailSchema, role: role.default('member') });
const changeRoleSchema = z.strictObject({ role });

// Rolul întors este al utilizatorului care face cererea.
const publicProject = ({ role, project }) => ({
  id: project.id, name: project.name, role, createdAt: project.createdAt,
});

export function projectRoutes({ models, write }) {
  const router = Router();
  const context = { models, write };

  router.get('/', async (req, res) => {
    const memberships = await models.Membership.findAll({
      where: { userId: req.user.id }, include: 'project', order: [['project', 'name', 'ASC'], ['projectId', 'ASC']],
    });
    res.json({ projects: memberships.map(publicProject) });
  });

  router.post('/', async (req, res) => {
    const { name } = parseBody(projectSchema, req.body);
    const userId = req.user.id;
    const project = await write(async (transaction) => {
      const created = await models.Project.create({ name, createdBy: userId }, { transaction });
      await models.Membership.create({ projectId: created.id, userId, role: 'manager' }, { transaction });
      await models.Event.create({
        projectId: created.id, actorId: userId, type: 'project.created', payload: { name },
      }, { transaction });
      return created;
    });
    res.status(201).json({ project: publicProject({ role: 'manager', project }) });
  });

  router.get('/:id', async (req, res) => {
    res.json({ project: publicProject(await getMembership(models, req.params.id, req.user.id)) });
  });

  router.patch('/:id', async (req, res) => {
    const { name } = parseBody(projectSchema, req.body);
    const membership = await write(async (transaction) => {
      const access = await requireManager(models, req.params.id, req.user.id, transaction);
      const { project } = access;
      if (project.name !== name) {
        const from = project.name;
        await project.update({ name }, { transaction });
        await models.Event.create({
          projectId: project.id, actorId: req.user.id, type: 'project.renamed', payload: { from, to: name },
        }, { transaction });
      }
      return access;
    });
    res.json({ project: publicProject(membership) });
  });

  // Baza șterge în cascadă membrii, panourile, sarcinile și istoricul.
  router.delete('/:id', async (req, res) => {
    await write(async (transaction) => {
      const { project } = await requireManager(models, req.params.id, req.user.id, transaction);
      await project.destroy({ transaction });
    });
    res.status(204).end();
  });

  router.get('/:id/members', async (req, res) => {
    res.json({ members: await listMembers(context, req.params.id, req.user.id) });
  });

  router.post('/:id/members', async (req, res) => {
    const data = parseBody(addMemberSchema, req.body);
    res.status(201).json({ member: await addMember(context, req.params.id, req.user.id, data) });
  });

  router.patch('/:id/members/:userId', async (req, res) => {
    const data = parseBody(changeRoleSchema, req.body);
    const member = await changeRole(context, req.params.id, req.user.id, req.params.userId, data.role);
    res.json({ member });
  });

  router.delete('/:id/members/:userId', async (req, res) => {
    await removeMember(context, req.params.id, req.user.id, req.params.userId);
    res.status(204).end();
  });

  return router;
}

import { ApiError } from '../errors.js';
import { getMembership, requireManager } from './access.js';

const ACTIVE_STATUSES = ['in_progress', 'blocked', 'in_review'];

export const publicMember = ({ userId, role, user }) => ({ userId, name: user.name, email: user.email, role });

export async function listMembers({ models }, projectId, actorId) {
  const { project } = await getMembership(models, projectId, actorId);
  const members = await models.Membership.findAll({
    where: { projectId: project.id }, include: 'user', order: [['user', 'name', 'ASC'], ['userId', 'ASC']],
  });
  return members.map(publicMember);
}

export function addMember({ models, write }, projectId, actorId, { email, role }) {
  return write(async (transaction) => {
    const { project } = await requireManager(models, projectId, actorId, transaction);
    const user = await models.User.findOne({ where: { email }, transaction });
    if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'Nu există un cont cu acest email.');

    const key = { projectId: project.id, userId: user.id };
    if (await models.Membership.findOne({ where: key, transaction })) {
      throw new ApiError(409, 'ALREADY_MEMBER', 'Utilizatorul este deja în proiect.');
    }
    await models.Membership.create({ ...key, role }, { transaction });
    await models.Event.create({
      projectId: project.id, actorId, type: 'member.added', payload: { userId: user.id, name: user.name, role },
    }, { transaction });
    return publicMember({ ...key, role, user });
  });
}

export function changeRole({ models, write }, projectId, actorId, userId, role) {
  return write(async (transaction) => {
    const { project } = await requireManager(models, projectId, actorId, transaction);
    const target = await findTarget(models, project.id, userId, transaction);
    if (target.role === role) return publicMember(target);

    if (role !== 'manager') await ensureNotLastManager(models, target, transaction);
    const from = target.role;
    await target.update({ role }, { transaction });
    await models.Event.create({
      projectId: project.id, actorId, type: 'member.role_changed',
      payload: { userId: target.userId, name: target.user.name, from, to: role },
    }, { transaction });
    return publicMember(target);
  });
}

// Managerul scoate pe oricine. Un membru se poate scoate numai pe sine, adică iese din proiect.
export function removeMember({ models, write }, projectId, actorId, userId) {
  return write(async (transaction) => {
    const isSelf = userId === String(actorId);
    const check = isSelf ? getMembership : requireManager;
    const { project } = await check(models, projectId, actorId, transaction);
    const target = await findTarget(models, project.id, userId, transaction);

    await ensureNotLastManager(models, target, transaction);
    await releaseTasks(models, target, actorId, transaction);
    await target.destroy({ transaction });
    await models.Event.create({
      projectId: project.id, actorId, type: 'member.removed',
      payload: { userId: target.userId, name: target.user.name },
    }, { transaction });
  });
}

async function findTarget(models, projectId, userId, transaction) {
  const target = /^\d+$/.test(userId)
    ? await models.Membership.findOne({ where: { projectId, userId: Number(userId) }, include: 'user', transaction })
    : null;
  if (!target) throw new ApiError(404, 'MEMBER_NOT_FOUND', 'Utilizatorul nu este în proiect.');
  return target;
}

// INV-6: un proiect are întotdeauna cel puțin un manager.
async function ensureNotLastManager(models, target, transaction) {
  if (target.role !== 'manager') return;
  const managers = await models.Membership.count({
    where: { projectId: target.projectId, role: 'manager' }, transaction,
  });
  if (managers === 1) {
    throw new ApiError(409, 'LAST_MANAGER', 'Proiectul trebuie să aibă cel puțin un manager.');
  }
}

// Sarcinile active trebuie reasignate întâi. Celelalte rămân fără responsabil (INV-5).
async function releaseTasks(models, { projectId, userId }, actorId, transaction) {
  const tasks = await models.Task.findAll({ where: { projectId, assigneeId: userId }, order: ['id'], transaction });
  const active = tasks.filter((task) => ACTIVE_STATUSES.includes(task.status));
  if (active.length) {
    throw new ApiError(409, 'MEMBER_HAS_ACTIVE_TASKS', 'Membrul are sarcini active. Reasignează-le întâi.', {
      tasks: active.map(({ id, title, status }) => ({ id, title, status })),
    });
  }
  for (const task of tasks) {
    await task.update({ assigneeId: null, version: task.version + 1, updatedAt: new Date() }, { transaction });
    await models.Event.create({
      projectId, taskId: task.id, actorId, type: 'task.updated',
      payload: { title: task.title, version: task.version, changes: { assigneeId: { from: userId, to: null } } },
    }, { transaction });
  }
}

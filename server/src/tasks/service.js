import { canAssign, forbiddenFields } from '../../../shared/taskPermissions.js';
import { ACTIVE_STATUSES } from '../../../shared/workflow.js';
import { ApiError } from '../errors.js';
import { assertManager, getResource } from '../projects/access.js';

export const publicTask = (task) => ({
  id: task.id,
  projectId: task.projectId,
  boardId: task.boardId,
  title: task.title,
  description: task.description,
  status: task.status,
  assigneeId: task.assigneeId ?? null,
  createdBy: task.createdBy,
  dueDate: task.dueDate ?? null,
  version: task.version,
  createdAt: task.createdAt,
  updatedAt: task.updatedAt,
});

const forbidden = (fields) => new ApiError(403, 'FORBIDDEN', 'Nu ai dreptul să schimbi aceste câmpuri.', { fields });

const conflict = (task) => new ApiError(
  409, 'VERSION_CONFLICT', 'Sarcina a fost modificată între timp.', { task: publicTask(task) },
);

export function createTask({ models, write }, boardId, userId, data) {
  return write(async (transaction) => {
    const { resource: board, membership } = await getResource(models.Board, models, boardId, userId, transaction);
    const { projectId } = board;
    if (data.assigneeId != null) {
      const free = { createdBy: userId, assigneeId: null, status: 'todo' };
      if (!canAssign(free, membership, data.assigneeId)) throw forbidden(['assigneeId']);
      await ensureMember(models, projectId, data.assigneeId, transaction);
    }
    const task = await models.Task.create({ ...data, projectId, boardId: board.id, createdBy: userId }, { transaction });
    await models.Event.create({
      projectId, taskId: task.id, actorId: userId, type: 'task.created', payload: { title: task.title, version: 1 },
    }, { transaction });
    return publicTask(task);
  });
}

export function updateTask({ models, write }, taskId, userId, { version, ...fields }) {
  return write(async (transaction) => {
    const { resource: task, membership } = await getResource(models.Task, models, taskId, userId, transaction);
    if (task.version !== version) throw conflict(task);

    const current = publicTask(task);
    const changes = Object.fromEntries(Object.entries(fields).filter(([name, value]) => value !== current[name]));
    if (!Object.keys(changes).length) return current;

    // Un singur câmp interzis respinge toată cererea, deci nimic nu se salvează pe jumătate.
    const denied = forbiddenFields(task, membership, changes);
    if (denied.length) throw forbidden(denied);
    if (changes.assigneeId === null && ACTIVE_STATUSES.includes(task.status)) {
      throw new ApiError(409, 'ASSIGNEE_REQUIRED', 'O sarcină începută trebuie să aibă un responsabil.');
    }
    if (changes.assigneeId != null) await ensureMember(models, task.projectId, changes.assigneeId, transaction);

    await saveTask(models, task, changes, transaction);
    await models.Event.create({
      projectId: task.projectId, taskId: task.id, actorId: userId, type: 'task.updated',
      payload: {
        title: task.title,
        version: task.version,
        changes: Object.fromEntries(Object.entries(changes).map(([name, to]) => [name, { from: current[name], to }])),
      },
    }, { transaction });
    return publicTask(task);
  });
}

export function deleteTask({ models, write }, taskId, userId, version) {
  return write(async (transaction) => {
    const { resource: task, membership } = await getResource(models.Task, models, taskId, userId, transaction);
    assertManager(membership);
    if (task.version !== version) throw conflict(task);
    await task.destroy({ transaction });
    await models.Event.create({
      projectId: task.projectId, taskId: task.id, actorId: userId, type: 'task.deleted',
      payload: { title: task.title, version: task.version },
    }, { transaction });
  });
}

// INV-2: versiunea este verificată și în UPDATE, deci regula nu depinde doar de citirea anterioară.
export async function saveTask(models, task, changes, transaction) {
  const [updated] = await models.Task.update(
    { ...changes, version: task.version + 1, updatedAt: new Date() },
    { where: { id: task.id, version: task.version }, transaction },
  );
  await task.reload({ transaction });
  if (updated !== 1) throw conflict(task);
}

// INV-5: responsabilul este membru al proiectului.
async function ensureMember(models, projectId, userId, transaction) {
  if (!await models.Membership.findOne({ where: { projectId, userId }, transaction })) {
    throw new ApiError(409, 'ASSIGNEE_NOT_MEMBER', 'Responsabilul trebuie să fie membru al proiectului.');
  }
}

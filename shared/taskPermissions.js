// Cine ce câmp al unei sarcini poate schimba (docs/requirements.md, secțiunea 3).
// Folosite de server ca să decidă și de interfață ca să afișeze doar ce e permis.
// actor: { userId, role }

export const canEditContent = (task, { userId, role }) =>
  role === 'manager' || task.createdBy === userId || task.assigneeId === userId;

export const canChangeDueDate = (task, { role }) => role === 'manager';

// Un membru poate lua o sarcină liberă și poate renunța la a lui cât timp nu a început-o.
export const canAssign = (task, { userId, role }, assigneeId) =>
  role === 'manager'
  || (task.assigneeId == null && assigneeId === userId)
  || (task.assigneeId === userId && assigneeId == null && task.status === 'todo');

// changes: numai câmpurile a căror valoare se schimbă. Întoarce câmpurile refuzate.
export function forbiddenFields(task, actor, changes) {
  const allowed = {
    title: () => canEditContent(task, actor),
    description: () => canEditContent(task, actor),
    dueDate: () => canChangeDueDate(task, actor),
    assigneeId: () => canAssign(task, actor, changes.assigneeId),
  };
  return Object.keys(changes).filter((field) => !allowed[field]());
}
